/**
 * R3.6 — payout-induced closure accounting.
 *
 * The r9 rules are synthetic fixtures used only to reproduce the floor
 * boundary. The accounting assertions are independent of the Monte Carlo PRNG:
 * the same daily path and receipt are replayed through Daily, lifecycle and the
 * path-dependent engine.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type {
  ArbitrageInputs,
  DailyTradeEntry,
  MonteCarloRunLedger,
  PropFirmPreset,
} from '../src/types/quant.ts';
import {
  runContractualLifecycleSimulation,
  type ContractualLifecycleConfig,
} from '../src/utils/contractualLifecycleEngine.ts';
import { runPathDependentPortfolioMonteCarlo } from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import { runUnifiedPortfolioSimulation } from '../src/utils/unifiedPortfolioSimulationEngine.ts';
import { runDailySimulation } from '../src/utils/quant/daily.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import {
  computePhaseDrawdownFloor,
  isClosedByPayout,
} from '../src/utils/quant/drawdown.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const FTMO = 'ftmo-1step-50k-cfd';
const CLOSED_BY_PAYOUT = 'post_payout_drawdown_breached';
const OPENING_CASH = 1_000;
const cents = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const grossDebits = (ledger: MonteCarloRunLedger) =>
  cents(sum(ledger.payouts.map((payout) => payout.grossAccountDebitUsd)));
const netReceipts = (ledger: MonteCarloRunLedger) =>
  cents(sum(ledger.payouts.map((payout) => payout.netReceiptUsd)));

function firmWithDrawdown(drawdownUsd = 5_000): PropFirmPreset {
  const firm = withR9FundedRules(BASE_CATALOG.find((item) => item.id === FTMO)!);
  firm.evaluationType = 'Instant';
  firm.fundedRules.maxDrawdown.amountUsd.value = drawdownUsd;
  firm.maxDrawdownUsd = drawdownUsd;
  return firm;
}

function arbitrage(
  firm: PropFirmPreset,
  targetUsd: number,
  feeUsd = 0,
): ArbitrageInputs {
  return {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: firm.maxDrawdownUsd,
    evaluationFeeUsd: feeUsd,
    activationFeeUsd: 0,
    additionalProfitUsd: 0,
    totalTargetUsd: 0,
    payoutGrossProfitUsd: targetUsd,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  };
}

interface McFixtureOptions {
  factor?: number;
  coverage?: boolean;
  feeUsd?: number;
  drawdownUsd?: number;
  journeyMode?: 'lifecycle' | 'first_payout';
  maxDays?: number;
}

/** Returns runs whose first 14 days are exactly the requested winning path. */
function mcRuns(winUsd: number, options: McFixtureOptions = {}) {
  const firm = firmWithDrawdown(options.drawdownUsd);
  const summary = runMonteCarloSimulation(
    firm,
    arbitrage(firm, winUsd * 14, options.feeUsd ?? 0),
    options.factor ?? 1,
    {
      numRuns: 100,
      seed: 7,
      runSeedStrategy: 'per_run',
      protectDoubleLoss: false,
      funded101Enabled: false,
      collectRunLedgers: true,
      collectRunNets: true,
      maxDays: options.maxDays ?? 45,
      sizingMode: 'dd_max_meta_dias',
      minDaysDivisor: 14,
      winRatePct: 95,
      requireHedgeCoverageForPayout: options.coverage ?? false,
      journeyMode: options.journeyMode ?? 'lifecycle',
    },
  );
  const runs = summary.runLedgers!.map((ledger, index) => ({
    ledger,
    netUsd: summary.runNets![index]!,
    externalCashNetUsd: summary.runExternalCashNets?.[index],
  })).filter(({ ledger }) =>
    ledger.dailyPnlUsd.length >= 14 &&
    ledger.dailyPnlUsd.slice(0, 14).every((pnl) => pnl === winUsd));
  assert.ok(runs.length > 0, 'the fixture must contain the requested path');
  return { firm, summary, runs };
}

function dailyRun(
  winUsd: number,
  factor = 1,
  coverage = false,
  feeUsd = 0,
  drawdownUsd = 5_000,
) {
  const firm = firmWithDrawdown(drawdownUsd);
  const entries: DailyTradeEntry[] = Array.from({ length: 14 }, (_, index) => ({
    id: `d${index}`,
    mesaPnlUsd: winUsd,
    intradayPeakOffsetUsd: 0,
  }));
  return {
    firm,
    summary: runDailySimulation(
      entries,
      firm,
      arbitrage(firm, winUsd * 14, feeUsd),
      factor,
      true,
      undefined,
      false,
      coverage,
    ),
  };
}

/** A valid funded state immediately after 13 identical winning days. */
function snapshot(winUsd: number, firm: PropFirmPreset) {
  const priorProfitUsd = 13 * winUsd;
  const balanceUsd = firm.accountSize + priorProfitUsd;
  return {
    initialBalanceUsd: balanceUsd,
    initialEquityUsd: balanceUsd,
    initialCumulativeProfitUsd: priorProfitUsd,
    initialHighWaterMarkUsd: balanceUsd,
    initialPayoutCycleElapsedDays: 13,
    initialPriorDailyPnlUsd: Array<number>(13).fill(winUsd),
    initialPriorTradingDays: 13,
  };
}

interface LifecycleFixtureOptions extends McFixtureOptions {
  requestReceipt?: boolean;
}

function lifecycleConfig(
  winUsd: number,
  options: LifecycleFixtureOptions = {},
): ContractualLifecycleConfig {
  const firm = firmWithDrawdown(options.drawdownUsd);
  const factor = options.factor ?? 1;
  const receipt = cents(winUsd * 14 * 0.9);
  return {
    accounts: [{
      accountId: 'A',
      firm,
      initialPhase: 'funded',
      ...snapshot(winUsd, firm),
      payoutTargetUsd: winUsd * 14,
      requireHedgeCoverageForPayout: options.coverage ?? false,
      hedgeDuringFunded: true,
    }],
    scenarios: [{
      scenarioId: 'day14',
      accounts: {
        A: {
          outcome: {
            grossPnlUsd: winUsd,
            outcomeType: 'win',
            accountStatus: 'active',
            payoutStatus: 'eligible',
          },
          path: {
            dailyPnlUsd: winUsd,
            sessionId: 's14',
            // Running totals for the same constant mirror on the 14 wins.
            brokerPnlToDateUsd: cents(-factor * winUsd * 14),
            feesPaidToDateUsd: options.feeUsd ?? 0,
            feeRefundIfPaidUsd: 0,
            ...(options.requestReceipt === false ? {} : { realizedPayoutUsd: receipt }),
          },
        },
      },
    }],
  };
}

function lifecycleRun(winUsd: number, options: LifecycleFixtureOptions = {}) {
  return runContractualLifecycleSimulation(lifecycleConfig(winUsd, options));
}

function pathDependentRun(
  winUsd: number,
  options: LifecycleFixtureOptions & { periods?: number } = {},
) {
  const firm = firmWithDrawdown(options.drawdownUsd);
  const periods = options.periods ?? 1;
  const receipt = cents(winUsd * 14 * 0.9);
  return runPathDependentPortfolioMonteCarlo({
    accounts: [{
      accountId: 'A',
      firm,
      initialPhase: 'funded',
      ...snapshot(winUsd, firm),
      payoutTargetUsd: winUsd * 14,
      hedgeRatio: 1,
      upfrontCashCommitmentUsd: 0,
    }],
    scenarios: [{
      scenarioId: 'day14',
      probability: 1,
      marketEvent: 'deterministic',
      outcomes: {
        A: {
          grossPnlUsd: winUsd,
          outcomeType: 'win',
          accountStatus: 'active',
          payoutStatus: 'eligible',
        },
      },
      accountPaths: {
        A: {
          sessionId: 's0',
          sessionIdByPeriod: Array.from({ length: periods }, (_, index) => `s${index}`),
          ...(options.requestReceipt === false ? {} : { realizedPayoutUsd: receipt }),
        },
      },
    }],
    iterations: 1,
    horizonPeriods: periods,
    seed: 1,
    availableCashUsd: OPENING_CASH,
    samplePathCount: 1,
  });
}

/** All paths in this helper are winning days, so the mirror has a closed form. */
function assertMcIdentity(
  firm: PropFirmPreset,
  ledger: MonteCarloRunLedger,
  finalNetUsd: number,
  factor: number,
  feeUsd = 0,
) {
  const tradingPnlUsd = sum(ledger.dailyPnlUsd);
  const grossUsd = grossDebits(ledger);
  const receiptUsd = netReceipts(ledger);
  const brokerPnlUsd = cents(-factor * tradingPnlUsd);
  assert.equal(
    cents(ledger.endingTradingEquityUsd),
    cents(firm.accountSize + tradingPnlUsd - grossUsd),
    'trading equity = opening equity + trading P&L − gross debits',
  );
  assert.equal(
    cents(finalNetUsd),
    cents(receiptUsd + brokerPnlUsd - feeUsd),
    'a payout-induced closure adds no drawdown cash flow',
  );
}

test('reported closure reconciles in MC, Daily, lifecycle and path-dependent engines', () => {
  const { firm, runs } = mcRuns(358, { factor: 1 });
  const selected = runs.find(({ ledger }) => ledger.terminalReason === CLOSED_BY_PAYOUT);
  assert.ok(selected, 'the reported 14-win path must close on day 14');
  const { ledger, netUsd } = selected;
  assert.deepEqual(ledger.payouts, [{
    day: 14,
    grossAccountDebitUsd: 5_012,
    netReceiptUsd: 4_510.80,
  }]);
  assert.equal(ledger.dailyPnlUsd.length, 14);
  assert.equal(ledger.endingTradingEquityUsd, 50_000);
  assert.equal(netUsd, -501.20);
  assert.equal(selected.externalCashNetUsd, -501.20);
  assertMcIdentity(firm, ledger, netUsd, 1);

  const daily = dailyRun(358).summary;
  assert.equal(daily.status, 'Aprovado para Saque');
  assert.equal(daily.finalNetOutcomeUsd, netUsd);
  assert.equal(daily.externalCashNetUsd, netUsd);
  assert.equal(daily.payoutsGrossDebitedTotalUsd, 5_012);
  assert.equal(daily.payoutsReceivedTotalUsd, 4_510.80);
  assert.equal(daily.endingTradingEquityUsd, ledger.endingTradingEquityUsd);
  const floorUsd = computePhaseDrawdownFloor(
    firm.accountSize,
    5_000,
    firm.fundedRules.maxDrawdown,
    55_012,
    true,
  );
  assert.equal(isClosedByPayout(daily.endingTradingEquityUsd, floorUsd), true);

  const lifecycle = lifecycleRun(358, { factor: 1 });
  assert.equal(lifecycle.terminalAccounts.A!.status, 'breached');
  assert.equal(lifecycle.transitions.at(-1)!.reason, CLOSED_BY_PAYOUT);
  assert.equal(lifecycle.totalGrossAccountDebitUsd, 5_012);
  assert.equal(lifecycle.totalRealizedPayoutUsd, 4_510.80);
  assert.equal(lifecycle.terminalAccounts.A!.equityUsd, 50_000);

  const pathDependent = pathDependentRun(358);
  const sample = pathDependent.samplePaths[0]!;
  assert.equal(sample.terminalAccountStatus.A, 'breached');
  assert.equal(sample.terminalAccountEquityUsd.A, 50_000);
  assert.equal(sample.grossAccountDebitUsd, 5_012);
  assert.equal(sample.realizedPayoutUsd, 4_510.80);
  assert.equal(sample.endingCashBalanceUsd, OPENING_CASH + 4_510.80);
  assert.equal(sample.periodsSimulated, 1, 'the portfolio stop prevents a later receipt');

  // The common external-cash identity, with opening cash shown explicitly.
  const brokerPnlUsd = -5_012;
  const externalCashUsd = cents(OPENING_CASH + 4_510.80 + brokerPnlUsd);
  assert.equal(externalCashUsd, cents(OPENING_CASH + netUsd));
});

test('closure and first-payout modes share the receipt valuation, not the terminal label', () => {
  const lifecycle = mcRuns(358, { factor: 1, journeyMode: 'lifecycle' });
  const first = mcRuns(358, { factor: 1, journeyMode: 'first_payout' });
  const closed = lifecycle.runs.find(({ ledger }) => ledger.terminalReason === CLOSED_BY_PAYOUT)!;
  const approved = first.runs.find(({ ledger }) => ledger.payouts.length === 1)!;
  assert.equal(closed.ledger.status, 'Reprovado (Stop)');
  assert.equal(approved.ledger.status, 'Aprovado para Saque');
  assert.deepEqual(approved.ledger.payouts, closed.ledger.payouts);
  assert.equal(approved.netUsd, closed.netUsd);
  assert.equal(approved.externalCashNetUsd, approved.netUsd);
  assert.equal(closed.externalCashNetUsd, closed.netUsd);
  assert.equal(approved.netUsd, -501.20);
  assert.equal(lifecycle.summary.avgNetAtFirstPayoutUsd, first.summary.avgNetAtFirstPayoutUsd);
});

test('payout without closure continues and books one net receipt and one gross debit', () => {
  const { firm, runs } = mcRuns(357, { factor: 1, maxDays: 15 });
  const selected = runs.find(({ ledger }) =>
    ledger.dailyPnlUsd.length === 15 &&
    ledger.dailyPnlUsd.every((pnl) => pnl === 357) &&
    ledger.terminalReason === 'horizon_reached');
  assert.ok(selected, 'the account must remain open after the day-14 payout');
  const { ledger, netUsd } = selected;
  assert.equal(ledger.payouts.length, 1);
  assert.deepEqual(ledger.payouts[0], {
    day: 14,
    grossAccountDebitUsd: 4_998,
    netReceiptUsd: 4_498.20,
  });
  assert.equal(ledger.endingTradingEquityUsd, 50_357);
  assert.equal(netUsd, -856.80);
  assert.equal(selected.externalCashNetUsd, netUsd);
  assertMcIdentity(firm, ledger, netUsd, 1);

  const first = mcRuns(357, { factor: 1, maxDays: 15, journeyMode: 'first_payout' });
  const approved = first.runs.find(({ ledger: candidate }) => candidate.payouts.length === 1)!;
  const daily = dailyRun(357).summary;
  assert.equal(approved.netUsd, -499.80);
  assert.equal(approved.externalCashNetUsd, approved.netUsd);
  assert.equal(daily.finalNetOutcomeUsd, approved.netUsd);
  assert.equal(daily.endingTradingEquityUsd, 50_000);

  const lifecycle = lifecycleRun(357, { factor: 1 });
  assert.equal(lifecycle.terminalAccounts.A!.status, 'active');
  assert.equal(lifecycle.totalRealizedPayoutUsd, 4_498.20);
  assert.equal(lifecycle.totalGrossAccountDebitUsd, 4_998);
  const pathDependent = pathDependentRun(357);
  assert.equal(pathDependent.samplePaths[0]!.terminalAccountStatus.A, 'active');
  assert.equal(pathDependent.samplePaths[0]!.endingCashBalanceUsd, OPENING_CASH + 4_498.20);
});

test('floor above, at and below keeps the same gross/net accounting', () => {
  for (const [drawdownUsd, closed] of [
    [4_900.01, false],
    [4_900, true],
    [4_899.99, true],
  ] as const) {
    const lifecycle = lifecycleRun(350, { drawdownUsd, factor: 1 });
    assert.equal(lifecycle.terminalAccounts.A!.status, closed ? 'breached' : 'active');
    assert.equal(lifecycle.totalGrossAccountDebitUsd, 4_900);
    assert.equal(lifecycle.totalRealizedPayoutUsd, 4_410);
    assert.equal(lifecycle.terminalAccounts.A!.equityUsd, 50_000);

    const first = mcRuns(350, {
      drawdownUsd,
      factor: 1,
      maxDays: 15,
      journeyMode: 'first_payout',
    });
    const approved = first.runs.find(({ ledger }) => ledger.payouts.length === 1)!;
    assert.equal(approved.netUsd, -490);
    assertMcIdentity(first.firm, approved.ledger, approved.netUsd, 1);
  }

  for (const drawdownUsd of [4_900, 4_899.99]) {
    const { firm, runs } = mcRuns(350, { drawdownUsd, factor: 1, maxDays: 15 });
    const closed = runs.find(({ ledger }) => ledger.terminalReason === CLOSED_BY_PAYOUT);
    assert.ok(closed, `closure must be reproduced at DD ${drawdownUsd}`);
    assert.equal(closed.netUsd, -490);
    assertMcIdentity(firm, closed.ledger, closed.netUsd, 1);
  }
});

test('coverage on/off changes eligibility, never the gross/net ledger identity', () => {
  const covered = mcRuns(358, { factor: 0.1, coverage: true });
  const coveredPath = covered.runs.find(({ ledger }) => ledger.terminalReason === CLOSED_BY_PAYOUT)!;
  assert.equal(coveredPath.netUsd, 4_009.60);
  assertMcIdentity(covered.firm, coveredPath.ledger, coveredPath.netUsd, 0.1);

  const uncovered = mcRuns(358, { factor: 1, coverage: false });
  const uncoveredPath = uncovered.runs.find(({ ledger }) => ledger.terminalReason === CLOSED_BY_PAYOUT)!;
  assert.equal(uncoveredPath.netUsd, -501.20);
  assert.deepEqual(uncoveredPath.ledger.payouts, coveredPath.ledger.payouts);
  assert.equal(uncoveredPath.ledger.endingTradingEquityUsd, coveredPath.ledger.endingTradingEquityUsd);
  assertMcIdentity(uncovered.firm, uncoveredPath.ledger, uncoveredPath.netUsd, 1);

  // A negative, uncovered hedge outcome blocks this payout when coverage is on.
  const blocked = mcRuns(358, { factor: 1, coverage: true, maxDays: 15 });
  const blockedPath = blocked.runs.find(({ ledger }) =>
    ledger.dailyPnlUsd.length === 15 &&
    ledger.dailyPnlUsd.every((pnl) => pnl === 358) &&
    ledger.payouts.length === 0)!;
  assert.equal(blockedPath.ledger.terminalReason, 'horizon_reached');
  assert.equal(blockedPath.netUsd, -5_370);
  assert.equal(blockedPath.ledger.payouts.length, 0);
  const daily = dailyRun(358, 1, true).summary;
  assert.equal(daily.payoutsCount, 0);
  assert.equal(daily.finalNetOutcomeUsd, -5_012);
  const lifecycle = lifecycleRun(358, { factor: 1, coverage: true, requestReceipt: false });
  assert.equal(lifecycle.totalRealizedPayoutUsd, 0);
  assert.equal(lifecycle.totalGrossAccountDebitUsd, 0);
});

test('positive and negative daily hedge mirrors remain separate from payout cash', () => {
  const firm = firmWithDrawdown();
  const entries: DailyTradeEntry[] = [
    { id: 'loss', mesaPnlUsd: -100, intradayPeakOffsetUsd: 0 },
    { id: 'win', mesaPnlUsd: 358, intradayPeakOffsetUsd: 0 },
  ];
  const result = runDailySimulation(
    entries, firm, arbitrage(firm, 5_012), 1, true, undefined, false, false,
  );
  assert.equal(result.steps[0]!.brokerDailyPnlUsd, 100);
  assert.equal(result.steps[1]!.brokerDailyPnlUsd, -358);
  assert.equal(result.brokerCumulativePnlUsd, -258);
  assert.equal(result.finalNetOutcomeUsd, -258);
  assert.equal(result.endingTradingEquityUsd, 50_258);
  assert.equal(result.payoutsReceivedTotalUsd, 0);
  assert.equal(result.payoutsGrossDebitedTotalUsd, 0);
});

test('a genuine trading stop keeps one drawdown charge in Daily, MC and lifecycle', () => {
  const firm = firmWithDrawdown();
  const daily = runDailySimulation(
    [{ id: 'stop', mesaPnlUsd: -5_000, intradayPeakOffsetUsd: 0 }],
    firm,
    arbitrage(firm, 5_012),
    1,
    true,
    undefined,
    false,
    false,
  );
  assert.equal(daily.status, 'Reprovado (Stop)');
  assert.equal(daily.steps[0]!.netMesaPnlUsd, -1_500);
  assert.equal(daily.brokerCumulativePnlUsd, 1_500);
  assert.equal(daily.externalCashNetUsd, 1_500);
  assert.equal(daily.finalNetOutcomeUsd, -3_500);
  assert.equal(daily.endingTradingEquityUsd, 48_500);

  const mc = runMonteCarloSimulation(firm, arbitrage(firm, 5_012), 1, {
    numRuns: 100,
    seed: 7,
    runSeedStrategy: 'per_run',
    protectDoubleLoss: false,
    funded101Enabled: false,
    collectRunLedgers: true,
    collectRunNets: true,
    maxDays: 15,
    sizingMode: 'dd_max_meta_dias',
    minDaysDivisor: 14,
    winRatePct: 5,
    fundedWinRatePct: 50,
  });
  const selected = mc.runLedgers!.find((ledger) =>
    ledger.dailyPnlUsd.length === 1 &&
    ledger.payouts.length === 0 &&
    ledger.terminalReason?.endsWith('breached'));
  assert.ok(selected, 'a one-day trading stop must be present');
  const index = mc.runLedgers!.indexOf(selected);
  assert.deepEqual(selected.dailyPnlUsd, [-1_500]);
  assert.equal(selected.endingTradingEquityUsd, 48_500);
  assert.equal(mc.runNets![index], -3_500);
  assert.equal(mc.runExternalCashNets![index], 1_500);

  const lifecycle = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm, initialPhase: 'funded' }],
    scenarios: [{
      scenarioId: 'stop',
      accounts: {
        A: {
          outcome: {
            grossPnlUsd: -5_000,
            outcomeType: 'loss',
            accountStatus: 'active',
            payoutStatus: 'not_eligible',
          },
          path: { dailyPnlUsd: -5_000, sessionId: 's1' },
        },
      },
    }],
  });
  assert.equal(lifecycle.terminalAccounts.A!.status, 'breached');
  assert.equal(lifecycle.terminalAccounts.A!.equityUsd, 48_500);
  assert.equal(lifecycle.totalRealizedPayoutUsd, 0);
  assert.equal(lifecycle.totalGrossAccountDebitUsd, 0);
  assert.equal(lifecycle.transitions.at(-1)!.reason, daily.failureReason);
});

test('Phase 9 never turns payout opportunity into cash without an explicit realized inflow', () => {
  const firm = firmWithDrawdown();
  const account = {
    accountId: 'A',
    firmId: firm.firmId,
    firm,
    accountState: {
      phase: 'funded' as const,
      cumulativeProfitUsd: 13 * 358,
      priorTradingDays: 13,
      priorDailyPnlUsd: Array<number>(13).fill(358),
      payoutTargetUsd: 14 * 358,
    },
    hedgeRatio: 1,
    maxLossUsd: 5_000,
    upfrontCashCommitmentUsd: 0,
  };
  const scenario = {
    scenarioId: 'day14',
    probability: 1,
    marketEvent: 'deterministic',
    outcomes: {
      A: {
        grossPnlUsd: 358,
        outcomeType: 'win' as const,
        accountStatus: 'active' as const,
        payoutStatus: 'eligible' as const,
      },
    },
  };
  const base = {
    accounts: [account],
    iterations: 1,
    horizonPeriods: 1,
    seed: 1,
    availableCashUsd: OPENING_CASH,
    samplePathCount: 1,
  };
  const withoutReceipt = runUnifiedPortfolioSimulation({
    ...base,
    scenarios: [{ ...scenario, cashFlows: { A: { realizedCashInflowUsd: 0 } } }],
  });
  const withReceipt = runUnifiedPortfolioSimulation({
    ...base,
    scenarios: [{ ...scenario, cashFlows: { A: { realizedCashInflowUsd: 4_510.80 } } }],
  });
  assert.ok(withReceipt.expectedMaximumContractualPayoutOpportunityUsd > 0);
  assert.equal(
    withoutReceipt.expectedMaximumContractualPayoutOpportunityUsd,
    withReceipt.expectedMaximumContractualPayoutOpportunityUsd,
  );
  assert.equal(withoutReceipt.samplePaths[0]!.endingCashBalanceUsd, OPENING_CASH);
  assert.equal(withReceipt.samplePaths[0]!.endingCashBalanceUsd, OPENING_CASH + 4_510.80);
  assert.equal(
    withReceipt.samplePaths[0]!.terminalAccountPnlUsd.A,
    withoutReceipt.samplePaths[0]!.terminalAccountPnlUsd.A,
  );
});

test('invalid or repeated receipts cannot be booked twice', () => {
  const config = lifecycleConfig(358, { factor: 1 });
  const first = config.scenarios[0]!;
  const duplicate = runContractualLifecycleSimulation({
    ...config,
    scenarios: [first, { ...first, scenarioId: 'day14-duplicate' }],
  });
  assert.equal(duplicate.totalRealizedPayoutUsd, 4_510.80);
  assert.equal(duplicate.totalGrossAccountDebitUsd, 5_012);
  assert.equal(duplicate.scenarioSnapshots[1]!.realizedPayoutUsd, 0);

  const invalid = structuredClone(config);
  invalid.scenarios[0]!.accounts.A!.path.realizedPayoutUsd = 999_999;
  assert.throws(() => runContractualLifecycleSimulation(invalid), /exceeds the contractual payout opportunity/);

  const repeated = pathDependentRun(358, { periods: 2 });
  assert.equal(repeated.samplePaths[0]!.realizedPayoutUsd, 4_510.80);
  assert.equal(repeated.samplePaths[0]!.endingCashBalanceUsd, OPENING_CASH + 4_510.80);
});
