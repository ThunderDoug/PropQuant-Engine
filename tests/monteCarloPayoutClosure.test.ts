/**
 * Monte Carlo: a conta que o próprio saque deixa no piso de drawdown, ou abaixo
 * dele, está encerrada. Não opera mais, não conta dias e não recebe de novo.
 *
 * Os presets usam as regras da r9 (fixtures/fundedRulesBeforeFloorCorrection.ts):
 * é com elas que o motor tem de repetir as saídas congeladas. As regras atuais
 * estão em tests/postPayoutFloor.test.ts.
 *
 * Caminhos, taxas e regras alteradas são sintéticos. Regra, causa e limites em
 * docs/audit/monte-carlo-post-payout-terminal-state.md.
 */
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, MonteCarloRunLedger, MonteCarloSummary, PropFirmPreset } from '../src/types/quant.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleScenario,
} from '../src/utils/contractualLifecycleEngine.ts';
import { aggregateMonteCarloRuns, type MonteCarloOptions, type MonteCarloRunOutcome } from '../src/utils/quant/monteCarlo.ts';
import { computePhaseDrawdownFloor, isClosedByPayout, runMonteCarloSimulation } from '../src/utils/quantEngine.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';
import { PAID_AGAIN_AFTER_CLOSURE, RUNS_BEFORE_CLOSURE } from './fixtures/monteCarloBeforePayoutClosure.ts';

const FTMO = 'ftmo-1step-50k-cfd';
const FXIFY = 'fxify-futures-expert-50k';
const APEX_25K = 'apex-25k-eod';
const APEX_50K = 'apex-50k-eod-pa';
const UPROFIT_25K = 'uprofit-25k-eod';
const CLOSED_BY_PAYOUT = 'post_payout_drawdown_breached';
// Não fabricamos taxas desconhecidas nem drawdown Funded ausente.
const SIMULATION_EXCLUSIONS = [APEX_25K, APEX_50K, UPROFIT_25K];
const SIMULABLE_PRESETS = BASE_CATALOG.filter((firm) => !SIMULATION_EXCLUSIONS.includes(firm.id));

const cents = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const grossDebits = (ledger: MonteCarloRunLedger) => cents(sum(ledger.payouts.map((p) => p.grossAccountDebitUsd)));
const netReceipts = (ledger: MonteCarloRunLedger) => cents(sum(ledger.payouts.map((p) => p.netReceiptUsd)));

/** O preset da r9 já na conta funded, com regras trocadas só onde o teste pede. */
function funded(
  id: string,
  rules: { drawdownUsd?: number; maxPayoutCount?: number; lockAfterFirstPayout?: boolean } = {},
): PropFirmPreset {
  const preset = withR9FundedRules(BASE_CATALOG.find((f) => f.id === id)!);
  preset.evaluationType = 'Instant';
  if (rules.drawdownUsd !== undefined) preset.fundedRules.maxDrawdown.amountUsd.value = rules.drawdownUsd;
  if (rules.maxPayoutCount !== undefined) {
    preset.fundedRules.maxPayoutCount = { value: rules.maxPayoutCount, status: 'verified', effectiveDate: '2026-01-01' };
  }
  if (rules.lockAfterFirstPayout) preset.fundedRules.maxDrawdown.lockAfterFirstPayout = true;
  return preset;
}

const arbitrage = (firm: PropFirmPreset, over: Partial<ArbitrageInputs> = {}): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80,
  refundOnFirstPayout: false,
  ...over,
});

const COLLECT: MonteCarloOptions = {
  numRuns: 100,
  seed: 7,
  runSeedStrategy: 'per_run',
  protectDoubleLoss: false,
  funded101Enabled: false,
  collectRunLedgers: true,
  collectRunNets: true,
};

// ---------------------------------------------------------------------------
// Fronteira: 14 dias iguais, o saque no 14º e a conta acima, no piso ou abaixo
// ---------------------------------------------------------------------------

const FEE = 500;

/** Os runs cujos 14 primeiros dias são todos ganhos de `dailyWinUsd`. */
function fourteenWins(
  firm: PropFirmPreset,
  dailyWinUsd: number,
  options: MonteCarloOptions = {},
  inputs: Partial<ArbitrageInputs> = {},
) {
  const summary = runMonteCarloSimulation(
    firm,
    arbitrage(firm, { payoutGrossProfitUsd: dailyWinUsd * 14, evaluationFeeUsd: FEE, ...inputs }),
    0,
    { ...COLLECT, maxDays: 45, sizingMode: 'dd_max_meta_dias', minDaysDivisor: 14, winRatePct: 95, ...options },
  );
  const runs = summary.runLedgers!
    .map((ledger, i) => ({ ledger, netUsd: summary.runNets![i]! }))
    .filter(({ ledger }) => ledger.dailyPnlUsd.length >= 14 && ledger.dailyPnlUsd.slice(0, 14).every((p) => p === dailyWinUsd));
  assert.ok(runs.length > 30, `${runs.length} runs com 14 ganhos`);
  return { runs, summary };
}

/** A conta fechou no dia 14, com este saque e nada depois. */
function assertClosedOnDay14(
  runs: ReturnType<typeof fourteenWins>['runs'],
  expected: { grossAccountDebitUsd: number; netReceiptUsd: number; endingTradingEquityUsd: number },
) {
  const { endingTradingEquityUsd, ...payout } = expected;
  for (const { ledger, netUsd } of runs) {
    assert.deepEqual(
      { ...ledger, dailyPnlUsd: ledger.dailyPnlUsd.length, endingTradingEquityUsd: cents(ledger.endingTradingEquityUsd) },
      {
        status: 'Reprovado (Stop)',
        terminalReason: CLOSED_BY_PAYOUT,
        dailyPnlUsd: 14, // nenhum dia depois do saque
        payouts: [{ day: 14, ...payout }], // o histórico fica, e não cresce
        endingTradingEquityUsd,
      },
    );
    // Caixa externo: o recebido líquido menos a taxa. O bruto só sai da conta.
    assert.equal(netUsd, cents(payout.netReceiptUsd - FEE));
  }
}

function assertStillTradingAfterDay14(runs: ReturnType<typeof fourteenWins>['runs'], grossAccountDebitUsd: number) {
  for (const { ledger } of runs) {
    assert.equal(ledger.payouts[0]!.day, 14);
    assert.equal(ledger.payouts[0]!.grossAccountDebitUsd, grossAccountDebitUsd);
    assert.ok(ledger.dailyPnlUsd.length > 14, 'a conta acima do piso continua operando');
  }
}

test('FTMO: acima do piso continua; no piso ou abaixo, o saque encerra a conta', () => {
  // Retira todo o lucro: sobram US$ 50.000, e o piso é o pico menos US$ 5.000.
  assertStillTradingAfterDay14(fourteenWins(funded(FTMO), 357).runs, 4998); // folga de US$ 2
  assertClosedOnDay14(fourteenWins(funded(FTMO), 358).runs, {
    grossAccountDebitUsd: 5012, netReceiptUsd: 4510.8, endingTradingEquityUsd: 50_000, // piso em 50.012
  });
  // A fronteira ao centavo, trocando só o valor do drawdown (pico de US$ 54.900).
  const payout = { grossAccountDebitUsd: 4900, netReceiptUsd: 4410, endingTradingEquityUsd: 50_000 };
  assertStillTradingAfterDay14(fourteenWins(funded(FTMO, { drawdownUsd: 4900.01 }), 350).runs, 4900);
  assertClosedOnDay14(fourteenWins(funded(FTMO, { drawdownUsd: 4900 }), 350).runs, payout);
  assertClosedOnDay14(fourteenWins(funded(FTMO, { drawdownUsd: 4899.99 }), 350).runs, payout);
});

test('FXIFY: a mesma regra com buffer e saque parcial', () => {
  // Retira 60% do lucro acima de US$ 1.000. A folga é o drawdown menos o débito.
  assertStillTradingAfterDay14(fourteenWins(funded(FXIFY), 369).runs, 2499.6); // folga de US$ 0,40
  assertClosedOnDay14(fourteenWins(funded(FXIFY), 370).runs, {
    grossAccountDebitUsd: 2508, netReceiptUsd: 2257.2, endingTradingEquityUsd: 52_672, // piso em 52.680
  });
  const payout = { grossAccountDebitUsd: 2499.6, netReceiptUsd: 2249.64, endingTradingEquityUsd: 52_666.4 };
  assertStillTradingAfterDay14(fourteenWins(funded(FXIFY, { drawdownUsd: 2499.61 }), 369).runs, 2499.6);
  assertClosedOnDay14(fourteenWins(funded(FXIFY, { drawdownUsd: 2499.6 }), 369).runs, payout);
  assertClosedOnDay14(fourteenWins(funded(FXIFY, { drawdownUsd: 2499.59 }), 369).runs, payout);
});

test('o piso que vale é o de depois do saque, com a trava do 1º saque', () => {
  // US$ 1.400 de lucro: pelo pico o piso é 46.400; com a trava, o saldo inicial.
  assertStillTradingAfterDay14(fourteenWins(funded(FTMO), 100).runs, 1400);
  assertClosedOnDay14(fourteenWins(funded(FTMO, { lockAfterFirstPayout: true }), 100).runs, {
    grossAccountDebitUsd: 1400, netReceiptUsd: 1260, endingTradingEquityUsd: 50_000,
  });
});

test('a comparação com o piso é a do pregão: tocar já encerra', () => {
  assert.equal(isClosedByPayout(50_000.01, 50_000), false);
  assert.equal(isClosedByPayout(50_000, 50_000), true);
  assert.equal(isClosedByPayout(49_999.99, 50_000), true);
  assert.equal(isClosedByPayout(0.1 + 0.2, 0.3), true, 'erro de ponto flutuante não reabre a conta');
});

test('a closure pelo saque não duplica drawdown; o stop de trading mantém a perda', () => {
  const inputs = { hedgeFactorMode: 'include_dd' as const };
  const noHedge = { hedgeDuringFunded: false };
  const { runs, summary } = fourteenWins(funded(FTMO), 358, noHedge, inputs);
  // O recebimento líquido é 4.510,80 e a taxa é 500. O débito bruto de 5.012 já
  // reduziu o equity; o piso violado pelo saque não é uma nova perda de trading.
  for (const { netUsd } of runs) assert.equal(netUsd, 4010.8);
  const firstOnly = fourteenWins(funded(FTMO), 358, { ...noHedge, journeyMode: 'first_payout' }, inputs).summary;
  assert.equal(summary.avgNetAtFirstPayoutUsd, firstOnly.avgNetAtFirstPayoutUsd);

  // Um stop de trading de um dia continua usando a semântica R1: mirror +1.500
  // e dedução do drawdown de 5.000, sem criar um payout ou um offset.
  const stopped = runMonteCarloSimulation(funded(FTMO), arbitrage(funded(FTMO), {
    payoutGrossProfitUsd: 5012, hedgeFactorMode: 'include_dd',
  }), 1, {
    ...COLLECT, maxDays: 15, sizingMode: 'dd_max_meta_dias', minDaysDivisor: 14,
    winRatePct: 5, fundedWinRatePct: 50,
  });
  const firstLoss = stopped.runLedgers!.find((ledger) =>
    ledger.dailyPnlUsd.length === 1 && ledger.payouts.length === 0 &&
    ledger.terminalReason?.endsWith('breached'));
  assert.ok(firstLoss, 'precisa de um stop de trading de um dia');
  assert.equal(stopped.runNets![stopped.runLedgers!.indexOf(firstLoss)]!, -3500);
});

test('no modo first_payout nada muda: o 1º saque aprovado já encerrava o run', () => {
  const { runs } = fourteenWins(funded(FTMO), 358, { journeyMode: 'first_payout' });
  for (const { ledger, netUsd } of runs) {
    assert.deepEqual([ledger.status, ledger.terminalReason], ['Aprovado para Saque', 'first_payout_approved']);
    assert.deepEqual(ledger.payouts, [{ day: 14, grossAccountDebitUsd: 5012, netReceiptUsd: 4510.8 }]);
    assert.equal(netUsd, 4010.8);
  }
});

test('o último saque publicado continua encerrando a jornada pela própria regra', () => {
  const { runs } = fourteenWins(funded(FTMO, { maxPayoutCount: 1 }), 358, { hedgeDuringFunded: false }, { hedgeFactorMode: 'include_dd' });
  for (const { ledger, netUsd } of runs) {
    assert.deepEqual([ledger.status, ledger.terminalReason], ['Jornada Concluída', 'payout_limit_reached']);
    assert.deepEqual([ledger.dailyPnlUsd.length, ledger.payouts.length], [14, 1]);
    assert.equal(netUsd, 4010.8, 'sem cobrar a perda da conta, como antes');
  }
});

// ---------------------------------------------------------------------------
// Os três caminhos relatados
// ---------------------------------------------------------------------------

const cache = new Map<string, MonteCarloSummary>();

/** A configuração dos caminhos relatados e das saídas congeladas em 897ffab. */
const randomRuns = (id: string): MonteCarloSummary => {
  const known = cache.get(id);
  if (known) return known;
  const firm = funded(id);
  const summary = runMonteCarloSimulation(firm, arbitrage(firm), 0, {
    ...COLLECT,
    maxDays: 45,
    sizingMode: 'fixed_risk',
    baseRiskUsd: firm.maxDrawdownUsd * 0.15,
    rewardToRisk: 1.2,
    winRatePct: 60,
  });
  cache.set(id, summary);
  return summary;
};

/**
 * Folga até o piso logo depois de cada saque, refeita só com o P&L diário e os
 * débitos. O ledger não traz o pico intradiário, então não serve para presets
 * cujo piso segue esse pico.
 */
function roomAfterPayouts(firm: PropFirmPreset, ledger: Pick<MonteCarloRunLedger, 'dailyPnlUsd' | 'payouts'>) {
  const rule = firm.fundedRules.maxDrawdown;
  let equity = firm.accountSize;
  let peak = equity;
  const room: number[] = [];
  ledger.dailyPnlUsd.forEach((pnl, i) => {
    equity += pnl;
    peak = Math.max(peak, equity);
    for (const payout of ledger.payouts.filter((p) => p.day === i + 1)) {
      equity -= payout.grossAccountDebitUsd;
      const floor = computePhaseDrawdownFloor(firm.accountSize, rule.amountUsd.value ?? firm.maxDrawdownUsd, rule, peak, true);
      room.push(cents(equity - floor));
    }
  });
  return room;
}

test('os três caminhos relatados não recebem o segundo saque', () => {
  const now = Object.fromEntries([FTMO, FXIFY].map((id) => [id, randomRuns(id)]));
  const roomAtClosure = [-120, -376, -458];
  for (const [i, before] of PAID_AGAIN_AFTER_CLOSURE.entries()) {
    const firm = funded(before.preset);
    const after = now[before.preset]!.runLedgers![before.run]!;
    const day = before.payouts[0]!.day;

    // O defeito, no livro antigo: abaixo do piso no 1º saque, e ainda assim pago de novo.
    assert.equal(roomAfterPayouts(firm, before)[0], roomAtClosure[i]);
    assert.ok(before.dailyPnlUsd.length > day && before.payouts.length === 2);

    // Agora: o mesmo caminho até o saque, e nada depois.
    assert.deepEqual(after.dailyPnlUsd, before.dailyPnlUsd.slice(0, day));
    assert.deepEqual(after.payouts, before.payouts.slice(0, 1));
    assert.deepEqual([after.status, after.terminalReason], ['Reprovado (Stop)', CLOSED_BY_PAYOUT]);
    assert.equal(
      cents(after.endingTradingEquityUsd),
      cents(firm.accountSize + sum(after.dailyPnlUsd) - before.payouts[0]!.grossAccountDebitUsd),
    );
    assert.equal(now[before.preset]!.runNets![before.run], before.payouts[0]!.netReceiptUsd);
  }
});

test('o lifecycle contratual fecha as mesmas contas, no mesmo saque e pelo mesmo motivo', () => {
  // Só o 1º saque: depois dele, os dois motores contam os dias do ciclo de forma
  // diferente nestes presets (limitação conhecida, fora deste teste).
  for (const [id, expected] of [[FTMO, 72], [FXIFY, 7]] as const) {
    const firm = funded(id);
    const closed = randomRuns(id).runLedgers!.filter((l) => l.terminalReason === CLOSED_BY_PAYOUT && l.payouts.length === 1);
    assert.equal(closed.length, expected);
    for (const ledger of closed) {
      const scenarios = ledger.dailyPnlUsd.map((pnl, i): LifecycleScenario => {
        const paid = ledger.payouts.find((p) => p.day === i + 1);
        const account: LifecycleScenario['accounts'][string] = {
          outcome: {
            grossPnlUsd: pnl,
            outcomeType: pnl >= 0 ? 'win' : 'loss',
            accountStatus: 'active',
            payoutStatus: paid ? 'approved' : 'not_eligible',
          },
          path: { dailyPnlUsd: pnl, sessionId: `d${i}`, ...(paid ? { realizedPayoutUsd: paid.netReceiptUsd } : {}) },
        };
        return { scenarioId: `d${i}`, accounts: { A: account } };
      });
      const lifecycle = runContractualLifecycleSimulation({
        accounts: [{ accountId: 'A', firm, initialPhase: 'funded', payoutTargetUsd: 100 }],
        scenarios,
      });
      assert.equal(lifecycle.terminalAccounts.A!.status, 'breached');
      assert.equal(lifecycle.transitions.at(-1)!.reason, ledger.terminalReason);
      // O lifecycle refaz o bruto a partir do líquido arredondado: até US$ 0,01.
      assert.ok(Math.abs(lifecycle.terminalAccounts.A!.equityUsd - ledger.endingTradingEquityUsd) < 0.011);
    }
  }
});

// ---------------------------------------------------------------------------
// Todos os presets
// ---------------------------------------------------------------------------

test('nos presets simuláveis, só mudam os runs que um saque encerrou', () => {
  assert.equal(
    Object.keys(RUNS_BEFORE_CLOSURE).some((id) => SIMULATION_EXCLUSIONS.includes(id) && id !== UPROFIT_25K),
    false,
    'presets com taxas incompletas não podem ter golden Monte Carlo',
  );
  const expectedIds = SIMULABLE_PRESETS.map((f) => f.id);
  assert.deepEqual(
    Object.keys(RUNS_BEFORE_CLOSURE).filter((id) => !SIMULATION_EXCLUSIONS.includes(id)),
    expectedIds,
  );
  assert.throws(() => randomRuns(APEX_25K), /Taxa de Ativação Funded/, 'Apex 25K não inventa a taxa ausente');
  assert.throws(() => randomRuns(APEX_50K), /Taxa de Ativação Funded/, 'Apex 50K não inventa a taxa ausente');
  assert.throws(() => randomRuns(UPROFIT_25K), /Drawdown Máximo \(Funded\)/, 'UProfit 25K não inventa o drawdown ausente');
  for (const [id, before] of Object.entries(RUNS_BEFORE_CLOSURE)) {
    if (SIMULATION_EXCLUSIONS.includes(id)) continue;
    const { runLedgers, runNets } = randomRuns(id);
    const closed = runLedgers!.flatMap((l, i) => (l.terminalReason === CLOSED_BY_PAYOUT ? [i] : []));
    assert.deepEqual(closed, before.closedByPayout, id);
    const open = runLedgers!
      .map((l, i) => [l.status, l.dailyPnlUsd, l.payouts, l.endingTradingEquityUsd, runNets![i]])
      .filter((_, i) => !closed.includes(i));
    const digest = createHash('sha256').update(JSON.stringify(open)).digest('hex').slice(0, 16);
    assert.equal(digest, before.openRuns, `${id}: mudou um run que nenhum saque encerrou`);
  }
});

test('nos presets simuláveis com taxas conhecidas, uma conta encerrada não opera nem recebe, e os totais fecham', () => {
  let closedRuns = 0;
  let laterPayoutClosures = 0;
  for (const { id } of SIMULABLE_PRESETS) {
    const firm = funded(id);
    const followsIntradayPeak = firm.fundedRules.maxDrawdown.methodology.startsWith('trailing_intraday');
    const summary = randomRuns(id);
    const ledgers = summary.runLedgers!;
    for (const [i, ledger] of ledgers.entries()) {
      const label = `${id} · run ${i}`;
      const lastDay = ledger.dailyPnlUsd.length;
      const closedByPayout = ledger.terminalReason === CLOSED_BY_PAYOUT;

      if (!followsIntradayPeak) {
        // Nenhum saque deixa a conta no piso sem ser o último ato do run.
        const room = roomAfterPayouts(firm, ledger);
        assert.ok(room.slice(0, -1).every((r) => r > 0), label);
        assert.equal(closedByPayout, room.length > 0 && room.at(-1)! <= 0 && ledger.payouts.at(-1)!.day === lastDay, label);
      }
      if (closedByPayout) {
        closedRuns += 1;
        if (ledger.payouts.length > 1) laterPayoutClosures += 1;
        assert.equal(ledger.payouts.at(-1)!.day, lastDay, label);
      }
      const stopped = ledger.terminalReason!.endsWith('breached');
      assert.equal(ledger.status, stopped ? 'Reprovado (Stop)' : 'Jornada Concluída', label);
      if (ledger.terminalReason === 'horizon_reached') assert.equal(lastDay, 45, label);

      // Bruto sai da conta, líquido entra no caixa, e cada um só no seu lugar.
      assert.equal(cents(ledger.endingTradingEquityUsd), cents(firm.accountSize + sum(ledger.dailyPnlUsd) - grossDebits(ledger)), label);
      assert.equal(summary.runNets![i], netReceipts(ledger), label);
    }
    const count = (reason: string) => ledgers.filter((l) => l.terminalReason === reason).length;
    assert.equal(summary.closedByPayoutCount, count(CLOSED_BY_PAYOUT), id);
    assert.equal(summary.stopInFundedCount, ledgers.filter((l) => l.status === 'Reprovado (Stop)').length, id);
    assert.equal(summary.completedAtHorizonCount, 100 - summary.stopInFundedCount, id);
    assert.equal(summary.avgGrossAccountDebitUsd, cents(sum(ledgers.map(grossDebits)) / 100), id);
    assert.equal(summary.avgAssumedPaidNetPayoutUsd, cents(sum(ledgers.map(netReceipts)) / 100), id);
    assert.equal(summary.avgEndingTradingEquityUsd, cents(sum(ledgers.map((l) => l.endingTradingEquityUsd)) / 100), id);
  }
  // 125 no livro anterior menos os 4 encerramentos do Apex 50K, agora excluído
  // por ter taxa de ativação desconhecida; o Apex 25K já estava excluído.
  assert.equal(closedRuns, 121);
  assert.ok(laterPayoutClosures > 20, 'há contas encerradas no 2º saque ou depois, com o histórico inteiro');
});

test('perda diária e drawdown encerram como antes, cada um com o seu motivo', () => {
  const reasons = (id: string) => {
    const counts: Record<string, number> = {};
    for (const { terminalReason } of randomRuns(id).runLedgers!) counts[terminalReason!] = (counts[terminalReason!] ?? 0) + 1;
    return counts;
  };
  // Risco de até 21% do drawdown: abaixo do limite diário da FTMO, então só o piso age.
  assert.deepEqual(reasons(FTMO), { [CLOSED_BY_PAYOUT]: 75, max_drawdown_breached: 14, horizon_reached: 11 });
  assert.deepEqual(reasons(FXIFY), { [CLOSED_BY_PAYOUT]: 28, max_drawdown_breached: 29, horizon_reached: 43 });
  // Um dia que perde o drawdown inteiro para no limite diário da FTMO; a FXIFY não tem um.
  const allLosses = { ...COLLECT, sizingMode: 'dd_max_meta_dias' as const, winRatePct: 5 };
  const firstLoss = (id: string) => {
    const firm = funded(id);
    const { runLedgers } = runMonteCarloSimulation(firm, arbitrage(firm), 0, allLosses);
    const run = runLedgers!.find((l) => l.dailyPnlUsd.length === 1)!;
    return [run.status, run.terminalReason, run.dailyPnlUsd, run.payouts];
  };
  assert.deepEqual(firstLoss(FTMO), ['Reprovado (Stop)', 'daily_loss_limit_breached', [-1500], []]);
  assert.deepEqual(firstLoss(FXIFY), ['Reprovado (Stop)', 'max_drawdown_breached', [-2500], []]);
});

test('a agregação conta a conta encerrada pelo saque como stop e como quem recebeu', () => {
  const run: MonteCarloRunOutcome = {
    id: 0, status: 'Reprovado (Stop)', terminalReason: CLOSED_BY_PAYOUT, stoppedInEval: false, stoppedInFunded: true,
    passedEval: true, finalNetUsd: 900, daysTaken: 14, maxBrokerOutlayUsd: 0, series: [900], payoutsCount: 1,
    payoutsReceivedUsd: 900, payoutsGrossDebitedUsd: 1000, endingTradingEquityUsd: 50_000, netAtFirstPayoutUsd: 900,
  };
  const market = { ...run, id: 1, terminalReason: 'max_drawdown_breached' as const, payoutsCount: 0, netAtFirstPayoutUsd: null };
  const total = aggregateMonteCarloRuns([run, market], { numRuns: 2, longestDay: 1, journeyMode: 'lifecycle' });
  assert.deepEqual([total.stopInFundedCount, total.closedByPayoutCount, total.payoutCount], [2, 1, 1]);
});
