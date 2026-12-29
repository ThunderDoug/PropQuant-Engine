import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';
import {
  aggregateMonteCarloRuns,
  type MonteCarloOptions,
  type MonteCarloRunOutcome,
} from '../src/utils/quant/monteCarlo.ts';
import {
  allowsUncoveredPayout,
  evaluatePayoutEligibility,
} from '../src/utils/quant/eligibility.ts';
import {
  calculateArbitrage,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const cents = (value: number) => Math.round(value * 100) / 100;
const round4 = (value: number) => Math.round(value * 10000) / 10000;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function outcome(
  id: number,
  status: MonteCarloRunOutcome['status'],
  finalNetUsd: number,
  extra: Partial<MonteCarloRunOutcome> = {},
): MonteCarloRunOutcome {
  return {
    id,
    status,
    stoppedInEval: false,
    stoppedInFunded: false,
    passedEval: true,
    finalNetUsd,
    daysTaken: 1,
    maxBrokerOutlayUsd: 0,
    series: [finalNetUsd],
    payoutsCount: 0,
    payoutsReceivedUsd: 0,
    payoutsGrossDebitedUsd: 0,
    netAtFirstPayoutUsd: null,
    terminalReason: null,
    ...extra,
  };
}

function receiptOutcome(id: number, finalNetUsd: number, extra: Partial<MonteCarloRunOutcome> = {}) {
  return outcome(id, 'Aprovado para Saque', finalNetUsd, {
    payoutsCount: 1,
    payoutsReceivedUsd: 100,
    payoutsGrossDebitedUsd: 100,
    netAtFirstPayoutUsd: finalNetUsd,
    terminalReason: 'first_payout_approved',
    ...extra,
  });
}

const lucid = DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'lucid-50k-flex')!;
const lucidArb: ArbitrageInputs = {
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
const lucidHedge = calculateArbitrage(lucidArb).hedgeFactor;
const lucidOptions: MonteCarloOptions = {
  numRuns: 300,
  seed: 424242,
  runSeedStrategy: 'per_run',
  collectRunLedgers: true,
  collectRunNets: true,
  requireHedgeCoverageForPayout: true,
  maxDays: 90,
};

function runLucid(journeyMode: 'first_payout' | 'lifecycle', extra: MonteCarloOptions = {}) {
  return runMonteCarloSimulation(lucid, lucidArb, lucidHedge, {
    ...lucidOptions,
    ...extra,
    journeyMode,
  });
}

function ftmo(): PropFirmPreset {
  const firm = withR9FundedRules(BASE_CATALOG.find((candidate) => candidate.id === 'ftmo-1step-50k-cfd')!);
  firm.evaluationType = 'Instant';
  return firm;
}

function uncoveredPayoutFirm(): PropFirmPreset {
  const firm = ftmo();
  // Keep the contractual gate open, but make coverage fail and leave room
  // above the post-payout floor. This reaches allowsUncoveredPayout=true.
  firm.fundedRules.maxWithdrawalPct.value = 50;
  firm.fundedRules.maxWithdrawalPct.status = 'verified';
  return firm;
}

function ftmoArb(firm: PropFirmPreset, payoutGrossProfitUsd: number, evaluationFeeUsd = 0): ArbitrageInputs {
  return {
    hedgeFactorMode: 'fee_only',
    drawdownUsd: firm.maxDrawdownUsd,
    evaluationFeeUsd,
    activationFeeUsd: 0,
    additionalProfitUsd: 0,
    totalTargetUsd: 0,
    payoutGrossProfitUsd,
    profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80,
    refundOnFirstPayout: false,
  };
}

const ftmoOptions: MonteCarloOptions = {
  numRuns: 100,
  seed: 7,
  runSeedStrategy: 'per_run',
  protectDoubleLoss: false,
  funded101Enabled: false,
  collectRunLedgers: true,
  collectRunNets: true,
  sizingMode: 'dd_max_meta_dias',
  journeyMode: 'first_payout',
};

test('R3.5 · zero successful payouts and closure before the first payout stay failures', () => {
  const firm = ftmo();
  const summary = runMonteCarloSimulation(firm, ftmoArb(firm, 100), 0, {
    ...ftmoOptions,
    maxDays: 15,
    minDaysDivisor: 15,
    winRatePct: 5,
  });
  const ledgers = summary.runLedgers!;
  assert.equal(summary.payoutCount, 0);
  assert.equal(summary.payoutSuccessRatePct, 0);
  assert.equal(summary.payoutSuccessDenominator, 100);
  assert.equal(summary.invalidCount, 0);
  assert.ok(ledgers.every((ledger) => ledger.payouts.length === 0));
  assert.ok(
    ledgers.some(
      (ledger) =>
        ledger.status === 'Reprovado (Stop)' &&
        (ledger.terminalReason === 'daily_loss_limit_breached' ||
          ledger.terminalReason === 'max_drawdown_breached' ||
          ledger.terminalReason === 'daily_loss_limit_breached;max_drawdown_breached'),
    ),
    'a closure before any receipt must remain a stop, not a success',
  );
});

test('R3.5 · exactly one receipt is counted once and a payout on the final permitted day is terminal', () => {
  const firm = ftmo();
  const summary = runMonteCarloSimulation(firm, ftmoArb(firm, 358 * 15, 500), 0, {
    ...ftmoOptions,
    maxDays: 15,
    minDaysDivisor: 15,
    winRatePct: 95,
  });
  const ledgers = summary.runLedgers!;
  const horizonWinners = ledgers.filter(
    (ledger) =>
      ledger.dailyPnlUsd.length === 15 && ledger.dailyPnlUsd.every((pnl) => pnl === 358),
  );
  assert.ok(horizonWinners.length > 0, 'the fixture must contain horizon-day winners');
  for (const ledger of horizonWinners) {
    assert.equal(ledger.payouts.length, 1);
    assert.equal(ledger.payouts[0]!.day, 15);
    assert.equal(ledger.status, 'Aprovado para Saque');
    assert.equal(ledger.terminalReason, 'first_payout_approved');
  }
  assert.ok(ledgers.every((ledger) => ledger.payouts.length <= 1));
  assert.equal(
    summary.payoutCount,
    ledgers.filter((ledger) => ledger.payouts.length === 1).length,
  );
  assert.equal(summary.payoutSuccessDenominator, summary.numRuns);
  assert.equal(summary.incompleteCount, 0);
  assert.equal(summary.statSampleSize, summary.numRuns);
});

test('R3.5 · contractual eligibility without coverage or room is not a received payout', () => {
  const firm = ftmo();
  const summary = runMonteCarloSimulation(firm, ftmoArb(firm, 358 * 14, 1_000_000), 0, {
    ...ftmoOptions,
    maxDays: 45,
    minDaysDivisor: 14,
    winRatePct: 95,
    requireHedgeCoverageForPayout: true,
    hedgeDuringFunded: true,
  });
  const ledgers = summary.runLedgers!;
  const fourteenWinners = ledgers.filter(
    (ledger) =>
      ledger.dailyPnlUsd.length >= 14 && ledger.dailyPnlUsd.slice(0, 14).every((pnl) => pnl === 358),
  );
  assert.ok(fourteenWinners.length > 0);
  assert.ok(fourteenWinners.every((ledger) => ledger.payouts.length === 0));
  assert.equal(
    summary.payoutCount,
    ledgers.filter((ledger) => ledger.payouts.length > 0).length,
  );

  // The same state is contractually eligible, but the operational coverage
  // gate fails and the $50 post-payout room rule blocks the uncovered receipt.
  const eligibility = evaluatePayoutEligibility(
    55_012,
    Array.from({ length: 14 }, () => ({ netMesaPnlUsd: 358 })),
    firm,
    undefined,
    100,
    {
      brokerCumulativePnlUsd: 0,
      feesPaidCumulativeUsd: 1_000_000,
      feeRefundUsd: 0,
      payoutsReceivedCumulativeUsd: 0,
      payoutsCompletedCount: 0,
      payoutsGrossDebitedCumulativeUsd: 0,
      requireHedgeCoverage: true,
      hedgeDuringFunded: true,
      effectiveFundedHedgeFactor: 0,
      highWaterMarkUsd: 55_012,
      highestCloseUsd: 55_012,
    },
  );
  assert.equal(eligibility.isContractuallyEligible, true);
  assert.equal(eligibility.isEligible, false);
  assert.equal(eligibility.coversHedgeAndFees, false);
  assert.equal(allowsUncoveredPayout(eligibility, true, true), false);
});

test('R3.5 · an uncovered but allowed receipt is booked once and ends first_payout', () => {
  const firm = uncoveredPayoutFirm();
  const options: MonteCarloOptions = {
    ...ftmoOptions,
    maxDays: 45,
    minDaysDivisor: 14,
    winRatePct: 95,
    requireHedgeCoverageForPayout: true,
    hedgeDuringFunded: true,
  };
  const inputs = ftmoArb(firm, 358 * 14, 1_000_000);
  const first = runMonteCarloSimulation(firm, inputs, 0, options);
  const lifecycle = runMonteCarloSimulation(firm, inputs, 0, {
    ...options,
    journeyMode: 'lifecycle',
  });
  const receiptPaths = first.runLedgers!.filter((ledger) => ledger.payouts.length > 0);
  assert.ok(receiptPaths.length > 0);
  assert.ok(receiptPaths.every((ledger) => ledger.payouts.length === 1));
  assert.ok(receiptPaths.every((ledger) => ledger.payouts[0]!.day === 14));
  assert.ok(receiptPaths.every((ledger) => ledger.status === 'Aprovado para Saque'));
  assert.equal(first.payoutCount, receiptPaths.length);
  assert.equal(first.runLedgers!.filter((ledger) => ledger.payouts.length > 1).length, 0);
  assert.ok(lifecycle.runLedgers!.some((ledger) => ledger.payouts.length > 1));
  assert.equal(first.payoutSuccessDenominator, first.numRuns);
});

test('R3.5 · lifecycle keeps multiple payouts while first_payout keeps only the first receipt', () => {
  const lifecycle = runLucid('lifecycle');
  const first = runLucid('first_payout');
  const lifecycleLedgers = lifecycle.runLedgers!;
  const firstLedgers = first.runLedgers!;
  assert.ok(lifecycleLedgers.some((ledger) => ledger.payouts.length > 1));
  assert.ok(firstLedgers.every((ledger) => ledger.payouts.length <= 1));
  for (let i = 0; i < firstLedgers.length; i++) {
    assert.deepEqual(firstLedgers[i]!.payouts, lifecycleLedgers[i]!.payouts.slice(0, 1), `run ${i}`);
  }
  const receiptRuns = firstLedgers.filter((ledger) => ledger.payouts.length > 0);
  assert.equal(first.payoutCount, receiptRuns.length);
  assert.equal(first.payoutSuccessDenominator, first.numRuns);
  assert.equal(first.payoutSuccessRatePct, cents((receiptRuns.length / first.numRuns) * 100));
  assert.equal(first.incompleteCount, 0);
  assert.equal(first.invalidCount, 0);
  assert.equal(first.statSampleSize, first.numRuns);
  assert.equal(first.expectedNetUsd, cents(sum(first.runNets!) / first.numRuns));
  assert.equal(
    first.avgPayoutsPerRun,
    round4(sum(firstLedgers.map((ledger) => ledger.payouts.length)) / first.numRuns),
  );
  assert.equal(
    first.avgAssumedPaidNetPayoutUsd,
    cents(
      sum(firstLedgers.map((ledger) => sum(ledger.payouts.map((payout) => payout.netReceiptUsd)))) /
        first.numRuns,
    ),
  );
});

test('R3.5 · interim paths and runNets use the same all-valid-path population', () => {
  const summary = runLucid('first_payout', {
    maxDays: 45,
    requireHedgeCoverageForPayout: false,
  });
  assert.equal(summary.incompleteCount, 3);
  assert.equal(summary.invalidCount, 0);
  assert.equal(summary.statPopulation, 'all_runs');
  assert.equal(summary.statSampleSize, summary.numRuns);
  assert.equal(summary.runNets?.length, summary.statSampleSize);
  assert.equal(summary.runLedgers?.length, summary.statSampleSize);
  assert.equal(summary.runIds?.length, summary.statSampleSize);
  assert.equal(
    summary.expectedNetUsd,
    cents(sum(summary.runNets!) / summary.statSampleSize),
  );
});

test('R3.5 · all terminal paths reconcile exactly against individual ledgers', () => {
  const summary = runLucid('first_payout');
  const ledgers = summary.runLedgers!;
  const successful = ledgers.filter((ledger) => ledger.payouts.length > 0);
  assert.equal(summary.incompleteCount, 0);
  assert.equal(summary.invalidCount, 0);
  assert.equal(summary.statSampleSize, summary.numRuns);
  assert.equal(summary.payoutSuccessDenominator, summary.numRuns);
  assert.equal(summary.payoutCount, successful.length);
  assert.equal(summary.payoutSuccessRatePct, cents((successful.length / summary.numRuns) * 100));
  assert.equal(summary.expectedNetUsd, cents(sum(summary.runNets!) / summary.numRuns));
  assert.equal(summary.runIds?.length, summary.statSampleSize);
  assert.equal(summary.runNets?.length, summary.statSampleSize);
  assert.equal(summary.runLedgers?.length, summary.statSampleSize);
  assert.deepEqual(summary.runIds, summary.runNets?.map((_, index) => index));
  assert.equal(
    summary.avgGrossAccountDebitUsd,
    cents(
      sum(ledgers.map((ledger) => sum(ledger.payouts.map((payout) => payout.grossAccountDebitUsd)))) /
        summary.numRuns,
    ),
  );
});

test('R3.5 · mixed terminal/nonterminal and invalid paths are explicit and use one valid denominator', () => {
  const results = [
    receiptOutcome(0, 100, { daysTaken: 2, series: [50, 100] }),
    receiptOutcome(1, 80, {
      status: 'Reprovado (Stop)',
      stoppedInFunded: true,
      terminalReason: 'post_payout_drawdown_breached',
      netAtFirstPayoutUsd: 90,
      daysTaken: 3,
      series: [40, 80],
    }),
    outcome(2, 'Reprovado (Stop)', -50, {
      stoppedInFunded: true,
      terminalReason: 'max_drawdown_breached',
    }),
    outcome(3, 'Em Andamento', -25, { daysTaken: 15, series: [-25] }),
    // Approved status without a receipt is invalid, not a successful payout.
    outcome(4, 'Aprovado para Saque', 999, { daysTaken: 2, series: [999] }),
    outcome(5, 'Reprovado (Stop)', Number.NaN, { series: [Number.NaN] }),
  ];
  const agg = aggregateMonteCarloRuns(results, {
    numRuns: results.length,
    longestDay: 15,
    journeyMode: 'first_payout',
  });
  assert.equal(agg.invalidCount, 2);
  assert.equal(agg.payoutSuccessDenominator, 4);
  assert.equal(agg.payoutCount, 2);
  assert.equal(agg.payoutSuccessRatePct, 50);
  assert.equal(agg.incompleteCount, 1);
  assert.equal(agg.stopInFundedCount, 2);
  assert.equal(agg.closedByPayoutCount, 1);
  assert.equal(agg.expectedNetUsd, 26.25); // (100 + 80 - 50 - 25) / 4 valid paths
  assert.equal(agg.statSampleSize, 4);
  assert.equal(agg.statPopulation, 'all_runs');
  assert.equal(agg.avgNetAtFirstPayoutUsd, 95); // (100 + 90) / 2, before closure charge
  assert.equal(agg.avgPayoutNetUsd, 90); // final net of the two successful paths
});

test('R3.5 · an open path with a booked receipt is both incomplete and a success', () => {
  const openReceipt = receiptOutcome(0, 100, {
    status: 'Em Andamento',
    terminalReason: null,
    daysTaken: 15,
    series: [100],
  });
  const stopped = outcome(1, 'Reprovado (Stop)', -50, {
    stoppedInFunded: true,
    terminalReason: 'max_drawdown_breached',
  });
  const agg = aggregateMonteCarloRuns([openReceipt, stopped], {
    numRuns: 2,
    longestDay: 15,
    journeyMode: 'first_payout',
  });
  assert.equal(agg.payoutCount, 1);
  assert.equal(agg.incompleteCount, 1);
  assert.equal(agg.stopCount, 1);
  assert.equal(agg.payoutSuccessDenominator, 2);
  assert.equal(agg.payoutSuccessRatePct, 50);
  assert.equal(agg.expectedNetUsd, 25);
  assert.equal(agg.statPopulation, 'all_runs');
});

test('R3.5 · malformed, approved-without-receipt, missing and excess paths are counted', () => {
  const valid = receiptOutcome(0, 100);
  const approvedWithoutReceipt = outcome(1, 'Aprovado para Saque', 999);
  const agg = aggregateMonteCarloRuns([valid, approvedWithoutReceipt], {
    numRuns: 4,
    longestDay: 1,
    journeyMode: 'first_payout',
  });
  // One malformed path plus two missing requested paths; no zero is invented.
  assert.equal(agg.invalidCount, 3);
  assert.equal(agg.payoutSuccessDenominator, 1);
  assert.equal(agg.statSampleSize, 1);
  assert.equal(agg.payoutCount, 1);
  assert.equal(agg.payoutSuccessRatePct, 100);
  assert.equal(agg.expectedNetUsd, 100);
  assert.equal(agg.statPopulation, 'terminal_only');

  const excess = aggregateMonteCarloRuns([valid, valid, valid], {
    numRuns: 1,
    longestDay: 1,
    journeyMode: 'first_payout',
  });
  assert.equal(excess.invalidCount, 2);
  assert.equal(excess.statSampleSize, 1);
  assert.equal(excess.payoutSuccessDenominator, 1);

  const contradictoryZero = outcome(6, 'Reprovado (Stop)', -10, {
    payoutsCount: 0,
    payoutsReceivedUsd: 100,
  });
  const contradictory = aggregateMonteCarloRuns([valid, contradictoryZero], {
    numRuns: 2,
    longestDay: 1,
    journeyMode: 'first_payout',
  });
  assert.equal(contradictory.invalidCount, 1);
  assert.equal(contradictory.payoutCount, 1);
  assert.equal(contradictory.payoutSuccessDenominator, 1);
  assert.equal(contradictory.expectedNetUsd, 100);
});

test('R3.5 · zero valid paths fail closed instead of publishing zero-valued statistics', () => {
  const invalid = outcome(0, 'Aprovado para Saque', 999);
  const malformed = outcome(1, 'Reprovado (Stop)', Number.NaN, { series: [Number.NaN] });
  assert.throws(
    () =>
      aggregateMonteCarloRuns([invalid, malformed], {
        numRuns: 4,
        longestDay: 1,
        journeyMode: 'first_payout',
      }),
    /first_payout has 0 valid paths \(invalid=2, missing=2, excess=0\)/,
  );

  // Lifecycle retains its legacy empty/fallback aggregation behavior.
  const lifecycle = aggregateMonteCarloRuns([], {
    numRuns: 0,
    longestDay: 1,
    journeyMode: 'lifecycle',
  });
  assert.equal(lifecycle.statSampleSize, 0);
  assert.equal(lifecycle.statPopulation, 'all_runs_fallback');
});

test('R3.5 · exactly one of two terminal paths succeeds and the mean uses both', () => {
  const agg = aggregateMonteCarloRuns(
    [
      receiptOutcome(0, 100),
      outcome(1, 'Reprovado (Stop)', -50, {
        stoppedInFunded: true,
        terminalReason: 'max_drawdown_breached',
      }),
    ],
    { numRuns: 2, longestDay: 1, journeyMode: 'first_payout' },
  );
  assert.equal(agg.payoutCount, 1);
  assert.equal(agg.payoutSuccessDenominator, 2);
  assert.equal(agg.payoutSuccessRatePct, 50);
  assert.equal(agg.incompleteCount, 0);
  assert.equal(agg.invalidCount, 0);
  assert.equal(agg.statSampleSize, 2);
  assert.equal(agg.statPopulation, 'terminal_only');
  assert.equal(agg.expectedNetUsd, 25);
});
