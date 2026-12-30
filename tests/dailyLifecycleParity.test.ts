/**
 * Paridade do 1º saque entre a simulação diária e o lifecycle contratual para
 * `ftmo-1step-50k-cfd` e `fxify-futures-expert-50k`. Cada motor escolhe o dia
 * sozinho; o caminho é cortado nesse dia para comparar o estado final.
 *
 * Com `r9Rules`, os presets usam o piso que só seguia o pico (regra da r9): é o
 * único caso em que o saque pode encerrar a conta ou deixá-la sem folga.
 *
 * Todos os caminhos, taxas e hedges são sintéticos. A origem das diferenças está
 * em docs/audit/daily-lifecycle-first-payout-parity.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleAccountConfig,
  type LifecycleScenarioAccount,
} from '../src/utils/contractualLifecycleEngine.ts';
import { calculateContractualPayoff } from '../src/utils/contractualPayoffEngine.ts';
import {
  runPathDependentPortfolioMonteCarlo,
  type PathDependentPortfolioAccount,
} from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import {
  computePhaseDrawdownFloor,
  peakAfterPayout,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const FTMO = 'ftmo-1step-50k-cfd';
const FXIFY = 'fxify-futures-expert-50k';
const OPENING_CASH = 1_000;

/** Entradas comuns aos dois motores. */
interface Inputs {
  preset: string;
  r9Rules?: boolean;
  targetUsd?: number;
  requireHedgeCoverage?: boolean;
  hedgeDuringFunded?: boolean;
  /** Fração do P&L da mesa espelhada, com sinal trocado, na corretora. */
  hedgeFactor?: number;
  feesUsd?: number;
}

/** P&L líquido do dia, ou o dia completo da diária. */
type Day = number | Partial<DailyTradeEntry>;

interface FirstPayout {
  day: number | null;
  grossDebitUsd: number;
  netReceiptUsd: number;
  endingEquityUsd: number;
  endingCashUsd: number;
  accountClosed: boolean;
}

const cents = (value: number) => Math.round(value * 100) / 100;
const days = (count: number, pnl: number): number[] => Array<number>(count).fill(pnl);

function fundedPreset({ preset: id, r9Rules }: Inputs): PropFirmPreset {
  const preset = BASE_CATALOG.find((f) => f.id === id);
  assert.ok(preset, id);
  return { ...(r9Rules ? withR9FundedRules(preset) : preset), evaluationType: 'Instant' };
}

const arbitrage = (input: Inputs): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only',
  drawdownUsd: fundedPreset(input).maxDrawdownUsd,
  evaluationFeeUsd: input.feesUsd ?? 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: input.targetUsd ?? 100,
  profitSplitPct: fundedPreset(input).fundedRules.profitSplitPct.value!,
  refundOnFirstPayout: false,
});

const entries = (path: Day[]): DailyTradeEntry[] =>
  path.map((day, i) => ({
    id: `d${i}`,
    mesaPnlUsd: 0,
    intradayPeakOffsetUsd: 0,
    ...(typeof day === 'number' ? { mesaPnlUsd: day } : day),
  }));

const netPnl = (e: DailyTradeEntry) => cents(e.mesaPnlUsd - (e.commissionAndFeesUsd ?? 0));

/**
 * Espelho do hedge pela regra do motor diário: a perda espelhada para no limite
 * de liquidação do dia (menor entre espaço até o piso e DLL). Sem o cap, o dia
 * em que a conta fecha somaria hedge sobre uma perda que a mesa nunca realizou.
 */
function brokerMirrorByDay(input: Inputs, ents: DailyTradeEntry[]): number[] {
  const firm = fundedPreset(input);
  const rule = firm.fundedRules.maxDrawdown;
  const ddLimit = rule.amountUsd.value ?? firm.maxDrawdownUsd;
  const dll = firm.fundedRules.dailyLossLimit.amountUsd.value ?? 0;
  const factor = input.hedgeFactor ?? 0;
  let equity = firm.accountSize;
  let peak = equity;
  let cumulative = 0;
  return ents.map((entry) => {
    const pnl = netPnl(entry);
    const floorBefore = computePhaseDrawdownFloor(firm.accountSize, ddLimit, rule, peak, false);
    const room = Math.max(1, equity - floorBefore);
    const cap = dll > 0 ? Math.min(room, dll) : room;
    const mirrored = pnl < 0 ? -Math.min(-pnl, cap) : pnl;
    cumulative = cents(cumulative - cents(mirrored * factor));
    equity += pnl;
    peak = Math.max(peak, equity);
    return cumulative;
  });
}

const runDaily = (input: Inputs, path: Day[]) =>
  runDailySimulation(
    entries(path),
    fundedPreset(input),
    arbitrage(input),
    input.hedgeFactor ?? 0,
    input.hedgeDuringFunded ?? true,
    undefined,
    false,
    input.requireHedgeCoverage ?? false,
  );

function dailyFirstPayout(input: Inputs, path: Day[]): FirstPayout {
  const paidAt = runDaily(input, path).steps.findIndex((s) => s.payoutExecutedUsd !== undefined);
  const summary = runDaily(input, paidAt < 0 ? path : path.slice(0, paidAt + 1));
  // O passo da diária traz o piso do pregão; o de depois do saque é refeito aqui.
  const firm = fundedPreset(input);
  const rule = firm.fundedRules.maxDrawdown;
  const peak = Math.max(firm.accountSize, ...summary.steps.map((s) => s.mesaPhaseEquityUsd));
  const floorUsd = computePhaseDrawdownFloor(
    firm.accountSize, rule.amountUsd.value!, rule, peakAfterPayout(firm.accountSize, rule, peak), paidAt >= 0,
  );
  return {
    day: paidAt < 0 ? null : paidAt + 1,
    grossDebitUsd: cents(summary.payoutsGrossDebitedTotalUsd),
    netReceiptUsd: cents(summary.payoutsReceivedTotalUsd),
    endingEquityUsd: cents(summary.endingTradingEquityUsd),
    endingCashUsd: cents(OPENING_CASH + summary.finalNetOutcomeUsd),
    // 'Aprovado para Saque' só diz que o saque saiu, não se a conta sobrevive a ele.
    accountClosed: summary.status === 'Reprovado (Stop)' || summary.endingTradingEquityUsd <= floorUsd,
  };
}

type Override = Partial<LifecycleAccountConfig> & { path?: Partial<LifecycleScenarioAccount> };

function runLifecycle(input: Inputs, path: Day[], receiptOnLastDayUsd?: number, override: Override = {}) {
  const { path: pathOverride, ...account } = override;
  const ents = entries(path);
  const mirrorByDay = brokerMirrorByDay(input, ents);
  return runContractualLifecycleSimulation({
    accounts: [{
      accountId: 'A',
      firm: fundedPreset(input),
      initialPhase: 'funded',
      payoutTargetUsd: input.targetUsd,
      requireHedgeCoverageForPayout: input.requireHedgeCoverage,
      hedgeDuringFunded: input.hedgeDuringFunded ?? true,
      ...account,
    }],
    scenarios: ents.map((entry, i) => {
      const dailyPnlUsd = netPnl(entry);
      const brokerPnl = input.hedgeDuringFunded ?? true ? mirrorByDay[i]! : 0;
      return {
        scenarioId: `d${i}`,
        accounts: {
          A: {
            outcome: { grossPnlUsd: dailyPnlUsd, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'eligible' },
            path: {
              dailyPnlUsd,
              sessionId: `s${i}`,
              brokerPnlToDateUsd: brokerPnl,
              feesPaidToDateUsd: input.feesUsd ?? 0,
              feeRefundIfPaidUsd: 0,
              ...(entry.intradayAdverseOffsetUsd
                ? { intradayPeakPnlUsd: Math.max(0, dailyPnlUsd), intradayAdversePnlUsd: -entry.intradayAdverseOffsetUsd }
                : {}),
              ...(receiptOnLastDayUsd && i === path.length - 1 ? { realizedPayoutUsd: receiptOnLastDayUsd } : {}),
              ...pathOverride,
            },
          },
        },
      };
    }),
  });
}

function lifecycleFirstPayout(input: Inputs, path: Day[], override?: Override): FirstPayout {
  const offered = runLifecycle(input, path, undefined, override).steps
    .findIndex((s) => s.contractualPayoutOpportunityUsd > 0);
  const cut = offered < 0 ? path : path.slice(0, offered + 1);
  const amount = offered < 0
    ? undefined
    : runLifecycle(input, cut, undefined, override).steps.at(-1)!.contractualPayoutOpportunityUsd;
  const result = runLifecycle(input, cut, amount, override);
  const terminal = result.terminalAccounts.A!;
  // O lifecycle só conhece o recebido; hedge e taxas são os mesmos dados de entrada.
  const mirrorByDay = brokerMirrorByDay(input, entries(cut));
  const brokerPnl = (input.hedgeDuringFunded ?? true)
    ? (mirrorByDay[result.steps.length - 1] ?? 0)
    : 0;
  return {
    day: offered < 0 ? null : offered + 1,
    grossDebitUsd: cents(result.totalGrossAccountDebitUsd),
    netReceiptUsd: cents(result.totalRealizedPayoutUsd),
    endingEquityUsd: cents(terminal.equityUsd),
    endingCashUsd: cents(OPENING_CASH + result.totalRealizedPayoutUsd + brokerPnl - (input.feesUsd ?? 0)),
    accountClosed: terminal.status !== 'active',
  };
}

/** Os dois motores concordam em tudo; devolve o resultado comum. */
function assertSame(input: Inputs, path: Day[]): FirstPayout {
  const daily = dailyFirstPayout(input, path);
  assert.deepEqual(lifecycleFirstPayout(input, path), daily, JSON.stringify(input));
  return daily;
}

/** Bloqueio nos dois motores; um pedido de US$ 1 no lifecycle também não é pago. */
function assertBlocked(input: Inputs, path: Day[]): FirstPayout {
  const outcome = assertSame(input, path);
  assert.equal(outcome.day, null, JSON.stringify(input));
  assert.equal(outcome.netReceiptUsd, 0);
  if (runLifecycle(input, path).steps.length < path.length) {
    // Conta encerrada antes do último dia: o pedido é ignorado.
    assert.equal(runLifecycle(input, path, 1).totalRealizedPayoutUsd, 0);
  } else {
    assert.throws(() => runLifecycle(input, path, 1), /Realized payout/);
  }
  return outcome;
}

// 14 pregões iguais fecham dias, ciclo e consistência nos dois presets.
const CASES = {
  [FTMO]: {
    path: days(14, 300),
    paid: { day: 14, grossDebitUsd: 4200, netReceiptUsd: 3780, endingEquityUsd: 50_000, endingCashUsd: 4780, accountClosed: false },
  },
  [FXIFY]: {
    // 60% do que passa do buffer de US$ 1.000: (4.200 − 1.000) × 60%.
    path: days(14, 300),
    paid: { day: 14, grossDebitUsd: 1920, netReceiptUsd: 1728, endingEquityUsd: 52_280, endingCashUsd: 2728, accountClosed: false },
  },
};
const PRESETS = [FTMO, FXIFY] as const;

test('mesmas entradas: mesmo dia, débito, recebido, equity, caixa e situação da conta', () => {
  for (const preset of PRESETS) {
    assert.deepEqual(assertSame({ preset }, CASES[preset].path), CASES[preset].paid);
    // Um pregão a menos ainda não completa dias nem ciclo.
    assertBlocked({ preset }, CASES[preset].path.slice(1));
  }
});

test('meta explícita: adia, impede ou não muda o saque da mesma forma', () => {
  for (const preset of PRESETS) {
    assert.equal(assertSame({ preset, targetUsd: 4500 }, days(20, 300)).day, 15);
    assertBlocked({ preset, targetUsd: 6001 }, days(20, 300));
    // O mínimo de US$ 100 que só a diária aplica não decide nada nestes
    // presets: o contrato já exige US$ 100 de saque mínimo.
    for (const targetUsd of [0, 50, 100]) {
      assert.equal(assertSame({ preset, targetUsd }, CASES[preset].path).day, 14);
      assertBlocked({ preset, targetUsd }, days(14, 7));
    }
  }
});

test('meta omitida só no lifecycle: ele oferece o saque antes; informá-la resolve', () => {
  for (const preset of PRESETS) {
    const input = { preset, targetUsd: 4500 };
    assert.equal(lifecycleFirstPayout(input, days(20, 300), { payoutTargetUsd: undefined }).day, 14);
    assert.equal(assertSame(input, days(20, 300)).day, 15);
  }
});

test('cobertura desligada: hedge e taxas não restringem o saque', () => {
  for (const preset of PRESETS) {
    const { path, paid } = CASES[preset];
    const input = { preset, requireHedgeCoverage: false, feesUsd: 1_000_000, hedgeFactor: 0.4 };
    const outcome = assertSame(input, path);
    assert.deepEqual({ ...outcome, endingCashUsd: paid.endingCashUsd }, paid);
    // Sem a regra, os dados de hedge nem precisam existir.
    const noData = { brokerPnlToDateUsd: undefined, feesPaidToDateUsd: undefined, feeRefundIfPaidUsd: undefined };
    assert.deepEqual(lifecycleFirstPayout(input, path, { hedgeDuringFunded: undefined, path: noData }), outcome);
  }
});

test('cobertura ligada e atingida: o saque sai igual ao da regra desligada', () => {
  for (const preset of PRESETS) {
    const { path, paid } = CASES[preset];
    const outcome = assertSame({ preset, requireHedgeCoverage: true, feesUsd: 500, hedgeFactor: 0.1 }, path);
    // 10% de US$ 4.200 perdidos na corretora e US$ 500 de taxa.
    assert.deepEqual(outcome, { ...paid, endingCashUsd: paid.endingCashUsd - 920 });
  }
});

test('cobertura ligada e não atingida: com o piso atual, o saque sempre deixa folga', () => {
  // FTMO: o piso volta a 45.000, e sobram 5.000. FXIFY: trava em 50.000, e sobra o
  // buffer de 1.000 mais o que não pode sair.
  for (const [preset, endingEquityUsd] of [[FTMO, 50_000], [FXIFY, 52_840]] as const) {
    const paid = assertSame({ preset, requireHedgeCoverage: true, feesUsd: 1_000_000 }, days(14, 400));
    assert.deepEqual([paid.day, paid.endingEquityUsd, paid.accountClosed], [14, endingEquityUsd, false]);
  }
});

test('cobertura ligada e não atingida: só saca se restarem US$ 50 até o piso', () => {
  // Regra da r9: o pico de US$ P põe o piso em 50.000 + P − DD, e o saque não o abaixa.
  // FTMO retira tudo: sobram 5.000 − P. FXIFY retém: sobram 3.100 − 0,6 × P.
  const boundary = {
    [FTMO]: { pays: [...days(13, 350), 400], blocks: [...days(13, 350), 401] },
    [FXIFY]: { pays: [...days(13, 360), 400], blocks: [...days(13, 360), 410] },
  };
  for (const preset of PRESETS) {
    const uncovered = { preset, r9Rules: true, requireHedgeCoverage: true, feesUsd: 1_000_000 };
    const paid = assertSame(uncovered, boundary[preset].pays);
    assert.equal(paid.day, 14);
    assert.equal(paid.accountClosed, false);
    const blocked = assertBlocked(uncovered, boundary[preset].blocks);
    assert.equal(blocked.accountClosed, false, 'sem saque, a conta continua');
  }
});

test('cobertura não atingida e sem hedge na Funded: só o preset com teto pode sacar', () => {
  const input = { requireHedgeCoverage: true, hedgeDuringFunded: false, feesUsd: 1_000_000 };
  assertBlocked({ ...input, preset: FTMO }, CASES[FTMO].path);
  assert.equal(assertSame({ ...input, preset: FXIFY }, CASES[FXIFY].path).day, 14);
});

test('cobertura ligada com dado ausente ou inválido bloqueia o saque', () => {
  const invalid: [string, Override][] = [
    ['hedgeDuringFunded', { hedgeDuringFunded: undefined }],
    ...(['brokerPnlToDateUsd', 'feesPaidToDateUsd', 'feeRefundIfPaidUsd'] as const).flatMap((field) =>
      [undefined, NaN, Infinity].map((value): [string, Override] => [field, { path: { [field]: value } }])),
    ['feesPaidToDateUsd', { path: { feesPaidToDateUsd: -1 } }],
    ['feeRefundIfPaidUsd', { path: { feeRefundIfPaidUsd: -1 } }],
  ];
  for (const preset of PRESETS) {
    const input = { preset, requireHedgeCoverage: true };
    const { path, paid } = CASES[preset];
    assert.deepEqual(assertSame(input, path), paid, 'com os dados, o mesmo caminho saca');
    for (const [field, override] of invalid) {
      const result = runLifecycle(input, path, undefined, override);
      assert.equal(result.peakContractualPayoutOpportunityUsd, 0, `${preset} · ${field}`);
      assert.throws(() => runLifecycle(input, path, 1, override), /Realized payout/, `${preset} · ${field}`);
    }
  }
});

test('o path-dependent não tem dados de hedge: a regra forçada ali bloqueia o saque', () => {
  const payoutProbability = (preset: string, forced: object) =>
    runPathDependentPortfolioMonteCarlo({
      accounts: [{
        accountId: 'A', firm: fundedPreset({ preset }), initialPhase: 'funded', hedgeRatio: 1, ...forced,
      } as PathDependentPortfolioAccount],
      scenarios: [{
        scenarioId: 'd', probability: 1, marketEvent: 'x',
        outcomes: { A: { grossPnlUsd: 300, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'eligible' } },
        accountPaths: { A: { sessionId: 's', sessionIdByPeriod: days(14, 0).map((_, i) => `s${i}`) } },
      }],
      iterations: 1, horizonPeriods: 14, seed: 1, availableCashUsd: 0, samplePathCount: 1,
    }).payoutOpportunityProbability;
  for (const preset of PRESETS) {
    assert.equal(payoutProbability(preset, {}), 1);
    assert.equal(payoutProbability(preset, { requireHedgeCoverageForPayout: true, hedgeDuringFunded: true }), 0);
  }
});

test('a cobertura não muda a elegibilidade contratual e informa o motivo do bloqueio', () => {
  const payoff = (hedgeCoverage: Parameters<typeof calculateContractualPayoff>[0]['accountState']['hedgeCoverage']) =>
    calculateContractualPayoff({
      firm: fundedPreset({ preset: FTMO, r9Rules: true }), // o piso atual da FTMO sempre deixa folga
      accountState: { phase: 'funded', cumulativeProfitUsd: 3900, priorDailyPnlUsd: days(13, 300), hedgeCoverage },
      scenarioOutcome: { grossPnlUsd: 300, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'eligible' },
    });
  const known = { hedgeDuringFunded: true, brokerPnlToDateUsd: 0, feesPaidToDateUsd: 10_000, feeRefundIfPaidUsd: 0, highWaterMarkUsd: 54_200 };
  const results = {
    off: payoff(undefined),
    missing: payoff({ ...known, highWaterMarkUsd: undefined }),
    noRoom: payoff({ ...known, highWaterMarkUsd: 56_000 }),
    uncoveredAllowed: payoff(known),
  };
  for (const result of Object.values(results)) assert.equal(result.payoutContractuallyEligible, true);
  assert.equal(results.off.contractualTraderPayoutUsd, 3780);
  assert.equal(results.uncoveredAllowed.contractualTraderPayoutUsd, 3780);
  assert.deepEqual(results.uncoveredAllowed.payoutBlockedReasons, []);
  assert.equal(results.missing.contractualTraderPayoutUsd, 0);
  assert.match(results.missing.payoutBlockedReasons.join(' '), /missing or invalid: highWaterMarkUsd/);
  assert.equal(results.noRoom.contractualTraderPayoutUsd, 0);
  assert.equal(results.noRoom.payoutBlockedReasons.length, 1);
});

test('comissões: a paridade depende de informar o P&L líquido ao lifecycle', () => {
  const path = days(16, 0).map(() => ({ mesaPnlUsd: 320, commissionAndFeesUsd: 20 }));
  for (const preset of PRESETS) {
    // Líquido de US$ 300 por dia: a meta fecha no dia 15. Bruto, fecharia no 14.
    const input = { preset, targetUsd: 4400 };
    const net = assertSame(input, path);
    assert.equal(net.day, 15);
    const gross = lifecycleFirstPayout(input, days(16, 320));
    assert.equal(gross.day, 14, 'o lifecycle não desconta comissão por conta própria');
    assert.notEqual(gross.grossDebitUsd, net.grossDebitUsd);
    // Taxa externa reduz só o caixa: nem a equity nem o saque mudam.
    const withFee = assertSame({ ...input, feesUsd: 700 }, path);
    assert.deepEqual({ ...withFee, endingCashUsd: withFee.endingCashUsd + 700 }, net);
  }
});

test('perda diária e drawdown encerram a conta antes do saque nos dois motores', () => {
  const lastDay = (day: Day): Day[] => [...days(13, 300), day];
  // FTMO: 3% (US$ 1.500) sobre a equity do dia, mesmo se o dia fecha positivo.
  const daily = assertBlocked({ preset: FTMO }, lastDay({ mesaPnlUsd: 300, intradayAdverseOffsetUsd: 1500 }));
  assert.equal(daily.accountClosed, true);
  assert.equal(assertSame({ preset: FTMO }, lastDay({ mesaPnlUsd: 300, intradayAdverseOffsetUsd: 1499 })).day, 14);
  // FXIFY não tem limite diário: a mesma excursão não impede o saque.
  assert.equal(assertSame({ preset: FXIFY }, lastDay({ mesaPnlUsd: 300, intradayAdverseOffsetUsd: 1500 })).day, 14);
  // Drawdown: parar US$ 1 acima do piso permite sacar no próximo dia bom; tocar nele encerra.
  // FTMO 1-Step é a exceção documentada ("drops below"): exatamente no piso NÃO
  // encerra — por isso o caso dela fecha um centavo abaixo; -800 exato paga.
  const drops = {
    [FTMO]: (lastLoss: number) => [...days(13, 450), -1400, -1400, -1400, lastLoss, 450],
    // Pico de 51.300: o piso está em 48.800, ainda abaixo da trava de 50.000.
    [FXIFY]: (lastLoss: number) => [...days(13, 100), lastLoss, ...days(10, 250)],
  };
  assert.equal(assertSame({ preset: FTMO }, drops[FTMO](-800)).day, drops[FTMO](0).length);
  for (const [preset, atFloor, equityUsd, oneAbove] of [[FTMO, -800.01, 50_849.99, -799.99], [FXIFY, -2500, 48_800, -2499]] as const) {
    for (const requireHedgeCoverage of [false, true]) {
      const input = { preset, requireHedgeCoverage };
      const closed = assertBlocked(input, drops[preset](atFloor));
      assert.deepEqual([closed.accountClosed, closed.endingEquityUsd], [true, equityUsd]);
      assert.equal(assertSame(input, drops[preset](oneAbove)).day, drops[preset](0).length);
    }
  }
});

test('consistência, buffer e saque mínimo continuam bloqueando', () => {
  for (const requireHedgeCoverage of [false, true]) {
    // Melhor dia ÷ lucro: 50% na FTMO, 40% na FXIFY. Mais dias diluem o melhor.
    const ftmo = { preset: FTMO, requireHedgeCoverage };
    assertBlocked(ftmo, [...days(13, 100), 1400]);
    assert.equal(assertSame(ftmo, [...days(13, 100), 1400, 100]).day, 15);
    const fxify = { preset: FXIFY, requireHedgeCoverage };
    assertBlocked(fxify, [...days(13, 100), 1000]);
    assert.equal(assertSame(fxify, [...days(13, 100), 1000, 100, 100]).day, 16);
    // Buffer de US$ 1.000 e saque mínimo de US$ 100 (60% do excedente).
    assertBlocked(fxify, days(14, 70));
    assertBlocked(fxify, days(14, 83));
    assert.equal(assertSame(fxify, days(14, 84)).day, 14);
    assertBlocked(ftmo, days(14, 7));
  }
});

test('saque que deixaria a conta no piso pela regra da r9: com o piso atual ela segue', () => {
  const ftmo = assertSame({ preset: FTMO }, days(14, 400));
  assert.deepEqual([ftmo.grossDebitUsd, ftmo.endingEquityUsd, ftmo.accountClosed], [5600, 50_000, false]);
  const fxify = assertSame({ preset: FXIFY }, days(14, 400));
  assert.deepEqual([fxify.grossDebitUsd, fxify.endingEquityUsd, fxify.accountClosed], [2760, 52_840, false]);
});

test('saque que deixa a conta no piso: os dois pagam, e a conta fecha', () => {
  // Regra da r9: US$ 5.600 de pico põem o piso da FTMO em 50.600; retirar tudo deixa 50.000.
  assert.deepEqual(assertSame({ preset: FTMO, r9Rules: true }, days(14, 400)), {
    day: 14, grossDebitUsd: 5600, netReceiptUsd: 5040, endingEquityUsd: 50_000, endingCashUsd: 6040, accountClosed: true,
  });
  assert.deepEqual(assertSame({ preset: FXIFY, r9Rules: true }, days(14, 400)), {
    day: 14, grossDebitUsd: 2760, netReceiptUsd: 2484, endingEquityUsd: 52_840, endingCashUsd: 3484, accountClosed: true,
  });
  // A diária chama isso de saque aprovado e para ali; o lifecycle, de conta encerrada.
  assert.equal(runDaily({ preset: FTMO, r9Rules: true }, days(14, 400)).status, 'Aprovado para Saque');
  assert.equal(runLifecycle({ preset: FTMO, r9Rules: true }, days(14, 400), 5040).terminalAccounts.A!.status, 'breached');
});

/**
 * 100 caminhos sorteados com a configuração do teste de matriz. Com as regras da
 * r9 e a cobertura só na diária, dá as mesmas contagens 72 e 7 do R3 (os caminhos
 * originais daquela contagem não foram guardados). Com as regras atuais a
 * cobertura nunca impede o saque, e a diferença é zero.
 */
test('caminhos sorteados: as diferenças vêm da cobertura e somem com entradas iguais', () => {
  for (const [preset, r9Rules, expected] of [[FTMO, true, 72], [FXIFY, true, 7], [FTMO, false, 0], [FXIFY, false, 0]] as const) {
    const rules = { preset, r9Rules };
    const firm = fundedPreset(rules);
    const paths = runMonteCarloSimulation(firm, arbitrage(rules), 0, {
      numRuns: 100,
      maxDays: 45,
      seed: 7,
      runSeedStrategy: 'per_run',
      protectDoubleLoss: false,
      funded101Enabled: false,
      sizingMode: 'fixed_risk',
      baseRiskUsd: firm.maxDrawdownUsd * 0.15,
      rewardToRisk: 1.2,
      winRatePct: 60,
      collectRunLedgers: true,
    }).runLedgers!.map((ledger) => ledger.dailyPnlUsd);

    const uncovered = { ...rules, requireHedgeCoverage: true, feesUsd: 1_000_000 };
    const different = paths.filter((path) => {
      const daily = dailyFirstPayout(uncovered, path);
      const lifecycle = lifecycleFirstPayout(uncovered, path, { requireHedgeCoverageForPayout: false });
      return daily.day !== lifecycle.day;
    });
    assert.equal(different.length, expected, preset);

    const same = (input: Inputs) => {
      let paid = 0;
      for (const path of paths) {
        const daily = dailyFirstPayout(input, path);
        const lifecycle = lifecycleFirstPayout(input, path);
        // O lifecycle refaz o bruto a partir do líquido arredondado: até 1 centavo.
        for (const field of ['grossDebitUsd', 'endingEquityUsd'] as const) {
          assert.ok(Math.abs(daily[field] - lifecycle[field]) <= 0.011, `${field} · ${path.join(', ')}`);
          lifecycle[field] = daily[field];
        }
        assert.deepEqual(lifecycle, daily, path.join(', '));
        if (daily.day !== null) paid += 1;
      }
      return paid;
    };
    const paidUncovered = same(uncovered);
    const paidCovered = same(rules);
    assert.ok(paidUncovered > 0 && paidCovered < 100 && (r9Rules ? paidUncovered < paidCovered : paidUncovered === paidCovered), `${paidUncovered} · ${paidCovered}`);
    // Hedge que às vezes cobre e às vezes não.
    same({ ...rules, requireHedgeCoverage: true, feesUsd: 800, hedgeFactor: 0.4 });
  }
});
