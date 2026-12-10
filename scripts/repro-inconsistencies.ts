// Cross-engine consistency repro — run with: npx tsx scripts/repro-inconsistencies.ts
import {
  computePhaseDrawdownFloor,
  runDailySimulation,
  generateRandomTrajectory,
} from '../src/utils/quantEngine.ts';
import { makeDrawdownRule, makeDailyLossRule, makeConsistencyRule, makeVerified, buildFirmPreset } from '../src/utils/contractual.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';

console.log('=== 1. Trailing drawdown floor: quantEngine vs Phase 10 (contractualLifecycleEngine) ===');
// quantEngine semantics
const eod = makeDrawdownRule(2000, 'trailing_eod', 'balance', null);
const eodLocked100 = makeDrawdownRule(2000, 'trailing_eod_locked', 'balance', 100);
console.log('quantEngine computePhaseDrawdownFloor (account 50000, dd 2000):');
console.log('  non-locked, hwm=54000 ->', computePhaseDrawdownFloor(50000, 2000, eod, 54000), '(Phase 10 would give 52000 = pure trailing)');
console.log('  locked+100, hwm=51000 ->', computePhaseDrawdownFloor(50000, 2000, eodLocked100, 51000), '(Phase 10 would give 50000 = floor locked at initial)');
console.log('  locked+100, hwm=54000 ->', computePhaseDrawdownFloor(50000, 2000, eodLocked100, 54000), '(Phase 10 would give 52000)');

// Phase 10 semantics (replicated from contractualLifecycleEngine.drawdownFloor)
function phase10Floor(initial: number, dd: number, methodology: string, lockOffset: number | null, peak: number): number {
  if (methodology === 'static') return initial - dd;
  let floor = peak - dd;
  if (methodology.endsWith('_locked')) {
    const lockAt = initial + (lockOffset as number);
    if (peak >= lockAt) floor = Math.max(floor, initial);
  }
  return floor;
}
console.log('Phase 10 drawdownFloor (same inputs):');
console.log('  non-locked, hwm=54000 ->', phase10Floor(50000, 2000, 'trailing_eod', null, 54000));
console.log('  locked+100, hwm=51000 ->', phase10Floor(50000, 2000, 'trailing_eod_locked', 100, 51000));
console.log('  locked+100, hwm=54000 ->', phase10Floor(50000, 2000, 'trailing_eod_locked', 100, 54000));

console.log('\n=== 2. generateRandomTrajectory drops requireHedgeCoverageForPayout on its final check ===');
// Build a firm where hedge coverage blocks payouts: hedge loss during eval is big vs payout.
const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'funding-pips-std-100k')!;
const arb = {
  hedgeFactorMode: 'include_dd' as const,
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: firm.evaluationFeeUsd,
  activationFeeUsd: firm.activationFeeUsd,
  additionalProfitUsd: 0,
  totalTargetUsd: firm.phase1TargetUsd + firm.phase2TargetUsd,
  payoutGrossProfitUsd: 1000,
  profitSplitPct: firm.profitSplitPct,
  refundOnFirstPayout: firm.refundOnFirstPayout,
};

for (const coverage of [true]) {
  const entries = generateRandomTrajectory(firm, arb, (arb.drawdownUsd + arb.evaluationFeeUsd) / arb.drawdownUsd, {
    seed: 42,
    requireHedgeCoverageForPayout: coverage,
    hedgeDuringFunded: true,
    protectDoubleLoss: true,
    funded101Enabled: true,
  });
  const simCoverage = runDailySimulation(entries, firm, arb, 1.2, true, { enabled: true, activeDaysTarget: 5, shortTargetUsd: 150 }, true, true);
  const simNoCoverage = runDailySimulation(entries, firm, arb, 1.2, true, { enabled: true, activeDaysTarget: 5, shortTargetUsd: 150 }, true, false);
  console.log(`generated ${entries.length} entries with requireHedgeCoverageForPayout=true (maxDays=90)`);
  console.log(`  replay with coverage=true  -> status="${simCoverage.status}" (incomplete? ${simCoverage.status === 'Em Andamento'})`);
  console.log(`  replay with coverage=false -> status="${simNoCoverage.status}"`);
  if (entries.length < 90 && simCoverage.status === 'Em Andamento' && simNoCoverage.status !== 'Em Andamento') {
    console.log('  REPRODUCED: generator stopped early because its final runDailySimulation call omitted the 8th arg (requireHedgeCoverageForPayout).');
  } else {
    console.log('  (not reproduced with this seed/firm — loop likely ended by maxDays or breach)');
  }
}

console.log('\n=== 3. Hedge mirror cap: runDailySimulation vs runMonteCarloSimulation ===');
// Firm: 100k account, dd 10000, daily loss 5000, static. One day losing 10000 (gap through daily limit).
const gapFirm = buildFirmPreset({
  id: 'gap-test', firmId: 'gap', planId: 'gap', name: 'Gap Test', model: 'T', category: 'CFD / Forex',
  evaluationType: '1-Step', accountSize: 100000,
  pricing: { currency: 'USD', evaluationFee: makeVerified(0), activationFee: makeVerified(0), resetFee: makeVerified(0), monthlySubscription: makeVerified(0) },
  evaluationRules: {
    phase1TargetUsd: makeVerified(5000), phase2TargetUsd: makeVerified(0),
    dailyLossLimit: makeDailyLossRule(5000, 'balance_based'),
    maxDrawdown: makeDrawdownRule(10000, 'static', 'balance', null),
    minTradingDays: makeVerified(0), maxTradingDays: makeVerified(null),
    consistency: makeConsistencyRule(null, 'none'),
    permittedStrategies: [], newsTradingRestricted: false, weekendHoldingRestricted: false,
  },
  fundedRules: {
    dailyLossLimit: makeDailyLossRule(5000, 'balance_based'),
    maxDrawdown: makeDrawdownRule(10000, 'static', 'balance', null),
    consistency: makeConsistencyRule(null, 'none'),
    profitBufferUsd: makeVerified(0), minProfitableDays: makeVerified(1), minDailyProfitUsd: makeVerified(0),
    minWithdrawalUsd: makeVerified(100), maxPayoutUsd: makeVerified(null), maxWithdrawalPct: makeVerified(null),
    payoutFrequency: 'x', payoutCycleDays: makeVerified(1), profitSplitPct: makeVerified(80),
    refundOnFirstPayout: makeVerified(false),
  },
  viability: 'Ideal', rulesSummary: '',
});
const gapArb = { ...arb, drawdownUsd: 10000, evaluationFeeUsd: 0, totalTargetUsd: 5000, profitSplitPct: 80, refundOnFirstPayout: false };
const sim = runDailySimulation(
  [{ id: 'd1', mesaPnlUsd: -10000, intradayPeakOffsetUsd: 0 }],
  gapFirm, gapArb, 1.5, false, undefined, true, false
);
const step = sim.steps[0];
console.log('runDailySimulation day-1 with -10000 loss (daily limit 5000, dd 10000, include_dd):');
console.log(`  appliedHedgeFactor=${step.appliedHedgeFactor}  brokerDailyPnl=${step.brokerDailyPnlUsd}  combinedNet=${step.combinedNetCashflowUsd}`);
// MC formula (runMonteCarloSimulation): slRiskDenominator = min(remaining=10000, dailyLoss=5000) = 5000
// appliedF = (10000 + 0 + 0 - 0 - 0 - 0)/5000 = 2 ; brokerDaily = -mesaPnl * F = 10000*2 = 20000 (NOT capped at 5000)
const mcF = 10000 / 5000;
const mcBroker = -(-10000) * mcF;
const mcCombined = mcBroker - 0 - 10000;
console.log(`  MonteCarlo formula for same day: appliedHedgeFactor=${mcF}  brokerDailyPnl=${mcBroker}  combinedNet=${mcCombined}`);
console.log('  -> identical scenario produces different consolidated outcomes in the two engines.');

console.log('\n=== 4. hedgeDuringFunded defaults differ between generators ===');
console.log('generateRandomTrajectory: options.hedgeDuringFunded ?? false');
console.log('runMonteCarloSimulation:  options.hedgeDuringFunded ?? true');
console.log('runDailySimulation:       hedgeDuringFunded = false (param default)');
