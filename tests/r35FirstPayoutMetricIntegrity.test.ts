/**
 * R3.5 · Integridade da métrica de 1º payout (Monte Carlo).
 *
 * CONTRATO ÚNICO (fonte de verdade deste arquivo — espelhado no motor):
 *   SUCESSO DO 1º PAYOUT ≡ o run registrou ≥1 RECEIPT no ledger de payouts
 *   (`payouts.length > 0` / `payoutsCount > 0`).
 *   - Elegibilidade contratual NÃO é recebimento e NÃO é sucesso.
 *   - Em 'first_payout' o run é TERMINAL no 1º receipt: todo sucesso tem
 *     exatamente 1 payout, `status = 'Aprovado para Saque'`,
 *     `terminalReason = 'first_payout_approved'`, e o receipt ocorre no
 *     último dia do run (nunca é censurado nem segue recebendo).
 *   - Denominador = `numRuns` (todos os runs); média, percentis, min/max,
 *     histograma, curva diária e IC usam a MESMA população, com censurados
 *     incluídos pelo líquido interim do horizonte.
 *
 * Antes da correção (baseline b33960b5): `payoutCount` contava apenas o
 * STATUS terminal ('Aprovado para Saque'), enquanto o motor bookava payouts
 * sem cobertura e seguia vivo — o evento de payout ficava invisível para o
 * agregado (8 sucessos reportados vs 131 caminhos com receipt, seed 424242),
 * e a média era condicional a 250 de 300 runs.
 *
 * Caminhos, taxas e premissas são os das fixtures/presets do repositório —
 * nenhuma taxa de acerto externa é inventada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs, MonteCarloRunLedger, MonteCarloSummary, PropFirmPreset } from '../src/types/quant.ts';
import {
  aggregateMonteCarloRuns,
  runMonteCarloSimulation,
  type MonteCarloOptions,
  type MonteCarloRunOutcome,
} from '../src/utils/quant/monteCarlo.ts';
import { calculateArbitrage } from '../src/utils/quant/arbitrage.ts';
import { allowsUncoveredPayout, evaluatePayoutEligibility } from '../src/utils/quant/eligibility.ts';
import { roundCurrency, roundTo } from '../src/utils/quant/format.ts';

const firm = (id: string): PropFirmPreset => {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente`);
  return preset;
};

/** Inputs derivados do próprio preset (nenhuma premissa nova). */
const inputsOf = (preset: PropFirmPreset): ArbitrageInputs => ({
  hedgeFactorMode: 'include_dd',
  drawdownUsd: preset.maxDrawdownUsd,
  evaluationFeeUsd: preset.evaluationFeeUsd,
  activationFeeUsd: preset.activationFeeUsd,
  additionalProfitUsd: 150,
  totalTargetUsd: preset.phase1TargetUsd + preset.phase2TargetUsd,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: preset.profitSplitPct,
  refundOnFirstPayout: preset.refundOnFirstPayout,
});

/** Inputs congelados da auditoria R3.4 (lucid 50k flex). */
const AUDIT_ARB: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 98,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

const mean = (values: number[]): number => values.reduce((acc, v) => acc + v, 0) / values.length;

/**
 * CRN por run: cada run consome seu próprio sub-stream — os caminhos até o
 * 1º receipt são idênticos entre cenários com o mesmo seed, o que permite
 * comparar lifecycle × first_payout run a run.
 */
function simulate(
  preset: PropFirmPreset,
  arb: ArbitrageInputs,
  options: MonteCarloOptions
): MonteCarloSummary {
  const factor = calculateArbitrage(arb).hedgeFactor;
  return runMonteCarloSimulation(preset, arb, factor, {
    numRuns: 200,
    seed: 424242,
    runSeedStrategy: 'per_run',
    collectRunLedgers: true,
    collectRunNets: true,
    ...options,
  });
}

const firstPayout = (preset: PropFirmPreset, arb: ArbitrageInputs, options: MonteCarloOptions = {}) =>
  simulate(preset, arb, { journeyMode: 'first_payout', ...options });

const lifecycle = (preset: PropFirmPreset, arb: ArbitrageInputs, options: MonteCarloOptions = {}) =>
  simulate(preset, arb, { journeyMode: 'lifecycle', ...options });

const paidLedgers = (ledgers: readonly MonteCarloRunLedger[]) =>
  ledgers.filter((ledger) => ledger.payouts.length > 0);

/**
 * Reconciliação exata: cada número reportado é conferido contra os ledgers e
 * os líquidos individuais dos runs — nenhuma métrica fica sem lastro.
 */
function assertFirstPayoutReconciled(summary: MonteCarloSummary, label: string): void {
  const ledgers = summary.runLedgers!;
  const nets = summary.runNets!;
  assert.equal(ledgers.length, summary.numRuns, `${label}: um ledger por run`);
  assert.equal(nets.length, summary.numRuns, `${label}: um líquido por run`);

  const paid = paidLedgers(ledgers);

  // 1. Sucesso ≡ receipt. Nunca status/elegibilidade.
  assert.equal(summary.payoutCount, paid.length, `${label}: payoutCount = ledgers com receipt`);
  assert.equal(summary.payoutSuccessRatePct, roundTo((100 * paid.length) / summary.numRuns, 2), `${label}: taxa`);
  assert.equal(summary.avgPayoutsPerRun, roundTo(paid.length / summary.numRuns, 4), `${label}: payouts/run`);

  // 2. Todo sucesso é terminal no 1º payout, com exatamente um receipt.
  for (const [index, ledger] of ledgers.entries()) {
    if (ledger.payouts.length === 0) continue;
    assert.equal(ledger.payouts.length, 1, `${label}: run ${index} recebeu ${ledger.payouts.length} payouts`);
    assert.deepEqual(
      [ledger.status, ledger.terminalReason],
      ['Aprovado para Saque', 'first_payout_approved'],
      `${label}: run ${index} pagou mas não é terminal`
    );
    const receiptDay = ledger.payouts[0]!.day;
    assert.equal(receiptDay, ledger.dailyPnlUsd.length, `${label}: receipt fora do último dia do run ${index}`);
    assert.ok(receiptDay <= summary.horizonDays, `${label}: receipt além do horizonte`);
  }
  for (const [index, ledger] of ledgers.entries()) {
    if (ledger.payouts.length === 0) {
      assert.notEqual(ledger.status, 'Aprovado para Saque', `${label}: run ${index} sem receipt "aprovado"`);
    }
  }

  // 3. Denominador único: todos os runs, sem exclusão silenciosa.
  assert.equal(summary.statPopulation, 'all_runs', `${label}: população`);
  assert.equal(summary.statSampleSize, summary.numRuns, `${label}: denominador`);
  assert.equal(
    summary.payoutCount + summary.stopInEvalCount + summary.stopInFundedCount + summary.incompleteCount,
    summary.numRuns,
    `${label}: todo run tem exatamente um desfecho`
  );

  // 4. Média/percentis/min/max reconciliam com os líquidos individuais.
  assert.equal(summary.expectedNetUsd, roundCurrency(mean(nets)), `${label}: média`);
  assert.equal(summary.minNetUsd, roundCurrency(Math.min(...nets)), `${label}: mínimo`);
  assert.equal(summary.maxNetUsd, roundCurrency(Math.max(...nets)), `${label}: máximo`);

  // 5. Média condicional ao payout usa a MESMA lista de sucessos.
  const paidNets = nets.filter((_, index) => ledgers[index]!.payouts.length > 0);
  assert.equal(
    summary.avgPayoutNetUsd,
    paidNets.length > 0 ? roundCurrency(mean(paidNets)) : 0,
    `${label}: média do líquido no payout`
  );
  assert.equal(
    summary.avgNetAtFirstPayoutUsd,
    paidNets.length > 0 ? summary.avgPayoutNetUsd : null,
    `${label}: líquido no 1º payout`
  );

  // 6. O ledger é a evidência também do volume financeiro recebido.
  const ledgerReceipts = paid.reduce((acc, l) => acc + l.payouts[0]!.netReceiptUsd, 0);
  const summaryReceipts = summary.avgGrossPayoutsReceivedUsd * summary.numRuns;
  assert.ok(
    Math.abs(ledgerReceipts - summaryReceipts) <= 0.05 * Math.max(1, summary.numRuns),
    `${label}: recebimentos do ledger (${ledgerReceipts}) divergem do agregado (${summaryReceipts})`
  );
}

/** Outcome sintético mínimo para exercitar a agregação isoladamente. */
const outcome = (
  status: MonteCarloRunOutcome['status'],
  finalNetUsd: number,
  daysTaken: number,
  extra: Partial<MonteCarloRunOutcome> = {}
): MonteCarloRunOutcome => ({
  id: Math.trunc(finalNetUsd * 1000 + daysTaken),
  status,
  stoppedInEval: false,
  stoppedInFunded: false,
  passedEval: false,
  finalNetUsd,
  daysTaken,
  maxBrokerOutlayUsd: 1000,
  series: [finalNetUsd],
  ...extra,
});

// ---------------------------------------------------------------------------
// 1. Zero payouts
// ---------------------------------------------------------------------------

test('R3.5-1 · zero payouts: taxa 0, denominador completo e nenhum sucesso inventado', () => {
  const preset = firm('funding-pips-std-100k');
  const summary = firstPayout(preset, inputsOf(preset), {
    numRuns: 100,
    seed: 1,
    winRatePct: 5,
    maxDays: 15,
    rewardToRisk: 0.3,
    baseRiskUsd: 25,
  });

  assert.equal(summary.payoutCount, 0);
  assert.equal(summary.payoutSuccessRatePct, 0);
  assert.equal(summary.avgPayoutNetUsd, 0);
  assert.equal(summary.avgNetAtFirstPayoutUsd, null);
  assert.equal(summary.incompleteCount, 0);
  assert.equal(summary.stopInEvalCount + summary.stopInFundedCount, summary.numRuns);
  assert.ok(summary.runLedgers!.every((ledger) => ledger.payouts.length === 0));
  assertFirstPayoutReconciled(summary, 'zero payouts');
});

// ---------------------------------------------------------------------------
// 2. Exatamente um payout
// ---------------------------------------------------------------------------

test('R3.5-2 · exatamente um payout: 1 de 100, com o ledger como única evidência', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, { numRuns: 100, seed: 424242, winRatePct: 5, maxDays: 15 });

  assert.equal(summary.payoutCount, 1);
  assert.equal(summary.payoutSuccessRatePct, 1);
  assert.equal(paidLedgers(summary.runLedgers!).length, 1);
  assert.ok(summary.incompleteCount > 0, 'há caminhos censurados neste cenário');

  // Censurados entram na média: a população é todos os runs, não só terminais.
  const ledgers = summary.runLedgers!;
  const nets = summary.runNets!;
  const terminalNets = nets.filter((_, index) => ledgers[index]!.status !== 'Em Andamento');
  assert.ok(terminalNets.length < nets.length);
  assert.notEqual(summary.expectedNetUsd, roundCurrency(mean(terminalNets)));
  assert.equal(summary.expectedNetUsd, roundCurrency(mean(nets)));

  assertFirstPayoutReconciled(summary, 'um payout');
});

// ---------------------------------------------------------------------------
// 3. Vários ciclos elegíveis, um único recebimento
// ---------------------------------------------------------------------------

test('R3.5-3 · múltiplos payouts elegíveis na jornada, apenas o 1º é recebido (CRN)', () => {
  const preset = firm('lucid-50k-flex');
  const options: MonteCarloOptions = { numRuns: 200, seed: 424242, maxDays: 90 };
  const life = lifecycle(preset, AUDIT_ARB, options);
  const first = firstPayout(preset, AUDIT_ARB, options);

  const lifeLedgers = life.runLedgers!;
  const firstLedgers = first.runLedgers!;

  // Mesmos caminhos até o 1º receipt: a jornada "corta" no mesmo evento.
  assert.equal(life.payoutCount, first.payoutCount, 'mesmos runs recebem ≥1 payout');
  let multiCycleRuns = 0;
  for (let index = 0; index < lifeLedgers.length; index++) {
    const a = lifeLedgers[index]!;
    const b = firstLedgers[index]!;
    assert.equal(a.payouts.length > 0, b.payouts.length > 0, `run ${index}: divergência de recebimento`);
    if (a.payouts.length === 0) continue;
    assert.deepEqual(b.payouts[0], a.payouts[0], `run ${index}: 1º receipt difere entre modos`);
    if (a.payouts.length > 1) {
      multiCycleRuns += 1;
      assert.equal(b.payouts.length, 1, `run ${index}: 1º payout recebeu ${b.payouts.length} payouts`);
    }
  }
  assert.ok(multiCycleRuns > 0, 'o cenário precisa ter jornadas com ≥2 saques em lifecycle');

  assertFirstPayoutReconciled(first, 'multi-ciclo');
});

// ---------------------------------------------------------------------------
// 4. Hedge coverage: elegibilidade ≠ recebimento
// ---------------------------------------------------------------------------

test('R3.5-4a · gate de cobertura: contrato elegível sem cobertura não é elegível nem sucesso', () => {
  const preset = firm('lucid-50k-flex');
  const eligibility = evaluatePayoutEligibility(
    preset.accountSize + 3500,
    Array.from({ length: 10 }, () => ({ netMesaPnlUsd: 350 })),
    preset,
    90,
    undefined,
    {
      brokerCumulativePnlUsd: -60000,
      feesPaidCumulativeUsd: 98,
      feeRefundUsd: 0,
      payoutsReceivedCumulativeUsd: 0,
      requireHedgeCoverage: true,
      hedgeDuringFunded: true,
      effectiveFundedHedgeFactor: 11,
    }
  );

  // O contrato está cumprido...
  assert.equal(eligibility.isContractuallyEligible, true);
  // ...mas o saque não cobre hedge + taxas, então não é elegível.
  assert.equal(eligibility.coversHedgeAndFees, false);
  assert.equal(eligibility.isEligible, false);

  // O gate PERMITE o receipt sem cobertura apenas nas condições contratuais.
  assert.equal(allowsUncoveredPayout(eligibility, true, true), true, 'hedge ativo + sala ≥ $50 permite');
  assert.equal(allowsUncoveredPayout(eligibility, false, true), false, 'sem gate nunca permite');
  assert.equal(
    allowsUncoveredPayout({ ...eligibility, isSinglePayoutCappedBelowBreakEven: false }, true, false),
    false,
    'sem hedge na funded e sem teto que justifique: BLOQUEADO'
  );
  assert.equal(
    allowsUncoveredPayout({ ...eligibility, postPayoutDrawdownRemainingUsd: 49 }, true, true),
    false,
    'sem sala acima do piso ($49 < $50): BLOQUEADO'
  );
});

test('R3.5-4b · agregação: só o receipt conta — status sem receipt e bloqueio não são sucesso', () => {
  // Estados que o motor corrigido NÃO produz mais, mas que a agregação precisa
  // classificar pelo EVENTO (ledger), não pelo rótulo:
  //  · run "aprovado" sem nenhum receipt (bloqueado no gate / elegível não pago);
  //  · run com payout recebido e ainda "Em Andamento" (patologia pré-R3.5).
  const results = [
    outcome('Aprovado para Saque', 0, 5, { payoutsCount: 0, netAtFirstPayoutUsd: null, terminalReason: 'first_payout_approved' }),
    outcome('Em Andamento', 150, 15, { payoutsCount: 1, payoutsReceivedUsd: 1800, netAtFirstPayoutUsd: 150 }),
    outcome('Em Andamento', -400, 15, { payoutsCount: 0, netAtFirstPayoutUsd: null }),
  ];
  const agg = aggregateMonteCarloRuns(results, { numRuns: 3, longestDay: 15 });

  // Um único sucesso — o do receipt. O rótulo "aprovado" sem payout não conta
  // (e também não vira stop: simplesmente não é sucesso).
  assert.equal(agg.payoutCount, 1);
  // Censurados: o run sem payout no horizonte e o run patológico que recebeu e
  // seguiu vivo (estado que o motor corrigido não produz — ver R3.5-4c).
  assert.equal(agg.incompleteCount, 2);
  assert.equal(agg.stopInEvalCount + agg.stopInFundedCount, 0);
  // A estatística continua cobrindo TODOS os runs (inclusive o "aprovado" sem
  // receipt, que entra na média pelo líquido final do run).
  assert.equal(agg.statPopulation, 'all_runs');
  assert.equal(agg.statSampleSize, 3);
  assert.equal(agg.expectedNetUsd, roundCurrency(mean([0, 150, -400])));
});

test('R3.5-4c · gate ligado no motor: todo receipt termina o caminho (auditoria, 300 runs)', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, {
    numRuns: 300,
    seed: 424242,
    maxDays: 90,
    requireHedgeCoverageForPayout: true,
  });

  assertFirstPayoutReconciled(summary, 'gate ligado');
  assert.equal(paidLedgers(summary.runLedgers!).length, summary.payoutCount);
  assert.equal(summary.incompleteCount, 0, 'payout sem cobertura não deixa mais runs vivos');
  assert.ok(summary.runLedgers!.every((ledger) => ledger.payouts.length <= 1));
});

// ---------------------------------------------------------------------------
// 5. Encerramento antes do 1º payout / todos terminais
// ---------------------------------------------------------------------------

test('R3.5-5 · encerramento antes do 1º payout: stop sem receipt nunca é sucesso', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, { numRuns: 100, seed: 3, winRatePct: 5, maxDays: 15 });

  const ledgers = summary.runLedgers!;
  const stops = ledgers.filter((ledger) => ledger.status === 'Reprovado (Stop)');
  assert.ok(stops.length > 0, 'o cenário precisa de stops');
  assert.ok(stops.every((ledger) => ledger.payouts.length === 0), 'stop nunca carrega receipt');
  assert.equal(summary.payoutCount, 1);
  assert.equal(summary.stopInEvalCount + summary.stopInFundedCount, stops.length);
  assert.equal(summary.closedByPayoutCount, 0, 'first_payout não fecha conta por débito de saque');
  assertFirstPayoutReconciled(summary, 'stop antes do payout');
});

test('R3.5-6 · todos os caminhos terminais: denominador continua sendo todos os runs', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, { numRuns: 100, seed: 3, winRatePct: 5, maxDays: 15 });

  assert.equal(summary.incompleteCount, 0);
  assert.equal(summary.statSampleSize, summary.numRuns);
  assert.equal(summary.payoutCount + summary.stopInEvalCount + summary.stopInFundedCount, summary.numRuns);
  assertFirstPayoutReconciled(summary, 'todos terminais');
});

// ---------------------------------------------------------------------------
// 7. Misto terminal / não terminal
// ---------------------------------------------------------------------------

test('R3.5-7 · caminhos terminais e censurados misturados: média incondicional e censura explícita', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, { numRuns: 100, seed: 424242, winRatePct: 5, maxDays: 15 });

  assert.ok(summary.incompleteCount > 0, 'há censurados');
  assert.ok(summary.stopInEvalCount + summary.stopInFundedCount > 0, 'há stops');
  assert.ok(summary.payoutCount > 0, 'há sucesso');
  assert.equal(summary.statPopulation, 'all_runs');
  assert.equal(summary.statSampleSize, summary.numRuns);
  assertFirstPayoutReconciled(summary, 'misto');
});

// ---------------------------------------------------------------------------
// 8. Primeiro payout no último dia permitido
// ---------------------------------------------------------------------------

test('R3.5-8 · payout no último dia permitido conta uma vez e não vira censurado', () => {
  const preset = firm('lucid-50k-flex');
  const summary = firstPayout(preset, AUDIT_ARB, {
    numRuns: 200,
    seed: 424242,
    winRatePct: 90,
    maxDays: 30,
    baseRiskUsd: 25,
  });

  const ledgers = summary.runLedgers!;
  const lastDay = ledgers.filter((ledger) => ledger.payouts[0]?.day === summary.horizonDays);
  assert.ok(lastDay.length > 0, 'o cenário precisa de payout no último dia');
  for (const ledger of lastDay) {
    assert.equal(ledger.status, 'Aprovado para Saque');
    assert.equal(ledger.terminalReason, 'first_payout_approved');
    assert.equal(ledger.payouts.length, 1);
    assert.equal(ledger.dailyPnlUsd.length, summary.horizonDays);
  }
  assertFirstPayoutReconciled(summary, 'último dia');
});

// ---------------------------------------------------------------------------
// 9. Matriz de reconciliação exata (todos os modos)
// ---------------------------------------------------------------------------

test('R3.5-9 · matriz: contagem, taxa, denominador e média reconciliam com os ledgers', () => {
  const lucid = firm('lucid-50k-flex');
  const fundingPips = firm('funding-pips-std-100k');

  const scenarios: { label: string; preset: PropFirmPreset; arb: ArbitrageInputs; options: MonteCarloOptions }[] = [
    { label: 'auditoria gate ON', preset: lucid, arb: AUDIT_ARB, options: { numRuns: 300, seed: 424242, maxDays: 90, requireHedgeCoverageForPayout: true } },
    { label: 'auditoria gate OFF', preset: lucid, arb: AUDIT_ARB, options: { numRuns: 300, seed: 424242, maxDays: 90 } },
    { label: 'horizonte curto', preset: lucid, arb: AUDIT_ARB, options: { numRuns: 200, seed: 7, maxDays: 15 } },
    { label: 'payout no limite', preset: lucid, arb: AUDIT_ARB, options: { numRuns: 200, seed: 424242, winRatePct: 90, maxDays: 30, baseRiskUsd: 25 } },
    { label: 'zero payout', preset: fundingPips, arb: inputsOf(fundingPips), options: { numRuns: 100, seed: 1, winRatePct: 5, maxDays: 15, rewardToRisk: 0.3, baseRiskUsd: 25 } },
  ];

  for (const { label, preset, arb, options } of scenarios) {
    const summary = firstPayout(preset, arb, options);
    assertFirstPayoutReconciled(summary, label);
    assert.equal(
      summary.payoutCount,
      summary.runLedgers!.filter((ledger) => ledger.payouts.length > 0).length,
      `${label}: denominador do sucesso = ledgers com receipt`
    );
  }

  // Modo multi-payout: a contagem por EVENTO já era a regra — e continua.
  const life = lifecycle(lucid, AUDIT_ARB, { numRuns: 300, seed: 424242, maxDays: 90, requireHedgeCoverageForPayout: true });
  const lifeLedgers = life.runLedgers!;
  assert.equal(life.payoutCount, lifeLedgers.filter((ledger) => ledger.payouts.length > 0).length);
  assert.equal(life.statPopulation, 'terminal_only');
  assert.equal(life.statSampleSize, life.numRuns);
  assert.equal(life.expectedNetUsd, roundCurrency(mean(life.runNets!)));
  assert.ok(lifeLedgers.filter((ledger) => ledger.payouts.length > 1).length > 0, 'lifecycle segue multi-payout');
});

// ---------------------------------------------------------------------------
// 10. Regressão: modo multi-payout (lifecycle) bit-a-bit preservado
// ---------------------------------------------------------------------------

test('R3.5-10 · lifecycle (seed 424242, 300 runs, gate ON) preservado frente ao baseline', () => {
  const preset = firm('lucid-50k-flex');
  const summary = simulate(preset, AUDIT_ARB, {
    numRuns: 300,
    seed: 424242,
    journeyMode: 'lifecycle',
    requireHedgeCoverageForPayout: true,
    runSeedStrategy: 'shared_stream',
  });

  // Valores congelados ANTES da correção R3.5 (mesmo seed/inputs): o modo
  // multi-payout não muda nem em contagem, nem em caixa, nem em população.
  assert.deepEqual(
    {
      payoutCount: summary.payoutCount,
      payoutSuccessRatePct: summary.payoutSuccessRatePct,
      stopInEvalCount: summary.stopInEvalCount,
      stopInFundedCount: summary.stopInFundedCount,
      incompleteCount: summary.incompleteCount,
      completedAtHorizonCount: summary.completedAtHorizonCount,
      statSampleSize: summary.statSampleSize,
      statPopulation: summary.statPopulation,
      expectedNetUsd: summary.expectedNetUsd,
      medianNetUsd: summary.medianNetUsd,
      p10NetUsd: summary.p10NetUsd,
    },
    {
      payoutCount: 125,
      payoutSuccessRatePct: 41.67,
      stopInEvalCount: 131,
      stopInFundedCount: 113,
      incompleteCount: 0,
      completedAtHorizonCount: 56,
      statSampleSize: 300,
      statPopulation: 'terminal_only',
      expectedNetUsd: -2431.75,
      medianNetUsd: -1514.26,
      p10NetUsd: -6468.31,
    }
  );
  assert.equal(summary.meanCi95LowUsd, -2888.89);
  assert.equal(summary.meanCi95HighUsd, -1974.6);
});
