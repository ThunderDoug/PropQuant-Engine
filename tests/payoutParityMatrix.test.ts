/**
 * Matriz de paridade dos saques. O caminho diário nasce no Monte Carlo e os
 * outros três motores repetem exatamente os mesmos dias:
 *
 *   Monte Carlo (runMonteCarloSimulation) · Simulação diária (runDailySimulation)
 *   Lifecycle (runContractualLifecycleSimulation) · Monte Carlo path-dependent
 *
 * Os dois primeiros calculam o saque sozinhos. No lifecycle o saque é pedido no
 * primeiro dia em que o PRÓPRIO motor mostra um valor disponível, e o
 * path-dependent valida e contabiliza esse pedido.
 *
 * Os tetos usados aqui são fixtures sintéticas: a Funding Pips não publica teto.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type {
  ArbitrageInputs,
  FundedAccountRules,
  MonteCarloRunLedger,
  PayoutCycleHistory,
  PropFirmPreset,
} from '../src/types/quant.ts';
import { runContractualLifecycleSimulation } from '../src/utils/contractualLifecycleEngine.ts';
import { createJointScenarioPrng } from '../src/utils/jointScenarioEngine.ts';
import { runPathDependentPortfolioMonteCarlo } from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import { runDailySimulation, runMonteCarloSimulation, type MonteCarloOptions } from '../src/utils/quantEngine.ts';

const OPENING_CASH = 1_000;
/** Taxa enorme só na simulação diária: impede que ela pare no 1º saque. */
const DAILY_FEE = 1_000_000;
const SYNTHETIC_CAP = 50_000;

interface Setup {
  firm: PropFirmPreset;
  history?: PayoutCycleHistory;
  /** Meta operacional; os motores de caminho só a conhecem se ela for informada. */
  targetUsd?: number;
  mc?: MonteCarloOptions;
}

interface Outcome {
  payouts: { day: number; grossAccountDebitUsd: number; netReceiptUsd: number }[];
  endingTradingEquityUsd: number;
  endingExternalCashUsd: number;
  terminalStatus: string;
}

const cents = (value: number) => Math.round(value * 100) / 100;

function funded(id: string, rules: Partial<FundedAccountRules> = {}): PropFirmPreset {
  const preset = BASE_CATALOG.find((f) => f.id === id);
  assert.ok(preset, id);
  return {
    ...preset,
    evaluationType: 'Instant',
    refundOnFirstPayout: false,
    fundedRules: { ...preset.fundedRules, refundOnPayoutNumber: undefined, ...rules },
  } as PropFirmPreset;
}

const STD = BASE_CATALOG.find((f) => f.id === 'funding-pips-std-100k')!;
const syntheticCap = (value: number) => ({
  ...STD.fundedRules.maxPayoutUsd,
  value,
  status: 'verified' as const,
});
const fp = (payoutCycleProfileId: string | undefined, rules: Partial<FundedAccountRules> = {}) =>
  funded('funding-pips-std-100k', {
    payoutCycleProfileId,
    maxPayoutUsd: syntheticCap(SYNTHETIC_CAP),
    ...rules,
  });

const arbitrage = (setup: Setup, evaluationFeeUsd: number): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only',
  drawdownUsd: setup.firm.maxDrawdownUsd,
  evaluationFeeUsd,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: setup.targetUsd ?? 0,
  profitSplitPct: setup.firm.fundedRules.profitSplitPct.value!,
  refundOnFirstPayout: false,
});

function monteCarloRuns(setup: Setup): { ledger: MonteCarloRunLedger; outcome: Outcome }[] {
  const summary = runMonteCarloSimulation(setup.firm, arbitrage(setup, 0), 0, {
    numRuns: 100,
    maxDays: 15,
    seed: 7,
    runSeedStrategy: 'per_run',
    protectDoubleLoss: false,
    funded101Enabled: setup.targetUsd === undefined,
    fundedShortTargetUsd: 500,
    fundedWinRatePct: 99,
    payoutCycleHistory: setup.history,
    collectRunLedgers: true,
    collectRunNets: true,
    ...setup.mc,
  });
  return summary.runLedgers!.map((ledger, i) => ({
    ledger,
    outcome: {
      payouts: ledger.payouts,
      endingTradingEquityUsd: cents(ledger.endingTradingEquityUsd),
      // Líquido do run com taxa e hedge zerados: só o caixa que entrou.
      endingExternalCashUsd: cents(OPENING_CASH + summary.runNets![i]!),
      terminalStatus: ledger.status === 'Reprovado (Stop)' ? 'breached' : 'active',
    },
  }));
}

function dailyOutcome(setup: Setup, path: number[]): Outcome {
  const summary = runDailySimulation(
    path.map((mesaPnlUsd, i) => ({ id: `d${i}`, mesaPnlUsd, intradayPeakOffsetUsd: 0 })),
    setup.firm,
    arbitrage(setup, DAILY_FEE),
    0,
    true,
    setup.targetUsd === undefined ? { enabled: true, activeDaysTarget: 1, shortTargetUsd: 500 } : undefined,
    false,
    true,
    0,
    setup.history,
  );
  return {
    payouts: summary.steps
      .filter((s) => s.payoutExecutedUsd !== undefined)
      .map((s) => ({
        day: s.dayIndex,
        grossAccountDebitUsd: s.payoutGrossDebitUsd!,
        netReceiptUsd: s.payoutExecutedUsd!,
      })),
    endingTradingEquityUsd: cents(summary.endingTradingEquityUsd),
    endingExternalCashUsd: cents(OPENING_CASH + summary.finalNetOutcomeUsd + summary.feesPaidTotalUsd),
    terminalStatus: summary.status === 'Reprovado (Stop)' ? 'breached' : 'active',
  };
}

const lifecycleAccount = (setup: Setup) => ({
  accountId: 'A',
  firm: setup.firm,
  initialPhase: 'funded' as const,
  payoutCycleHistory: setup.history,
  payoutTargetUsd: setup.targetUsd,
});

const outcomeOf = (grossPnlUsd: number) => ({
  grossPnlUsd,
  outcomeType: grossPnlUsd >= 0 ? ('win' as const) : ('loss' as const),
  accountStatus: 'active' as const,
  payoutStatus: 'eligible' as const,
});

const runLifecycle = (setup: Setup, path: number[], receipts: number[]) =>
  runContractualLifecycleSimulation({
    accounts: [lifecycleAccount(setup)],
    scenarios: path.map((dailyPnlUsd, i) => ({
      scenarioId: `d${i}`,
      accounts: {
        A: {
          outcome: outcomeOf(dailyPnlUsd),
          path: { dailyPnlUsd, sessionId: `s${i}`, ...(receipts[i] ? { realizedPayoutUsd: receipts[i] } : {}) },
        },
      },
    })),
  });

/** Pede cada saque no primeiro dia em que o próprio lifecycle o oferece. */
function lifecycleOutcome(setup: Setup, path: number[]): { outcome: Outcome; receipts: number[] } {
  const receipts = path.map(() => 0);
  let result = runLifecycle(setup, path, receipts);
  for (let day = 0; day < path.length; day++) {
    const available = result.steps[day]?.contractualPayoutOpportunityUsd ?? 0;
    if (available <= 0) continue;
    receipts[day] = available;
    result = runLifecycle(setup, path, receipts);
  }
  const terminal = result.terminalAccounts.A!;
  return {
    receipts,
    outcome: {
      payouts: result.steps.flatMap((s, i) =>
        s.realizedPayoutUsd > 0
          ? [{ day: i + 1, grossAccountDebitUsd: cents(s.grossAccountDebitUsd), netReceiptUsd: cents(s.realizedPayoutUsd) }]
          : [],
      ),
      endingTradingEquityUsd: cents(terminal.equityUsd),
      endingExternalCashUsd: cents(OPENING_CASH + result.totalRealizedPayoutUsd),
      terminalStatus: terminal.status,
    },
  };
}

/**
 * O path-dependent sorteia cenários. Um cenário por dia distinto e uma semente
 * cujo sorteio sai na ordem do caminho: o teste escolhe a ordem dos dias, não o
 * resultado.
 */
function pathDependentConfig(setup: Setup, path: number[], receipts: number[]) {
  const keys = path.map((pnl, i) => `${pnl}|${receipts[i] ?? 0}`);
  const unique = [...new Set(keys)];
  const probability = unique.map((key) => keys.filter((k) => k === key).length / keys.length);
  const pick = (draw: number) => {
    let cumulative = 0;
    const at = probability.findIndex((p) => draw < (cumulative += p));
    return at < 0 ? unique.length - 1 : at;
  };
  const wanted = keys.map((key) => unique.indexOf(key));
  let seed = 1;
  for (; seed < 5_000_000; seed++) {
    const random = createJointScenarioPrng(seed);
    if (wanted.every((index) => pick(random.next()) === index)) break;
  }
  const sessions = path.map((_, i) => `s${i}`);
  return {
    accounts: [{ ...lifecycleAccount(setup), hedgeRatio: 1 }],
    scenarios: unique.map((key, i) => {
      const [pnl, receipt] = key.split('|').map(Number) as [number, number];
      return {
        scenarioId: `t${i}`,
        probability: probability[i]!,
        marketEvent: 'deterministic',
        outcomes: { A: outcomeOf(pnl) },
        accountPaths: {
          A: { sessionId: 's', sessionIdByPeriod: sessions, ...(receipt ? { realizedPayoutUsd: receipt } : {}) },
        },
      };
    }),
    iterations: 1,
    horizonPeriods: path.length,
    seed,
    availableCashUsd: OPENING_CASH,
    samplePathCount: 1,
  };
}

function assertPathDependent(setup: Setup, path: number[], receipts: number[], expected: Outcome) {
  const result = runPathDependentPortfolioMonteCarlo(pathDependentConfig(setup, path, receipts));
  const sample = result.samplePaths[0]!;
  assert.equal(sample.periodsSimulated, path.length);
  const sum = (pick: (p: Outcome['payouts'][number]) => number) =>
    cents(expected.payouts.reduce((acc, p) => acc + pick(p), 0));
  assert.deepEqual(
    {
      gross: cents(sample.grossAccountDebitUsd),
      net: cents(sample.realizedPayoutUsd),
      equity: cents(sample.terminalAccountEquityUsd.A!),
      cash: cents(sample.endingCashBalanceUsd),
      status: sample.terminalAccountStatus.A,
    },
    {
      gross: sum((p) => p.grossAccountDebitUsd),
      net: sum((p) => p.netReceiptUsd),
      equity: expected.endingTradingEquityUsd,
      cash: expected.endingExternalCashUsd,
      status: expected.terminalStatus,
    },
    'path-dependent',
  );
  if (expected.payouts.length === 0) {
    assert.equal(result.payoutOpportunityProbability, 0, 'nenhum valor disponível no path-dependent');
  }
}

/** Compara os quatro motores no mesmo caminho e devolve o resultado comum. */
function assertParity(setup: Setup, pick: (ledger: MonteCarloRunLedger) => boolean): Outcome {
  const run = monteCarloRuns(setup).find((r) => pick(r.ledger));
  assert.ok(run, 'nenhum run do Monte Carlo tem o caminho pedido');
  const path = run.ledger.dailyPnlUsd;
  const lifecycle = lifecycleOutcome(setup, path);
  assert.deepEqual(dailyOutcome(setup, path), run.outcome, 'diária × Monte Carlo');
  assert.deepEqual(lifecycle.outcome, run.outcome, 'lifecycle × Monte Carlo');
  assertPathDependent(setup, path, lifecycle.receipts, run.outcome);
  return run.outcome;
}

const allWins = (ledger: MonteCarloRunLedger) => ledger.dailyPnlUsd.every((pnl) => pnl > 0);
/** 15 pregões de +$500, sem saque: a equity guarda tudo e o caixa não muda. */
const NOTHING_PAID: Outcome = {
  payouts: [],
  endingTradingEquityUsd: 107_500,
  endingExternalCashUsd: OPENING_CASH,
  terminalStatus: 'active',
};

/** Bloqueio real: além de não oferecer valor, o lifecycle recusa um pedido. */
function assertBlockedEverywhere(setup: Setup) {
  assert.deepEqual(assertParity(setup, allWins), NOTHING_PAID);
  const path = Array(15).fill(500) as number[];
  assert.throws(() => runLifecycle(setup, path, path.map((_, i) => (i === 14 ? 1 : 0))), /Realized payout/);
}

test('paridade · Weekly com vários ciclos: dias 5, 10 e 15, split de 60%', () => {
  assert.deepEqual(assertParity({ firm: fp('fp-std-weekly') }, allWins), {
    payouts: [5, 10, 15].map((day) => ({ day, grossAccountDebitUsd: 2500, netReceiptUsd: 1500 })),
    endingTradingEquityUsd: 100_000,
    endingExternalCashUsd: OPENING_CASH + 4500,
    terminalStatus: 'active',
  });
});

test('paridade · Bi-Weekly: dia 10, split de 80%, e o lucro seguinte fica na conta', () => {
  assert.deepEqual(assertParity({ firm: fp('fp-std-bi-weekly') }, allWins), {
    payouts: [{ day: 10, grossAccountDebitUsd: 5000, netReceiptUsd: 4000 }],
    endingTradingEquityUsd: 102_500,
    endingExternalCashUsd: OPENING_CASH + 4000,
    terminalStatus: 'active',
  });
});

test('paridade · meta operacional não atingida adia ou impede o saque nos quatro motores', () => {
  const mc = { winRatePct: 95, sizingMode: 'dd_max_meta_dias' as const };
  // tp = meta ÷ divisor: +$500 por dia nos dois casos.
  const late = { firm: fp('fp-std-weekly'), targetUsd: 4000, mc: { ...mc, minDaysDivisor: 8 } };
  const paid = assertParity(late, allWins);
  assert.equal(paid.payouts[0]!.day, 8, 'o ciclo abre no dia 5; a meta só fecha no dia 8');
  assertBlockedEverywhere({ firm: fp('fp-std-weekly'), targetUsd: 8000, mc: { ...mc, minDaysDivisor: 16 } });
});

test('paridade · ciclo pronto com regra comum reprovada continua bloqueado', () => {
  const rule = (value: number) => ({ ...STD.fundedRules.profitBufferUsd, value, status: 'verified' as const });
  assertBlockedEverywhere({ firm: fp('fp-std-weekly', { profitBufferUsd: rule(7_500) }) });
  assertBlockedEverywhere({
    firm: fp('fp-std-weekly', { minProfitableDays: rule(5), minDailyProfitUsd: rule(501) }),
  });
});

test('paridade · perfil ausente ou inválido bloqueia', () => {
  assertBlockedEverywhere({ firm: fp(undefined) });
  assertBlockedEverywhere({ firm: fp('nao-existe') });
});

test('paridade · teto desconhecido bloqueia, com o preset publicado e sem fixture', () => {
  assertBlockedEverywhere({ firm: funded('funding-pips-std-100k') });
  assertBlockedEverywhere({ firm: fp('fp-std-weekly', { maxPayoutUsd: STD.fundedRules.maxPayoutUsd }) });
});

test('paridade · teto sintético limita o débito bruto e o excedente fica na conta', () => {
  assert.deepEqual(assertParity({ firm: fp('fp-std-weekly', { maxPayoutUsd: syntheticCap(1000) }) }, allWins), {
    payouts: [5, 10, 15].map((day) => ({ day, grossAccountDebitUsd: 1000, netReceiptUsd: 600 })),
    endingTradingEquityUsd: 104_500,
    endingExternalCashUsd: OPENING_CASH + 1800,
    terminalStatus: 'active',
  });
});

test('paridade · conta encerrada antes do saque não recebe nada', () => {
  const outcome = assertParity(
    { firm: fp('fp-std-weekly'), mc: { fundedWinRatePct: 50, fundedStopMaxUsd: 20_000 } },
    (l) => l.status === 'Reprovado (Stop)' && l.dailyPnlUsd.length > 1 && l.dailyPnlUsd.length < 5,
  );
  assert.deepEqual(outcome.payouts, []);
  assert.equal(outcome.terminalStatus, 'breached');
  assert.equal(outcome.endingExternalCashUsd, OPENING_CASH);
  assert.ok(outcome.endingTradingEquityUsd < 100_000);
});

/** Os 100 caminhos sorteados, com dias bons, ruins e contas encerradas. */
function assertRandomPathParity(setup: Setup): { payouts: number; breached: number } {
  const totals = { payouts: 0, breached: 0 };
  for (const [i, { ledger, outcome }] of monteCarloRuns(setup).entries()) {
    const label = `run ${i}: ${ledger.dailyPnlUsd.join(', ')}`;
    assert.deepEqual(dailyOutcome(setup, ledger.dailyPnlUsd), outcome, `diária · ${label}`);
    assert.deepEqual(lifecycleOutcome(setup, ledger.dailyPnlUsd).outcome, outcome, `lifecycle · ${label}`);
    totals.payouts += outcome.payouts.length;
    if (outcome.terminalStatus === 'breached') totals.breached += 1;
  }
  return totals;
}

const RANDOM_PATHS: MonteCarloOptions = {
  sizingMode: 'fixed_risk',
  baseRiskUsd: 1500,
  rewardToRisk: 1.2,
  winRatePct: 60,
  maxDays: 45,
};

test('paridade · caminhos sorteados da Funding Pips, com perdas e contas encerradas', () => {
  for (const profile of ['fp-std-weekly', 'fp-std-bi-weekly']) {
    const totals = assertRandomPathParity({ firm: fp(profile), targetUsd: 100, mc: RANDOM_PATHS });
    assert.ok(totals.payouts > 50 && totals.breached > 5, JSON.stringify({ profile, ...totals }));
  }
});

// ---------------------------------------------------------------------------
// On Demand: só avaliável com avisos do Striking System informados
// ---------------------------------------------------------------------------

test('paridade · On Demand sem histórico de avisos fica bloqueado', () => {
  assertBlockedEverywhere({ firm: fp('fp-on-demand') });
  assertBlockedEverywhere({ firm: fp('fp-on-demand'), history: {} });
  // Informar só o melhor dia não supre os avisos.
  assertBlockedEverywhere({ firm: fp('fp-on-demand'), history: { bestDayBeforeCycleUsd: 0 } });
});

test('paridade · On Demand com avisos inválidos ou no limite fica bloqueado', () => {
  // Válidos porém insuficientes: a conta continua bloqueada em todos os motores.
  for (const strikeWarnings of [3, 4]) {
    assertBlockedEverywhere({ firm: fp('fp-on-demand'), history: { strikeWarnings } });
  }
  // R3.7 · INVÁLIDOS não são mais "rodados e bloqueados": a simulação é
  // recusada com erro de campo (fail-closed) — nenhum agregado é produzido com
  // uma contagem impossível (-1), fracionária (1,5), NaN ou ausente (null).
  // `null` = NÃO informado (ausente-opcional) — continua chegando ao motor como
  // desconhecido e bloqueia o saque, sem erro de entrada. Ver o teste anterior.
  for (const strikeWarnings of [-1, 1.5, NaN]) {
    assert.throws(
      () => assertBlockedEverywhere({ firm: fp('fp-on-demand'), history: { strikeWarnings } }),
      /Avisos do Striking System/,
      `strikeWarnings=${String(strikeWarnings)} deve ser rejeitado`,
    );
  }
});

test('paridade · On Demand: aviso corta a parte do trader, não o débito bruto', () => {
  // 7 dias de $500 = $3.500 brutos. O split cai de 100% para 50% e 20%.
  for (const [strikeWarnings, net] of [[0, 3500], [1, 1750], [2, 700]] as const) {
    assert.deepEqual(assertParity({ firm: fp('fp-on-demand'), history: { strikeWarnings } }, allWins), {
      payouts: [7, 14].map((day) => ({ day, grossAccountDebitUsd: 3500, netReceiptUsd: net })),
      endingTradingEquityUsd: 100_500,
      endingExternalCashUsd: OPENING_CASH + 2 * net,
      terminalStatus: 'active',
    });
  }
});

test('paridade · On Demand sem teto verificado continua bloqueado mesmo com zero avisos', () => {
  assertBlockedEverywhere({
    firm: fp('fp-on-demand', { maxPayoutUsd: STD.fundedRules.maxPayoutUsd }),
    history: { strikeWarnings: 0 },
  });
});

test('paridade · caminhos sorteados do On Demand: o melhor dia de um ciclo pesa nos seguintes', () => {
  const totals = assertRandomPathParity({
    firm: fp('fp-on-demand'),
    history: { strikeWarnings: 1 },
    targetUsd: 100,
    mc: { ...RANDOM_PATHS, winRatePct: 85, maxDays: 90 },
  });
  assert.ok(totals.payouts > 100, JSON.stringify(totals));
});

const day = (mesaPnlUsd: number, i: number, strikeWarningsToDate?: number) => ({
  id: `d${i}`,
  mesaPnlUsd,
  intradayPeakOffsetUsd: 0,
  strikeWarningsToDate,
});

test('On Demand: aviso registrado no meio do caminho vale na diária e no lifecycle', () => {
  const setup: Setup = { firm: fp('fp-on-demand'), history: { strikeWarnings: 0 } };
  const warnings = [undefined, undefined, undefined, 1, undefined, undefined, undefined];
  const daily = runDailySimulation(
    warnings.map((w, i) => day(500, i, w)),
    setup.firm, arbitrage(setup, DAILY_FEE), 0, true, { enabled: true, activeDaysTarget: 1, shortTargetUsd: 500 },
    false, true, 0, setup.history,
  );
  const lifecycle = (steps: (number | undefined)[], history: PayoutCycleHistory | undefined, net: number) =>
    runContractualLifecycleSimulation({
      accounts: [{ ...lifecycleAccount(setup), payoutCycleHistory: history }],
      scenarios: steps.map((strikeWarningsToDate, i) => ({
        scenarioId: `d${i}`,
        accounts: {
          A: {
            outcome: outcomeOf(500),
            path: { dailyPnlUsd: 500, sessionId: `s${i}`, strikeWarningsToDate, ...(i === 6 && net ? { realizedPayoutUsd: net } : {}) },
          },
        },
      })),
    });
  assert.equal(daily.payoutsReceivedTotalUsd, 1750);
  assert.equal(daily.payoutsGrossDebitedTotalUsd, 3500);
  const paid = lifecycle(warnings, setup.history, 1750);
  assert.equal(paid.totalRealizedPayoutUsd, 1750);
  assert.equal(paid.totalGrossAccountDebitUsd, 3500);
  // Um total que diminui é inválido: avisos não reiniciam.
  assert.equal(lifecycle([1, 0, 0, 0, 0, 0, 0], setup.history, 0).peakContractualPayoutOpportunityUsd, 0);
  // O total lido no painel durante o caminho supre a ausência inicial.
  assert.equal(lifecycle([undefined, 0, 0, 0, 0, 0, 0], undefined, 3500).totalRealizedPayoutUsd, 3500);
});

test('On Demand: conta que já sacou exige o melhor dia dos ciclos anteriores', () => {
  const opportunity = (history: PayoutCycleHistory) =>
    runContractualLifecycleSimulation({
      accounts: [{
        ...lifecycleAccount({ firm: fp('fp-on-demand') }),
        initialPayoutsCompletedCount: 1,
        payoutCycleHistory: history,
      }],
      scenarios: Array.from({ length: 7 }, (_, i) => ({
        scenarioId: `d${i}`,
        accounts: { A: { outcome: outcomeOf(500), path: { dailyPnlUsd: 500, sessionId: `s${i}` } } },
      })),
    }).peakContractualPayoutOpportunityUsd;
  assert.equal(opportunity({ strikeWarnings: 0 }), 0, 'melhor dia desconhecido');
  assert.equal(opportunity({ strikeWarnings: 0, bestDayBeforeCycleUsd: 2000 }), 0, '2.000 ÷ 3.500 passa de 35%');
  assert.equal(opportunity({ strikeWarnings: 0, bestDayBeforeCycleUsd: 1200 }), 3500);
});

test('nenhum preset ativa o On Demand', () => {
  for (const firm of BASE_CATALOG) assert.notEqual(firm.fundedRules.payoutCycleProfileId, 'fp-on-demand', firm.id);
});

// ---------------------------------------------------------------------------
// Regressão fora da Funding Pips
// ---------------------------------------------------------------------------

/** Lifecycle × diária × saques do Monte Carlo em `days(ledger)` dias de cada run. */
function assertOtherFirmParity(id: string, days: (ledger: MonteCarloRunLedger) => number) {
  const firm = funded(id);
  const setup: Setup = {
    firm,
    targetUsd: 100,
    // Um aviso da Funding Pips não tem efeito em outra mesa.
    history: { strikeWarnings: 3 },
    mc: { ...RANDOM_PATHS, baseRiskUsd: firm.maxDrawdownUsd * 0.15 },
  };
  let payouts = 0;
  for (const { ledger } of monteCarloRuns(setup).slice(0, 30)) {
    const path = ledger.dailyPnlUsd.slice(0, days(ledger));
    if (path.length === 0) continue;
    const lifecycle = lifecycleOutcome(setup, path).outcome;
    const daily = dailyOutcome(setup, path);
    const label = `${id}: ${path.join(', ')}`;
    assert.deepEqual(lifecycle.payouts, daily.payouts, label);
    assert.deepEqual(daily.payouts, ledger.payouts.filter((p) => p.day <= path.length), label);
    assert.equal(lifecycle.terminalStatus, daily.terminalStatus, label);
    // O lifecycle refaz o bruto a partir do líquido arredondado: até 1 centavo por saque.
    for (const field of ['endingTradingEquityUsd', 'endingExternalCashUsd'] as const) {
      assert.ok(Math.abs(lifecycle[field] - daily[field]) <= 0.01 * daily.payouts.length + 1e-9, `${field} · ${label}`);
    }
    payouts += daily.payouts.length;
  }
  assert.ok(payouts > 15, `${id}: ${payouts} saques`);
}

test('paridade · Topstep e Lucid atuais, vários ciclos', () => {
  const ids = [
    'topstep-combine-50k-xfa',
    ...BASE_CATALOG.filter((f) => f.firmId === 'lucid-trading' && f.id !== 'lucid-50k-flex').map((f) => f.id),
  ];
  assert.ok(ids.length > 5);
  for (const id of ids) {
    assertOtherFirmParity(id, ({ dailyPnlUsd }) =>
      // Perda que para exatamente no piso: frações de centavo decidiriam o empate.
      dailyPnlUsd.at(-1)! % 10 === 0 ? dailyPnlUsd.length : dailyPnlUsd.length - 1,
    );
  }
});

test('paridade · Topstep e Lucid legados até o 1º saque', () => {
  // Depois do 1º saque, o lifecycle só reinicia os dias qualificados quando o
  // preset exige lucro líquido no ciclo; o Monte Carlo reinicia sempre. A
  // diferença é anterior a esta matriz e está em docs/audit/r3-final-acceptance.md.
  for (const id of ['topstep-50k', 'lucid-50k-flex']) {
    assertOtherFirmParity(id, (ledger) => ledger.payouts[0]?.day ?? 0);
  }
});
