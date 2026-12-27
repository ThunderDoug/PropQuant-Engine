import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type {
  ArbitrageInputs,
  DailyTradeEntry,
  PropFirmPreset,
  SoftBreachEvent,
} from '../src/types/quant.ts';
import {
  buildFirmPreset,
  makeConsistencyRule,
  makeDailyLossRule,
  makeDrawdownRule,
  makeMissing,
  makeVerified,
  validateFirmContract,
} from '../src/utils/contractual.ts';
import {
  calculateArbitrage,
  calculateArbitragePayoffCurve,
  calculateCapitalBonus,
  calculateFundedMethod101,
  calculateStepPreview,
  calculateTradeSizing,
  calculateTradeSizingSensitivityMatrix,
  computeIntradayWorstEquity,
  computePhaseDrawdownFloor,
  ContractIncompleteError,
  createSeededPrng,
  evaluateConsistency,
  evaluateDailyBreach,
  evaluateFloorBreach,
  evaluatePayoutEligibility,
  exportSimulationsToCsv,
  generateApprovalTrajectory,
  generateRandomTrajectory,
  generateStopOutTrajectory,
  roundCurrency,
  runDailySimulation,
  aggregateMonteCarloRuns,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

function makeTestFirm(overrides?: Partial<PropFirmPreset>): PropFirmPreset {
  const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex') ?? DEFAULT_PROP_FIRMS_2026[0];
  return { ...base, ...overrides };
}

describe('Quant Engine — Financial Precision & Input Validation', () => {
  it('rounds currency without IEEE-754 negative zero or cent drift', () => {
    assert.equal(roundCurrency(0.1 + 0.2), 0.3);
    assert.equal(roundCurrency(1.005), 1.01);
    assert.equal(Object.is(roundCurrency(-0.0001), -0), false);
    assert.equal(roundCurrency(Number.NaN), 0);
  });

  it('rejects invalid arbitrage inputs (zero DD, negative fees, non-finite values, invalid split)', () => {
    const base: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 100,
      activationFeeUsd: 0,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 4000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };

    assert.equal(calculateArbitrage({ ...base, drawdownUsd: 0 }).isValid, false);
    assert.equal(calculateArbitrage({ ...base, drawdownUsd: Number.NaN }).isValid, false);
    assert.equal(calculateArbitrage({ ...base, evaluationFeeUsd: -10 }).isValid, false);
    assert.equal(calculateArbitrage({ ...base, activationFeeUsd: -50 }).isValid, false);
    assert.equal(calculateArbitrage({ ...base, profitSplitPct: 0 }).isValid, false);
    assert.equal(calculateArbitrage({ ...base, profitSplitPct: 101 }).isValid, false);
  });
});

describe('Quant Engine — Module 1 Arbitrage (Scenario A & Corrected Scenario B)', () => {
  it('guarantees Scenario A net === +L_adic in both include_dd and fee_only modes', () => {
    const base: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 100,
      activationFeeUsd: 149,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 4000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };

    const resFull = calculateArbitrage(base);
    assert.equal(resFull.isValid, true);
    assert.equal(resFull.hedgeFactor, (2000 + 100 + 150) / 2000);
    assert.equal(resFull.scenarioA.netResult, 150);

    const resFeeOnly = calculateArbitrage({ ...base, hedgeFactorMode: 'fee_only' });
    assert.equal(resFeeOnly.isValid, true);
    assert.equal(resFeeOnly.hedgeFactor, (100 + 150) / 2000);
    assert.equal(resFeeOnly.scenarioA.propFirmLoss, 0);
    assert.equal(resFeeOnly.scenarioA.netResult, 150);
  });

  it('properly deducts T_eval and T_act in Scenario B and applies refund only when enabled', () => {
    const inputs: ArbitrageInputs = {
      hedgeFactorMode: 'fee_only',
      drawdownUsd: 2000,
      evaluationFeeUsd: 100,
      activationFeeUsd: 150,
      additionalProfitUsd: 100,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 80,
      refundOnFirstPayout: false,
    };

    // F = (100 + 100) / 2000 = 0.1
    // Hedge loss = 3000 * 0.1 = 300
    // Gross payout = 2000 * 0.8 = 1600
    // First payout net = 1600 + 0 - 100 - 150 - 300 = 1050
    const noRefund = calculateArbitrage(inputs);
    assert.equal(noRefund.scenarioB.accumulatedHedgeLoss, 300);
    assert.equal(noRefund.scenarioB.evaluationFeePaid, 100);
    assert.equal(noRefund.scenarioB.activationFeePaid, 150);
    assert.equal(noRefund.scenarioB.firstPayoutNet, 1050);
    // Break-even: (300 + 100 + 150) / 0.8 = 687.50
    assert.equal(noRefund.scenarioB.breakEvenProfitNeeded, 687.5);

    // With refund of T_eval (+100): net = 1150, break-even = (300 + 100 + 150 - 100) / 0.8 = 562.50
    const withRefund = calculateArbitrage({ ...inputs, refundOnFirstPayout: true });
    assert.equal(withRefund.scenarioB.feeRefund, 100);
    assert.equal(withRefund.scenarioB.firstPayoutNet, 1150);
    assert.equal(withRefund.scenarioB.breakEvenProfitNeeded, 562.5);
  });

  it('computes centralized payoff sensitivity curve endpoints matching Scenario A', () => {
    const inputs: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 98,
      activationFeeUsd: 0,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 4000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const out = calculateArbitrage(inputs);
    const curve = calculateArbitragePayoffCurve(inputs, out, 16);
    assert.equal(curve.length, 17);
    assert.equal(curve[0].mesaExcursion, -2000);
    assert.equal(curve[0].combinedFloating, 150);
    assert.equal(curve[curve.length - 1].mesaExcursion, 3000);
  });
});

describe('Quant Engine — Module 2 & 3 (Trade Sizing & Capital Bonus)', () => {
  it('computes trade sizing and sensitivity matrix centrally', () => {
    const sizingInputs = {
      instrumentId: 'US100' as const,
      customPointValueUsd: 1,
      desiredRiskUsd: 500,
      stopLossPoints: 25,
    };
    const out = calculateTradeSizing(sizingInputs, 1.125);
    assert.equal(out.isValid, true);
    assert.equal(out.propFirmLot, 20);
    assert.equal(out.brokerHedgeLot, 22.5);

    const matrix = calculateTradeSizingSensitivityMatrix(sizingInputs, out, 1.125);
    assert.equal(matrix.length, 6);
    const currentRow = matrix.find((r) => r.isCurrent);
    assert.ok(currentRow);
    assert.equal(currentRow.propFirmLot, 20);
    assert.equal(currentRow.brokerHedgeLot, 22.5);
  });

  it('flags realCoverageInsufficient when bonus reduces real deposit below full DD*F risk', () => {
    const out = calculateCapitalBonus(
      {
        basis: 'dd_buffer_15',
        phase1TargetUsd: 3000,
        bonusType: 'bonus_100',
        customBonusPct: 50,
      },
      2000,
      1.125
    );
    assert.equal(out.isValid, true);
    assert.equal(out.requiredEquityUsd, 2587.5);
    assert.equal(out.realDepositUsd, 1293.75);
    assert.equal(out.realCoverageInsufficient, true);
    assert.equal(out.comparison.bonus100Savings, 1293.75);
  });
});

describe('Quant Engine — Consistency & Drawdown Methodologies', () => {
  it('dispatches all consistency methodologies accurately and fails closed on unknown', () => {
    const positiveDays = [1200, 600, 600]; // sum=2400, max=1200

    const noneRes = evaluateConsistency(positiveDays, 2000, 3000, makeConsistencyRule(null, 'none'));
    assert.equal(noneRes.passed, true);

    // 1200 / 2400 = 50% (gross positive) vs 1200 / 2000 = 60% (net profit)
    const grossRule = makeConsistencyRule(50, 'best_day_over_gross_positive');
    const netRule = makeConsistencyRule(50, 'best_day_over_net_profit');
    const targetRule = makeConsistencyRule(50, 'best_day_over_target');

    assert.equal(evaluateConsistency(positiveDays, 2000, 3000, grossRule).passed, true);
    assert.equal(evaluateConsistency(positiveDays, 2000, 3000, netRule).passed, false);
    assert.equal(evaluateConsistency(positiveDays, 2000, 3000, netRule).violated, true);
    // 1200 / 3000 = 40% <= 50%
    assert.equal(evaluateConsistency(positiveDays, 2000, 3000, targetRule).passed, true);

    const unknownRule = makeConsistencyRule(null, 'unknown', 'missing');
    assert.equal(evaluateConsistency(positiveDays, 2000, 3000, unknownRule).passed, false);
  });

  it('respects static, trailing, and locked (+$100) drawdown floors', () => {
    const staticRule = makeDrawdownRule(2000, 'static', 'balance', null);
    assert.equal(computePhaseDrawdownFloor(50000, 2000, staticRule, 55000), 48000);

    const eodRule = makeDrawdownRule(2000, 'trailing_eod', 'balance', null);
    assert.equal(computePhaseDrawdownFloor(50000, 2000, eodRule, 51000), 49000);
    // Unlocked trailing is PURE (hwm − dd), matching the Phase 10 lifecycle
    // engine: it may legitimately rise above the initial balance.
    assert.equal(computePhaseDrawdownFloor(50000, 2000, eodRule, 54000), 52000);

    const eodLocked100 = makeDrawdownRule(2000, 'trailing_eod_locked', 'balance', 100);
    assert.equal(computePhaseDrawdownFloor(50000, 2000, eodLocked100, 54000), 50100);
  });
});

describe('Quant Engine — Payout Eligibility, State Machine & Anti-Double-Loss', () => {
  it('blocks payout eligibility when buffer, min profitable days, or missing rules are unmet', () => {
    // Apex 50K has $2,600 safety net buffer & 8 qualifying days
    const apex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'apex-50k');
    assert.ok(apex);

    // 8 profitable days of $200 = $1,600 profit (< $2,600 buffer) -> MUST NOT be eligible!
    const lowProfitSteps = Array.from({ length: 8 }, () => ({ netMesaPnlUsd: 200 }));
    const blocked = evaluatePayoutEligibility(51600, lowProfitSteps, apex);
    assert.equal(blocked.isEligible, false);
    assert.ok(blocked.blockedReasons.some((r) => r.includes('buffer')));

    // 8 profitable days of $450 = $3,600 profit (> $2,600 buffer, $1,000 withdrawable >= $500 min, 12.5% consistency <= 30%) -> ELIGIBLE
    const goodSteps = Array.from({ length: 8 }, () => ({ netMesaPnlUsd: 450 }));
    const eligible = evaluatePayoutEligibility(53600, goodSteps, apex);
    assert.equal(eligible.isEligible, true);
    assert.equal(eligible.grossEligibleWithdrawalUsd, 1000);
    assert.equal(eligible.netTraderPayoutUsd, 900); // 90% modeled profit split on $1,000 gross eligible

    // Missing payout contract field fails closed
    const incompleteFirm = buildFirmPreset({
      ...makeTestFirm(),
      id: 'missing-buffer-test',
      fundedRules: {
        ...makeTestFirm().fundedRules,
        profitBufferUsd: makeMissing('Buffer ausente'),
      },
    });
    const failedClosed = evaluatePayoutEligibility(55000, goodSteps, incompleteFirm);
    assert.equal(failedClosed.isEligible, false);
    assert.ok(failedClosed.blockedReasons.some((r) => r.includes('ausente')));
  });

  it('charges activation fee ONLY on Funded transition and not on Eval stop-out', () => {
    const topstep = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'topstep-50k');
    assert.ok(topstep);
    assert.equal(topstep.activationFeeUsd, 149);

    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 49,
      activationFeeUsd: 149,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const arbOut = calculateArbitrage(arb);

    // Scenario A: Stop in Phase 1 -> Activation fee NOT paid!
    const stopSim = runDailySimulation(
      [{ id: 'd1', mesaPnlUsd: -2000, intradayPeakOffsetUsd: 0 }],
      topstep,
      arb,
      arbOut.hedgeFactor,
      true,
      undefined,
      true
    );
    assert.equal(stopSim.status, 'Reprovado (Stop)');
    assert.equal(stopSim.lifecycleState, 'account_breached');
    assert.equal(stopSim.feesPaidTotalUsd, 49);
    assert.equal(stopSim.finalNetOutcomeUsd, 150);

    // Advance Eval -> Activation fee ($149) added upon entering Funded!
    const passEvalEntries: DailyTradeEntry[] = [
      { id: 'e1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'e2', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
    ];
    const fundedSim = runDailySimulation(
      passEvalEntries,
      topstep,
      arb,
      arbOut.hedgeFactor,
      true,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 200, stopMaxUsd: 1500 },
      true
    );
    assert.equal(fundedSim.currentPhase, 'Funded');
    assert.equal(fundedSim.lifecycleState, 'funded_trading');
    assert.equal(fundedSim.feesPaidTotalUsd, 49 + 149);
    assert.ok(fundedSim.transitions.some((t) => t.to === 'funded_activation'));
  });

  it('REGRESSION: prevents double loss on Funded 10:1 stop after winning Eval + Funded days', () => {
    const firm = makeTestFirm();
    const arb: ArbitrageInputs = {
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
    const arbOut = calculateArbitrage(arb);

    // D1-D2 pass Eval (+1500, +1500), D3-D6 win Funded 10:1 (+150/day), D7 hits Funded 1:10 stop (-1500 or -2000 breach)
    const entries: DailyTradeEntry[] = [
      { id: 'd1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'd2', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'd3', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd4', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd5', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd6', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd7', mesaPnlUsd: -2600, intradayPeakOffsetUsd: 0 }, // full breach on Funded
    ];

    const sim = runDailySimulation(
      entries,
      firm,
      arb,
      arbOut.hedgeFactor,
      true,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 150, stopMaxUsd: 1500 },
      true
    );

    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.equal(sim.currentPhase, 'Funded');
    // R7 · invariant atualizado com justificação (alinhado ao R1 §5 — clamp honesto,
    // o MESMO do MonteCarlo): o stop do dia cobre as PENDÊNCIAS do dia (DD + taxas +
    // L_adic − ganhos já realizados − saques − reembolsos), mas perdas prévias do
    // hedge permanecem como prejuízo realizado (sem re-alavancagem — o artefato que
    // o R1 condenou no MC). Identidade exata pós-fix:
    //   finalNet = L_adic + min(hedgeAcumuladoAntesDoStop, 0)
    const brokerCumBeforeStop = sim.steps[5].brokerCumulativePnlUsd;
    assert.ok(
      Math.abs(sim.finalNetOutcomeUsd - (arb.additionalProfitUsd + Math.min(brokerCumBeforeStop, 0))) < 0.01,
      `Expected finalNetOutcomeUsd (${sim.finalNetOutcomeUsd}) = L_adic + min(brokerCumBefore, 0) = ${arb.additionalProfitUsd + Math.min(brokerCumBeforeStop, 0)}`
    );
    // Double loss do MESMO DIA continua prevenido: o hedge do stop cobre as pendências exatas.
    const pendenciasNoStop = 2000 + 98 + arb.additionalProfitUsd - Math.max(0, brokerCumBeforeStop);
    assert.ok(
      sim.steps[6].brokerDailyPnlUsd >= pendenciasNoStop - 0.01,
      `Expected stop-day hedge gain (${sim.steps[6].brokerDailyPnlUsd}) >= pendências (${pendenciasNoStop})`
    );
  });

  it('switches drawdown methodology between Eval (EOD) and Funded (Intraday) for MFFU Rapid', () => {
    const mffuRapid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'mffu-rapid-intraday-50k');
    assert.ok(mffuRapid);
    assert.equal(mffuRapid.evaluationRules.maxDrawdown.methodology, 'trailing_eod');
    assert.equal(mffuRapid.fundedRules.maxDrawdown.methodology, 'trailing_intraday_locked');

    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'fee_only',
      drawdownUsd: 2000,
      evaluationFeeUsd: 149,
      activationFeeUsd: 0,
      additionalProfitUsd: 100,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 3000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const arbOut = calculateArbitrage(arb);

    // Eval day 1: +1500, day 2: +1500 (50% consistency passes) -> Funded
    // Funded day 3: intraday peak +$1,800 raises floor to $49,800; closing -$300 (equity $49,700 <= $49,800) MUST breach!
    const sim = runDailySimulation(
      [
        { id: 'e1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 1800 }, // EOD ignores intraday peak in Eval!
        { id: 'e2', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
        { id: 'f1', mesaPnlUsd: -300, intradayPeakOffsetUsd: 1800 }, // Intraday trailing breaches in Funded!
      ],
      mffuRapid,
      arb,
      arbOut.hedgeFactor,
      true,
      undefined,
      true
    );

    assert.equal(sim.steps[0].violationReason, undefined);
    assert.equal(sim.steps[1].phaseAdvancedTo, 'Funded');
    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.equal(sim.steps[2].phase, 'Funded');
    assert.ok(sim.steps[2].violationReason?.includes('Trailing Intradiário'));
  });

  it('calculates Funded 10:1 sizing accounting for both T_eval and T_act', () => {
    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 49,
      activationFeeUsd: 149,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const out = calculateFundedMethod101(
      {
        shortTargetUsd: 150,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      },
      'US100',
      1,
      arb,
      1.1,
      true
    );
    assert.equal(out.isValid, true);
    assert.equal(out.impliedNegativeRatio, 10);
    // Failure day net after T_eval + T_act must equal +L_adic ($150)
    assert.equal(out.failureDay.netAfterFeeUsd, 150);
  });

  it('computes centralized step preview matching Funded 10:1 vs Eval modes', () => {
    const firm = makeTestFirm();
    const arb: ArbitrageInputs = {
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
    const entries = generateApprovalTrajectory(firm, arb, {
      enabled: true,
      activeDaysTarget: 5,
      shortTargetUsd: 150,
    });
    const summary = runDailySimulation(entries, firm, arb, 1.124, true, {
      enabled: true,
      activeDaysTarget: 5,
      shortTargetUsd: 150,
    });
    assert.equal(summary.status, 'Aprovado para Saque');

    const preview = calculateStepPreview(
      summary,
      firm,
      arb,
      'dd_max_meta_dias',
      0.75,
      3,
      500,
      true,
      {
        shortTargetUsd: 150,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      }
    );
    assert.equal(preview.isFunded101Active, true);
    assert.equal(preview.tpUsd, 150);
    assert.equal(preview.slUsd, 1500);
    assert.equal(preview.effectiveRr, 0.1);
  });
});

describe('Quant Engine — Seeded Monte Carlo Determinism & CSV Security', () => {
  it('produces identical Monte Carlo distributions for the same seed', () => {
    const firm = makeTestFirm();
    const arb: ArbitrageInputs = {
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
    const out = calculateArbitrage(arb);

    // R1: pin do modo legado — a invari payout+stop+censurados == numRuns é
    // específica de first_payout (em lifecycle payout é evento e pode sobrepor).
    const runA = runMonteCarloSimulation(firm, arb, out.hedgeFactor, {
      numRuns: 200,
      seed: 424242,
      funded101Enabled: true,
      fundedShortTargetUsd: 200,
      fundedStopMaxUsd: 1500,
      journeyMode: 'first_payout',
    });
    const runB = runMonteCarloSimulation(firm, arb, out.hedgeFactor, {
      numRuns: 200,
      seed: 424242,
      funded101Enabled: true,
      fundedShortTargetUsd: 200,
      fundedStopMaxUsd: 1500,
      journeyMode: 'first_payout',
    });

    assert.equal(runA.seedUsed, 424242);
    assert.deepEqual(runA, runB);
    assert.equal(
      runA.payoutCount + runA.stopInEvalCount + runA.stopInFundedCount + runA.incompleteCount,
      200
    );
  });

  it('neutralizes CSV formula injection payloads during simulation export', () => {
    const csv = exportSimulationsToCsv([
      {
        id: 'sim-1',
        createdAt: '2026-11-21T00:00:00Z',
        firmName: '=CMD|" /C calc"!A0',
        firmModel: '+HYPERLINK("http://evil.example","click")',
        contractVersion: '2026.11',
        arbitrageInputs: {
          hedgeFactorMode: 'include_dd',
          drawdownUsd: 2000,
          evaluationFeeUsd: 98,
          activationFeeUsd: 0,
          additionalProfitUsd: 150,
          totalTargetUsd: 3000,
          payoutGrossProfitUsd: 4000,
          profitSplitPct: 90,
          refundOnFirstPayout: false,
        },
        hedgeFactor: 1.124,
        scenarioANet: 150,
        scenarioBFirstNet: 129.99,
        instrumentId: 'US100',
        propFirmLot: 20,
        brokerHedgeLot: 22.48,
        requiredEquityUsd: 2585.2,
        realDepositUsd: 1292.6,
        bonusPct: 100,
      },
    ]);

    assert.ok(csv.includes(`"'=CMD|"" /C calc""!A0"`));
    assert.ok(csv.includes(`"'+HYPERLINK(""http://evil.example"",""click"")"`));
  });
});

describe('Quant Engine — Consolidated Hedge Break-even & Payout Gating', () => {
  it('computes exact break-even requirements and detects maxPayout cap below break-even', () => {
    const firm = makeTestFirm(); // lucid-50k-flex: 90% split, 0 buffer, 50% maxWithdrawalPct, maxPayoutUsd = 2000
    const steps = [
      { netMesaPnlUsd: 300 },
      { netMesaPnlUsd: 300 },
      { netMesaPnlUsd: 300 },
      { netMesaPnlUsd: 300 },
      { netMesaPnlUsd: 300 },
    ]; // $1,500 gross -> 50% = $750 gross withdrawal -> 90% split = $675 net payout

    const evalWithHedge = evaluatePayoutEligibility(51500, steps, firm, 90, undefined, {
      brokerCumulativePnlUsd: -2500,
      feesPaidCumulativeUsd: 200,
      feeRefundUsd: 0,
      requireHedgeCoverage: false,
      hedgeDuringFunded: true,
      effectiveFundedHedgeFactor: 1.15,
    });

    assert.equal(evalWithHedge.isContractuallyEligible, true);
    assert.equal(evalWithHedge.isEligible, true); // gating OFF -> eligible on firm
    assert.equal(evalWithHedge.coversHedgeAndFees, false); // $675 - $2,700 = -$2,025
    assert.equal(evalWithHedge.requiredNetPayoutToBreakEvenUsd, 2700);
    assert.equal(evalWithHedge.requiredGrossProfitToBreakEvenUsd, 6000); // (2700 / 0.90) / 0.50
    assert.equal(evalWithHedge.additionalGrossProfitForBreakEvenUsd, 4500); // 6000 - 1500
    assert.equal(evalWithHedge.projectedConsolidatedNetUsd, -2025);
    assert.equal(evalWithHedge.isSinglePayoutCappedBelowBreakEven, true); // 3000 > maxPayoutUsd (2000)
    assert.equal(evalWithHedge.hedgeBlocksBreakEven, true); // F=1.15 >= 0.90 * 0.50
  });

  it('continues trading Funded when requireHedgeCoverageForPayout is ON until consolidated net >= 0', () => {
    const uncappedFirm = buildFirmPreset({
      ...makeTestFirm(),
      id: 'uncapped-payout-test',
      fundedRules: {
        ...makeTestFirm().fundedRules,
        maxPayoutUsd: { value: null, status: 'verified', effectiveDate: '2026-11-01' },
      },
    });
    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'fee_only',
      drawdownUsd: 2000,
      evaluationFeeUsd: 100,
      activationFeeUsd: 0,
      additionalProfitUsd: 200,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const arbOut = calculateArbitrage(arb); // F = 300 / 2000 = 0.15 -> Eval hedge loss = -$450; total cost = $550 -> needs $1,222.22 gross Funded profit (50% * 90%)

    // 2 eval days (+1500 each), then 5 Funded days of $200 (= $1,000 gross -> $450 net -> -$100 consolidated), then 2 more days of $200 (= $1,400 gross -> $630 net -> +$80 consolidated)
    const entries: DailyTradeEntry[] = [
      { id: 'e1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'e2', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'f1', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f2', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f3', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f4', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f5', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f6', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
      { id: 'f7', mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 },
    ];

    // Without hedge-coverage gating: stops on day 7 (5th Funded day, $1,000 gross -> -$100 consolidated net)
    const simEarly = runDailySimulation(
      entries,
      uncappedFirm,
      arb,
      arbOut.hedgeFactor,
      false,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 200 },
      false,
      false
    );
    assert.equal(simEarly.status, 'Aprovado para Saque');
    assert.equal(simEarly.totalDays, 7);
    assert.equal(simEarly.payoutEligibility?.isContractuallyEligible, true);
    assert.equal(simEarly.payoutEligibility?.coversHedgeAndFees, false);
    assert.equal(simEarly.finalNetOutcomeUsd, -100);

    // With hedge-coverage gating ON: continues past day 7 & 8 and closes on day 9 once consolidated net >= 0 (+$80)
    const simCovered = runDailySimulation(
      entries,
      uncappedFirm,
      arb,
      arbOut.hedgeFactor,
      false,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 200 },
      false,
      true
    );
    assert.equal(simCovered.status, 'Aprovado para Saque');
    assert.equal(simCovered.totalDays, 9);
    assert.equal(simCovered.payoutEligibility?.isContractuallyEligible, true);
    assert.equal(simCovered.payoutEligibility?.coversHedgeAndFees, true);
    assert.equal(simCovered.finalNetOutcomeUsd, 80);
  });

  it('executes intermediate multi-cycle payouts on hedged Funded, drops F after payout, and continues until positive (> $0)', () => {
    const lucid = makeTestFirm(); // lucid-50k-flex: $98 eval fee, $2k static DD, 5d >= $150, 50% withdrawable, 90% split
    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'fee_only',
      drawdownUsd: 2000,
      evaluationFeeUsd: 98,
      activationFeeUsd: 0,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const arbOut = calculateArbitrage(arb); // F = (98+150)/2000 = 0.124

    // Exact user screenshot setup: D1 +$3,000 passes Eval, followed by +$200/day in Funded with hedge + anti-double-loss ON
    const entries: DailyTradeEntry[] = [
      { id: 'd1', mesaPnlUsd: 3000, intradayPeakOffsetUsd: 0 },
      ...Array.from({ length: 20 }, (_, idx) => ({
        id: `f-${idx + 1}`,
        mesaPnlUsd: 200,
        intradayPeakOffsetUsd: 0,
      })),
    ];

    const sim = runDailySimulation(
      entries,
      lucid,
      arb,
      arbOut.hedgeFactor,
      true,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 200, stopMaxUsd: 2000 },
      true,
      true
    );

    // D6 (index 5): Payout #1 = +$450, consolidated = -$144 (continues!)
    // R7 · valor re-alinhado com justificação: com o clamp honesto (R1 §5), o F
    // diário não re-alavanca perdas prévias do hedge — consolidated menos negativo
    // que o pin pré-R1 (-398.51). Payouts e contrato inalterados.
    assert.equal(sim.steps[5].payoutNumber, 1);
    assert.equal(sim.steps[5].payoutExecutedUsd, 450);
    assert.equal(sim.steps[5].combinedNetCashflowUsd, -144);
    assert.equal(sim.steps[5].lifecycleState, 'payout_approved');

    // D7 (index 6): Dynamic F MUST drop sharply after Payout #1 reduced uncovered cost!
    assert.ok(
      sim.steps[6].appliedHedgeFactor < sim.steps[5].appliedHedgeFactor,
      `Expected D7 F (${sim.steps[6].appliedHedgeFactor}) < D6 F (${sim.steps[5].appliedHedgeFactor})`
    );

    // D11 (index 10): Payout #2 = +$675 (50% of $1,500 * 90%), still negative -> continues!
    assert.equal(sim.steps[10].payoutNumber, 2);
    assert.equal(sim.steps[10].payoutExecutedUsd, 675);

    // D11 (index 10): Payout #2 leva o consolidated a > $0 e a jornada termina.
    // R7 · pins re-alinhados com justificação: sem re-alavancagem, o hedge drena
    // menos o broker — consolidated fica positivo 2 payouts/11 dias (pré-R1: 3/16).
    // Custos, payouts e gating do contrato NÃO mudaram; só a alavancagem do hedge.
    assert.equal(sim.status, 'Aprovado para Saque');
    assert.equal(sim.totalDays, 11);
    assert.equal(sim.payoutsCount, 2);
    assert.ok(sim.finalNetOutcomeUsd > 0, `Expected finalNetOutcomeUsd (${sim.finalNetOutcomeUsd}) > 0`);

    // Anti-double-loss check: stopping out during Cycle 2 (D9, equity $50,900 -> floor $48,000) MUST still yield exact +$150.00!
    const stopInCycle2 = runDailySimulation(
      [...entries.slice(0, 8), { id: 'stop-d9', mesaPnlUsd: -2900, intradayPeakOffsetUsd: 0 }],
      lucid,
      arb,
      arbOut.hedgeFactor,
      true,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 200, stopMaxUsd: 2000 },
      true,
      true
    );
    assert.equal(stopInCycle2.status, 'Reprovado (Stop)');
    assert.equal(stopInCycle2.payoutsCount, 1);
    // R7 · pin re-alinhado com justificação: fee_only + payout #1 ($450 > custos
    // $248) → F = 0 no stop (hedge corretamente ocioso — custos já recuperados);
    // perdas prévias do hedge (−$496) permanecem visíveis (R1-honesto). Cash
    // final = 450 − 496 − 98 = −144; pré-R1 o re-leverage forçava +150.
    assert.equal(stopInCycle2.finalNetOutcomeUsd, -144);
  });
});

describe('Quant Engine — Fail-Closed Contract Guards & Cross-Engine Regressions', () => {
  const gapArb: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 10000,
    evaluationFeeUsd: 0,
    activationFeeUsd: 0,
    additionalProfitUsd: 0,
    totalTargetUsd: 5000,
    payoutGrossProfitUsd: 1000,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
  };

  function makeGapFirm(): PropFirmPreset {
    return buildFirmPreset({
      id: 'gap-test',
      firmId: 'gap',
      planId: 'gap',
      name: 'Gap Test',
      model: 'T',
      category: 'CFD / Forex',
      evaluationType: '1-Step',
      accountSize: 100000,
      pricing: {
        currency: 'USD',
        evaluationFee: makeVerified(0),
        activationFee: makeVerified(0),
        resetFee: makeVerified(0),
        monthlySubscription: makeVerified(0),
      },
      evaluationRules: {
        phase1TargetUsd: makeVerified(5000),
        phase2TargetUsd: makeVerified(0),
        dailyLossLimit: makeDailyLossRule(5000, 'balance_based'),
        maxDrawdown: makeDrawdownRule(10000, 'static', 'balance', null),
        minTradingDays: makeVerified(0),
        maxTradingDays: makeVerified(null),
        consistency: makeConsistencyRule(null, 'none'),
        permittedStrategies: [],
        newsTradingRestricted: false,
        weekendHoldingRestricted: false,
      },
      fundedRules: {
        dailyLossLimit: makeDailyLossRule(5000, 'balance_based'),
        maxDrawdown: makeDrawdownRule(10000, 'static', 'balance', null),
        consistency: makeConsistencyRule(null, 'none'),
        profitBufferUsd: makeVerified(0),
        minProfitableDays: makeVerified(1),
        minDailyProfitUsd: makeVerified(0),
        minWithdrawalUsd: makeVerified(100),
        maxPayoutUsd: makeVerified(null),
        maxWithdrawalPct: makeVerified(null),
        payoutFrequency: 'x',
        payoutCycleDays: makeVerified(1),
        profitSplitPct: makeVerified(80),
        refundOnFirstPayout: makeVerified(false),
      },
      viability: 'Ideal',
      rulesSummary: '',
    });
  }

  it('REGRESSION: Monte Carlo mirrors hedge TP at the day stop limit (no phantom hedge gains through the daily-loss gap)', () => {
    const firm = makeGapFirm();
    const summary = runMonteCarloSimulation(firm, gapArb, 1.0, {
      numRuns: 100,
      seed: 42,
      winRatePct: 5, // 95% de perdas no dia 1
      minDaysDivisor: 1,
      funded101Enabled: false,
      protectDoubleLoss: true,
      requireHedgeCoverageForPayout: false,
    });

    // Dia 1 (perda): mesa −10.000 com limite diário de 5.000 e dd estático de 10.000.
    // F dinâmico = (10.000 + 0) / min(restante 10.000, diário 5.000) = 2.0.
    // Com espelho (correto): broker = min(10.000, 5.000) · 2 = 10.000
    //   → combined = 10.000 (broker) − 10.000 (dd books) = 0.
    // Sem espelho (bug antigo): broker = 10.000 · 2 = 20.000 → combined = 10.000.
    assert.equal(summary.percentilesByDay[0].p50, 0);
  });

  it('fail-closed: runDailySimulation and runMonteCarloSimulation throw ContractIncompleteError', () => {
    const base = makeTestFirm();
    const arb: ArbitrageInputs = {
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

    // Profit Split ausente é campo CRÍTICO → ambos os motores devem lançar.
    const noSplit = makeTestFirm({
      fundedRules: { ...base.fundedRules, profitSplitPct: makeMissing('Split ausente') },
    });
    assert.throws(
      () => runDailySimulation([], noSplit, arb, 1.0),
      (err: unknown) =>
        err instanceof ContractIncompleteError &&
        err.missingCriticalFields.some((f) => f.includes('Profit Split'))
    );
    assert.throws(
      () => runMonteCarloSimulation(noSplit, arb, 1.0),
      (err: unknown) => err instanceof ContractIncompleteError
    );

    // Metodologia de Daily Loss desconhecida é crítica (nunca vira regra irrestrita).
    const unknownDaily = makeTestFirm({
      evaluationRules: {
        ...base.evaluationRules,
        dailyLossLimit: makeDailyLossRule(null, 'unknown', 'missing'),
      },
    });
    assert.throws(
      () => runDailySimulation([], unknownDaily, arb, 1.0),
      (err: unknown) =>
        err instanceof ContractIncompleteError &&
        err.missingCriticalFields.some((f) => f.includes('Daily Loss na Avaliação'))
    );

    // Campos apenas NÃO críticos (warnings) continuam permitindo simulação.
    const warnOnly = makeTestFirm({
      fundedRules: { ...base.fundedRules, profitBufferUsd: makeMissing('N/C') },
    });
    assert.doesNotThrow(() => runDailySimulation([], warnOnly, arb, 1.0));
  });

  it('payout eligibility fails closed on missing contract fields instead of assuming defaults', () => {
    const firm = makeTestFirm();
    const steps = Array.from({ length: 10 }, () => ({ netMesaPnlUsd: 300 }));
    const hedgeContext = {
      brokerCumulativePnlUsd: 0,
      feesPaidCumulativeUsd: 100,
      feeRefundUsd: 0,
      payoutsReceivedCumulativeUsd: 0,
      requireHedgeCoverage: false,
    };

    // Profit Split ausente e sem override → bloqueia (nunca assume 80%).
    const noSplit = makeTestFirm({
      fundedRules: { ...firm.fundedRules, profitSplitPct: makeMissing('Split ausente') },
    });
    const r1 = evaluatePayoutEligibility(53000, steps, noSplit, undefined, undefined, hedgeContext);
    assert.ok(r1.blockedReasons.some((r) => r.includes('Profit Split')));
    assert.equal(r1.isEligible, false);

    // Tetos/ciclo ausentes → bloqueia; verified-null (sem teto) → NÃO bloqueia.
    const noCaps = makeTestFirm({
      fundedRules: {
        ...firm.fundedRules,
        maxWithdrawalPct: { value: null, status: 'missing', effectiveDate: '2026-11-01' },
        maxPayoutUsd: { value: null, status: 'missing', effectiveDate: '2026-11-01' },
        payoutCycleDays: { value: null, status: 'missing', effectiveDate: '2026-11-01' },
      },
    });
    const r2 = evaluatePayoutEligibility(53000, steps, noCaps, 90, undefined, hedgeContext);
    assert.ok(r2.blockedReasons.some((r) => r.includes('Percentual máximo de saque ausente')));
    assert.ok(r2.blockedReasons.some((r) => r.includes('Teto de payout ausente')));
    assert.ok(r2.blockedReasons.some((r) => r.includes('Ciclo mínimo de payout ausente')));

    const uncapped = makeTestFirm({
      fundedRules: {
        ...firm.fundedRules,
        maxPayoutUsd: { value: null, status: 'verified', effectiveDate: '2026-11-01' },
      },
    });
    const r3 = evaluatePayoutEligibility(53000, steps, uncapped, 90, undefined, hedgeContext);
    assert.ok(!r3.blockedReasons.some((r) => r.includes('Teto de payout')));
  });

  it('consistency fails closed when net profit is not positive', () => {
    const rule = makeConsistencyRule(20, 'best_day_over_net_profit');
    const negative = evaluateConsistency([500, 400], -50, 5000, rule);
    assert.equal(negative.ratioPct, null);
    assert.equal(negative.passed, false);
    const zero = evaluateConsistency([500, 400], 0, 5000, rule);
    assert.equal(zero.ratioPct, null);
    assert.equal(zero.passed, false);
  });

  it('REGRESSION: random trajectory with coverage=true replays terminal or full-length (seeds 8/9/13/14/15)', () => {
    const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'funding-pips-std-100k');
    assert.ok(firm);
    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: firm.maxDrawdownUsd,
      evaluationFeeUsd: firm.evaluationFeeUsd,
      activationFeeUsd: firm.activationFeeUsd,
      additionalProfitUsd: 0,
      totalTargetUsd: firm.phase1TargetUsd + firm.phase2TargetUsd,
      payoutGrossProfitUsd: 1000,
      profitSplitPct: firm.profitSplitPct,
      refundOnFirstPayout: firm.refundOnFirstPayout,
    };
    const hedgeFactor = (arb.drawdownUsd + arb.evaluationFeeUsd) / arb.drawdownUsd;
    // Deve espelhar EXATAMENTE o funded101Config interno do gerador.
    const funded101Config = {
      enabled: true,
      activeDaysTarget: Math.max(5, firm.minTradingDays),
      shortTargetUsd: 150,
      stopMaxUsd: Math.max(50, Math.min(Math.max(50, arb.drawdownUsd), 150 * 10)),
    };

    for (const seed of [8, 9, 13, 14, 15]) {
      const entries = generateRandomTrajectory(firm, arb, hedgeFactor, {
        seed,
        requireHedgeCoverageForPayout: true,
        hedgeDuringFunded: true,
        protectDoubleLoss: true,
        funded101Enabled: true,
      });
      const replay = runDailySimulation(entries, firm, arb, hedgeFactor, true, funded101Config, true, true);
      assert.ok(
        replay.status !== 'Em Andamento' || entries.length === 90,
        `seed ${seed}: replay terminou "${replay.status}" com ${entries.length} dias — gerador e replay divergem`
      );
    }
  });
});


describe('Soft daily-loss breaches (goat / blue-guardian semantics)', () => {
  const baseArb: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 5000,
    evaluationFeeUsd: 100,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 3000,
    payoutGrossProfitUsd: 4000,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  };

  function makeSoftFirm(
    breach?: { mode: 'hard' | 'soft'; maxOccurrences?: number | null; windowDays?: number | null }
  ): PropFirmPreset {
    const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(base);
    const daily = makeDailyLossRule(
      1000,
      'balance_based',
      'verified',
      '17:00',
      'America/New_York',
      '2026-11-01',
      undefined,
      breach
    );
    const dd = makeDrawdownRule(10000, 'static', 'equity', null, 'verified');
    return {
      ...base,
      evaluationRules: { ...base.evaluationRules, dailyLossLimit: daily, maxDrawdown: dd },
      fundedRules: { ...base.fundedRules, dailyLossLimit: daily, maxDrawdown: dd },
    };
  }

  const hedge = calculateArbitrage(baseArb).hedgeFactor;
  const run = (entries: DailyTradeEntry[], firm: PropFirmPreset) =>
    runDailySimulation(entries, firm, baseArb, hedge, true, undefined, true);

  it('blue-guardian style (unlimited soft): daily loss hit never kills the account', () => {
    const firm = makeSoftFirm({ mode: 'soft' });
    const sim = run(
      [
        { id: 'd1', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
        { id: 'd2', mesaPnlUsd: 50, intradayPeakOffsetUsd: 0 },
      ],
      firm
    );
    assert.notEqual(sim.status, 'Reprovado (Stop)');
    assert.notEqual(sim.lifecycleState, 'account_breached');
    assert.equal(sim.softBreachEvents?.length, 1);
    assert.equal(sim.steps[0].softDailyBreach, true);
    assert.equal(sim.steps[1].softDailyBreach, false);
    assert.equal(sim.failureReason, undefined);
  });

  it('goat style (3x in 30 days): third soft breach terminates the account', () => {
    const firm = makeSoftFirm({ mode: 'soft', maxOccurrences: 3, windowDays: 30 });
    const sim = run(
      [
        { id: 'd1', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
        { id: 'd2', mesaPnlUsd: 50, intradayPeakOffsetUsd: 0 },
        { id: 'd3', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
        { id: 'd4', mesaPnlUsd: 50, intradayPeakOffsetUsd: 0 },
        { id: 'd5', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
      ],
      firm
    );
    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.match(sim.failureReason ?? '', /soft breach 3x em 30 dias/);
    assert.equal(sim.softBreachEvents?.length, 3);
    assert.equal(sim.steps[0].softDailyBreach, true);
    assert.equal(sim.steps[4].softDailyBreach, true);
  });

  it('goat style window: occurrences older than windowDays stop counting', () => {
    const firm = makeSoftFirm({ mode: 'soft', maxOccurrences: 3, windowDays: 5 });
    const filler = (id: string): DailyTradeEntry => ({ id, mesaPnlUsd: 0, intradayPeakOffsetUsd: 0 });
    const sim = run(
      [
        { id: 'b1', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
        ...['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map(filler),
        { id: 'b2', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
        ...['f7', 'f8', 'f9', 'f10', 'f11', 'f12'].map(filler),
        { id: 'b3', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 },
      ],
      firm
    );
    // Com janela de 5 dias, b1 (dia 1) e b2 (dia 8) expiram antes de b3 (dia 15):
    // só 1 ocorrência na janela (< 3) → a conta sobrevive.
    assert.notEqual(sim.status, 'Reprovado (Stop)');
    assert.equal(sim.softBreachEvents?.length, 3);
  });

  it('hard breach (default) still stops the account on the first daily-loss hit', () => {
    const firm = makeSoftFirm();
    const sim = run([{ id: 'd1', mesaPnlUsd: -1100, intradayPeakOffsetUsd: 0 }], firm);
    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.match(sim.failureReason ?? '', /Perda diária excedeu/);
    assert.equal(sim.softBreachEvents?.length, 0);
  });
});

describe('Subscription billing cycles & Nth-payout fee refund', () => {
  const base: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 2000,
    evaluationFeeUsd: 207,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 3000,
    payoutGrossProfitUsd: 4000,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  };

  it('extra 30-day billing cycles increase cost, hedge factor and break-even', () => {
    const one = calculateArbitrage({ ...base, monthlySubscriptionUsd: 207, evaluationCycles: 1 });
    const three = calculateArbitrage({ ...base, monthlySubscriptionUsd: 207, evaluationCycles: 3 });
    assert.equal(one.scenarioB.subscriptionFeePaid, 0);
    assert.equal(three.scenarioB.subscriptionFeePaid, 414);
    assert.ok(three.hedgeFactor > one.hedgeFactor);
    assert.ok(three.scenarioB.breakEvenProfitNeeded > one.scenarioB.breakEvenProfitNeeded);

    // Reembolso (quando aplicável) devolve só a taxa base, nunca a assinatura.
    const refunded = calculateArbitrage({
      ...base,
      monthlySubscriptionUsd: 207,
      evaluationCycles: 3,
      refundOnFirstPayout: true,
    });
    assert.equal(refunded.scenarioB.feeRefund, 207);
    assert.equal(refunded.scenarioB.firstPayoutNet, three.scenarioB.firstPayoutNet + 207);
  });

  it('refundOnPayoutNumber controls which payout refunds the fee (onefunded = 3)', () => {
    const none = calculateArbitrage({ ...base, refundOnFirstPayout: false });
    const first = calculateArbitrage({ ...base, refundOnPayoutNumber: 1 });
    const third = calculateArbitrage({ ...base, refundOnPayoutNumber: 3 });

    // N=1: comportamento historico inalterado (byte-identico).
    assert.equal(first.scenarioB.feeRefund, 207);
    assert.equal(first.scenarioB.feeRefundPayoutNumber, 1);
    assert.equal(first.scenarioB.firstPayoutNet, none.scenarioB.firstPayoutNet + 207);

    // B-03: reembolso em N=3 e direito contratual — valor aparece e o
    // break-even o considera, mas NAO infla o 1o payout (chega no 3o).
    assert.equal(third.scenarioB.feeRefund, 207);
    assert.equal(third.scenarioB.feeRefundPayoutNumber, 3);
    assert.equal(third.scenarioB.firstPayoutNet, none.scenarioB.firstPayoutNet);
    assert.ok(third.scenarioB.breakEvenProfitNeeded < none.scenarioB.breakEvenProfitNeeded);
    // Sem regra de reembolso: zero + payoutNumber nulo.
    assert.equal(none.scenarioB.feeRefund, 0);
    assert.equal(none.scenarioB.feeRefundPayoutNumber, null);

    // Retrocompatibilidade do booleano refundOnFirstPayout.
    const legacyTrue = calculateArbitrage({ ...base, refundOnFirstPayout: true });
    const legacyFalse = calculateArbitrage({ ...base, refundOnFirstPayout: false });
    assert.equal(legacyTrue.scenarioB.feeRefund, 207);
    assert.equal(legacyFalse.scenarioB.feeRefund, 0);
    assert.equal(legacyFalse.scenarioB.feeRefundPayoutNumber, null);
  });

  it('daily simulation charges subscription cycles in cumulative fees', () => {
    const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(firm);
    const sim = runDailySimulation(
      [{ id: 'd1', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 }],
      firm,
      { ...base, evaluationFeeUsd: 100, monthlySubscriptionUsd: 50, evaluationCycles: 3 },
      calculateArbitrage({ ...base, evaluationFeeUsd: 100 }).hedgeFactor,
      true,
      undefined,
      true
    );
    // 100 (1ª taxa) + 50 × 2 ciclos extras = 200
    assert.equal(sim.feesPaidTotalUsd, 200);
  });
});

// ---------------------------------------------------------------------------
// B-06 · Characterization tests (rede de segurança para as correções P0 B-01/B-02)
// ---------------------------------------------------------------------------
describe('B-06 · Characterization: stop-out trajectories, PRNG, method101 guard & MC golden', () => {
  const baseArb: ArbitrageInputs = {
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

  it('generateStopOutTrajectory (default) yields 3 steps that breach the static drawdown floor', () => {
    const firm = makeTestFirm();
    const entries = generateStopOutTrajectory(firm, baseArb);
    assert.equal(entries.length, 3);
    assert.deepEqual(entries.map((e) => e.mesaPnlUsd), [-800, 400, -1600]);
    const sim = runDailySimulation(
      entries,
      firm,
      baseArb,
      calculateArbitrage(baseArb).hedgeFactor,
      true,
      undefined,
      true
    );
    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.match(sim.failureReason ?? '', /Drawdown máximo atingido/);
  });

  it('generateStopOutTrajectory (Trailing Intradiário) yields 2 steps breaching intraday trailing', () => {
    const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'apex-50k');
    assert.ok(firm);
    assert.equal(firm.drawdownType, 'Trailing Intradiário');
    const entries = generateStopOutTrajectory(firm, baseArb);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((e) => e.mesaPnlUsd), [700, -1300]);
    assert.deepEqual(entries.map((e) => e.intradayPeakOffsetUsd), [1100, 900]);
    const sim = runDailySimulation(
      entries,
      firm,
      baseArb,
      calculateArbitrage(baseArb).hedgeFactor,
      true,
      undefined,
      true
    );
    assert.equal(sim.status, 'Reprovado (Stop)');
    assert.match(sim.failureReason ?? '', /Trailing Intradiário violado/);
  });

  it('createSeededPrng is deterministic and coerces edge seeds', () => {
    const a = createSeededPrng(42);
    const b = createSeededPrng(42);
    assert.deepEqual([a.next(), a.next(), a.next()], [b.next(), b.next(), b.next()]);
    // Seed 0 é coercido para 1 (evita estado degenerado).
    assert.equal(createSeededPrng(0).seed, createSeededPrng(1).seed);
    // Seed automática é reproduzível ao ser re-passada.
    const auto = createSeededPrng();
    const replay = createSeededPrng(auto.seed);
    assert.ok(auto.seed > 0);
    assert.equal(auto.next(), replay.next());
  });

  it('calculateFundedMethod101 fails closed on non-positive inputs', () => {
    const out = calculateFundedMethod101(
      {
        shortTargetUsd: 0,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      },
      'US100',
      1,
      baseArb,
      1.1,
      true
    );
    assert.equal(out.isValid, false);
    assert.match(out.validationError ?? '', /maiores que zero/);
    assert.equal(out.propFirmLot, 0);
    assert.equal(out.effectiveHedgeFactor, 0);
  });

  it('MC golden (seed 424242, lucid-50k-flex): frozen distribution guards B-01/B-02 refactors', () => {
    const firm = makeTestFirm();
    const out = calculateArbitrage(baseArb);
    assert.equal(out.hedgeFactor, 1.124);
    const run = runMonteCarloSimulation(firm, baseArb, out.hedgeFactor, {
      numRuns: 200,
      seed: 424242,
      funded101Enabled: true,
      fundedShortTargetUsd: 200,
      fundedStopMaxUsd: 1500,
      // R1: golden congelado do modo first_payout (semântica legada preservada).
      journeyMode: 'first_payout',
    });
    assert.equal(run.seedUsed, 424242);
    // Contagens congeladas — qualquer mudança de semântica do MC altera estes números.
    assert.deepEqual(
      {
        stopInEvalCount: run.stopInEvalCount,
        stopInFundedCount: run.stopInFundedCount,
        payoutCount: run.payoutCount,
        incompleteCount: run.incompleteCount,
      },
      { stopInEvalCount: 74, stopInFundedCount: 20, payoutCount: 106, incompleteCount: 0 }
    );
    assert.equal(run.evalPassRatePct, 63);
    assert.equal(run.payoutSuccessRatePct, 53);
    assert.equal(run.stopOutRatePct, 47);
    // R1 · rebaseline de valores (correção documentada: perdas já realizadas
    // do hedge deixam de ser re-alavancadas — ver
    // docs/audit/r1-economic-result-semantics-and-correction.md).
    // Classificações (74/20/106 e 63/53/47) idênticas ao pré-R1: os caminhos
    // dos runs não mudaram, apenas a contabilidade de caixa consolidada.
    assert.equal(run.negativeOutcomeRatePct, 63);
    assert.equal(run.expectedNetUsd, -2887.1);
    assert.equal(run.medianNetUsd, -4518.65);
    assert.equal(run.p10NetUsd, -5321);
    assert.equal(run.p90NetUsd, 150);
    // Ciclo F · B / R3.5: população explícita. Em 'first_payout' o contrato é
    // TODOS os runs (aqui não há censurados, então os números do golden não
    // mudam — só o rótulo da população).
    assert.equal(run.statPopulation, 'all_runs');
    assert.equal(run.statSampleSize, 200);
    assert.equal(run.avgDaysToFinish, 6.59);
    assert.equal(run.avgMaxBrokerOutlayUsd, 3406.62);
    assert.equal(run.minNetUsd, -13253.11);
    assert.equal(run.maxNetUsd, 150);
  });
});

// ---------------------------------------------------------------------------
// B-01 (P0/Q-01) · Monte Carlo passa a obedecer breachMode soft via o helper
// compartilhado evaluateDailyBreach (mesma semântica do runDailySimulation).
// ---------------------------------------------------------------------------
describe('B-01 · MC obeys breachMode soft via shared evaluateDailyBreach (Q-01)', () => {
  const baseArb: ArbitrageInputs = {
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

  function makeDailyFirm(
    breach?: { mode: 'hard' | 'soft'; maxOccurrences?: number | null; windowDays?: number | null }
  ): PropFirmPreset {
    const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(base);
    const daily = makeDailyLossRule(
      500,
      'balance_based',
      'verified',
      '17:00',
      'America/New_York',
      '2026-11-01',
      undefined,
      breach
    );
    const dd = makeDrawdownRule(10000, 'static', 'equity', null, 'verified');
    return {
      ...base,
      evaluationRules: { ...base.evaluationRules, dailyLossLimit: daily, maxDrawdown: dd },
      fundedRules: { ...base.fundedRules, dailyLossLimit: daily, maxDrawdown: dd },
    };
  }

  const hedge = calculateArbitrage(baseArb).hedgeFactor;
  const mc = (breach?: { mode: 'hard' | 'soft'; maxOccurrences?: number | null; windowDays?: number | null }) =>
    runMonteCarloSimulation(makeDailyFirm(breach), baseArb, hedge, {
      numRuns: 200,
      seed: 424242,
      sizingMode: 'meta_dias_rr',
      funded101Enabled: false,
      journeyMode: 'first_payout', // R1: contagens congeladas do modo legado
    });

  it('evaluateDailyBreach: unit matrix hard/soft/window/phase', () => {
    const rule = (
      mode: 'hard' | 'soft' | undefined,
      max: number | null,
      win: number | null,
      limit = 500
    ) => ({ dailyLossLimitUsd: limit, breachMode: mode, maxOccurrences: max, windowDays: win });
    const ev: SoftBreachEvent[] = [];

    // Sem breach: acima do limite.
    let r = evaluateDailyBreach({
      dayIndex: 1,
      worstDailyLossUsd: -400,
      rule: rule('hard', null, null),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.deepEqual(r, {
      softBreachToday: false,
      isTerminalDailyBreach: false,
      violationReason: undefined,
    });

    // Limite zerado = regra inexistente.
    r = evaluateDailyBreach({
      dayIndex: 1,
      worstDailyLossUsd: -9999,
      rule: rule('hard', null, null, 0),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.equal(r.isTerminalDailyBreach, false);

    // Hard: primeira violação encerra.
    r = evaluateDailyBreach({
      dayIndex: 1,
      worstDailyLossUsd: -600,
      rule: rule('hard', null, null),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.equal(r.isTerminalDailyBreach, true);
    assert.match(r.violationReason ?? '', /Perda diária excedeu/);

    // Soft 1ª e 2ª ocorrência: sobrevive e registra.
    r = evaluateDailyBreach({
      dayIndex: 10,
      worstDailyLossUsd: -600,
      rule: rule('soft', 3, 30),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.equal(r.softBreachToday, true);
    assert.equal(r.isTerminalDailyBreach, false);
    r = evaluateDailyBreach({
      dayIndex: 11,
      worstDailyLossUsd: -600,
      rule: rule('soft', 3, 30),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.equal(r.isTerminalDailyBreach, false);
    // 3ª ocorrência na janela: encerra.
    r = evaluateDailyBreach({
      dayIndex: 12,
      worstDailyLossUsd: -600,
      rule: rule('soft', 3, 30),
      phase: 'Fase 1',
      softBreachEvents: ev,
    });
    assert.equal(r.isTerminalDailyBreach, true);
    assert.match(r.violationReason ?? '', /soft breach 3x em 30 dias/);

    // Janela expira: evento do dia 1 não conta no dia 8 com janela 5.
    const ev2: SoftBreachEvent[] = [{ dayIndex: 1, phase: 'Fase 1' }];
    r = evaluateDailyBreach({
      dayIndex: 8,
      worstDailyLossUsd: -600,
      rule: rule('soft', 3, 5),
      phase: 'Fase 1',
      softBreachEvents: ev2,
    });
    assert.equal(r.isTerminalDailyBreach, false);
    assert.equal(ev2.length, 2);

    // Filtro por fase: eventos de eval não contam em funded.
    const ev3: SoftBreachEvent[] = [
      { dayIndex: 1, phase: 'Fase 1' },
      { dayIndex: 2, phase: 'Fase 1' },
      { dayIndex: 3, phase: 'Fase 1' },
    ];
    r = evaluateDailyBreach({
      dayIndex: 4,
      worstDailyLossUsd: -600,
      rule: rule('soft', 3, 30),
      phase: 'Funded',
      softBreachEvents: ev3,
    });
    assert.equal(r.isTerminalDailyBreach, false);
    assert.equal(ev3.length, 4);
  });

  it('MC same-seed: hard vs soft configs diverge as the contract requires', () => {
    const stops = (breach?: { mode: 'hard' | 'soft'; maxOccurrences?: number | null; windowDays?: number | null }) => {
      const r = mc(breach);
      return {
        eval: r.stopInEvalCount,
        funded: r.stopInFundedCount,
        total: r.stopInEvalCount + r.stopInFundedCount,
        payout: r.payoutCount,
        incomplete: r.incompleteCount,
        evalPass: r.evalPassRatePct,
      };
    };

    const hard = stops(undefined);
    const soft3 = stops({ mode: 'soft', maxOccurrences: 3, windowDays: 30 });
    const softInf = stops({ mode: 'soft' });

    // Braço hard congelado — o fix não pode alterá-lo (regra de regressão).
    assert.deepEqual(hard, {
      eval: 80,
      funded: 113,
      total: 193,
      payout: 7,
      incomplete: 0,
      evalPass: 60,
    });
    // Q-01: soft sobrevive mais que hard em ambos os presets de referência.
    assert.ok(soft3.total < hard.total, `soft3 (${soft3.total}) deveria parar menos que hard (${hard.total})`);
    assert.ok(softInf.total < hard.total, `soft∞ (${softInf.total}) deveria parar menos que hard (${hard.total})`);
    // Regra mais permissiva nunca para MAIS que a restrita neste fixture.
    assert.ok(softInf.total <= soft3.total, `soft∞ (${softInf.total}) não pode exceder soft3 (${soft3.total})`);
    // Sobrevivência → mais saques aprovados.
    assert.ok(soft3.payout > hard.payout);
    assert.ok(softInf.payout >= soft3.payout);
  });
});

// ---------------------------------------------------------------------------
// B-02 (P0/Q-02) · Excursão adversa intradiária no MC + correção do falso
// positivo de piso trailing (vitória ≥ drawdown parava a conta indevidamente).
// ---------------------------------------------------------------------------
describe('B-02 · MC intraday adverse parity + trailing floor false-positive fix (Q-02)', () => {
  const baseArb: ArbitrageInputs = {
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

  function makeFirm(
    dailyLimit: number,
    methodology: 'static' | 'trailing_intraday'
  ): PropFirmPreset {
    const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(base);
    // Stage G · fixture de EXCURSÃO FLUTUANTE (B-02 inteiro testa adverse →
    // DLL): a metodologia correta para excursão intradiária é 'equity_based'.
    // O rótulo anterior 'balance_based' contradizia o próprio teste (base
    // balance conta apenas perda realizada — correção Stage G G3). As
    // asserções do B-02 permanecem byte-idênticas.
    const daily = makeDailyLossRule(
      dailyLimit,
      'equity_based',
      'verified',
      '17:00',
      'America/New_York',
      '2026-11-01',
      undefined,
      undefined
    );
    const dd = makeDrawdownRule(10000, methodology, 'equity', null, 'verified');
    return {
      ...base,
      evaluationRules: { ...base.evaluationRules, dailyLossLimit: daily, maxDrawdown: dd },
      fundedRules: { ...base.fundedRules, dailyLossLimit: daily, maxDrawdown: dd },
    };
  }

  const hedge = calculateArbitrage(baseArb).hedgeFactor;
  const mc = (firm: PropFirmPreset, intradayAdverseOffsetUsd?: number) =>
    runMonteCarloSimulation(firm, baseArb, hedge, {
      numRuns: 200,
      seed: 424242,
      sizingMode: 'meta_dias_rr',
      funded101Enabled: false,
      intradayAdverseOffsetUsd,
      journeyMode: 'first_payout', // R1: baseline legado congelada
    });

  it('computeIntradayWorstEquity: adverse > 0 usa abertura − dip; ausente usa fechamento', () => {
    assert.equal(
      computeIntradayWorstEquity({ openingEquityUsd: 50000, netMesaPnlUsd: 1500 }),
      50000
    );
    assert.equal(
      computeIntradayWorstEquity({ openingEquityUsd: 50000, netMesaPnlUsd: -2000 }),
      48000
    );
    assert.equal(
      computeIntradayWorstEquity({
        openingEquityUsd: 50000,
        netMesaPnlUsd: 1500,
        intradayAdverseOffsetUsd: 3000,
      }),
      47000
    );
    // Adverse negativo é tratado como ausente (espelha o daily sim).
    assert.equal(
      computeIntradayWorstEquity({
        openingEquityUsd: 50000,
        netMesaPnlUsd: -2000,
        intradayAdverseOffsetUsd: -500,
      }),
      48000
    );
  });

  it('evaluateFloorBreach: matrix — sem adverse a base é o piso do início do dia', () => {
    // Fechamento sempre conta.
    assert.equal(
      evaluateFloorBreach({
        isIntradayMethodology: false,
        nextEquityUsd: 47999,
        floorUsd: 48000,
        floorBeforeUsd: 48000,
        intradayWorstEquityUsd: 47999,
        intradayAdverseOffsetUsd: 0,
      }),
      true
    );
    // Não-trailing: excursão intradiária é ignorada.
    assert.equal(
      evaluateFloorBreach({
        isIntradayMethodology: false,
        nextEquityUsd: 53000,
        floorUsd: 51000,
        floorBeforeUsd: 48000,
        intradayWorstEquityUsd: 50000,
        intradayAdverseOffsetUsd: 0,
      }),
      false
    );
    // REGRESSÃO (bug latente corrigido): vitória eleva o piso acima da abertura
    // — sem adverse, a abertura NÃO pode violar um piso que ainda não existia.
    assert.equal(
      evaluateFloorBreach({
        isIntradayMethodology: true,
        nextEquityUsd: 53000,
        floorUsd: 51000,
        floorBeforeUsd: 48000,
        intradayWorstEquityUsd: 50000,
        intradayAdverseOffsetUsd: 0,
      }),
      false
    );
    // Abertura abaixo do piso que já existia no início do dia = violação real.
    assert.equal(
      evaluateFloorBreach({
        isIntradayMethodology: true,
        nextEquityUsd: 50500,
        floorUsd: 50000,
        floorBeforeUsd: 50000,
        intradayWorstEquityUsd: 49500,
        intradayAdverseOffsetUsd: 0,
      }),
      true
    );
    // Com adverse observado, a base passa a ser o piso do dia (inclui o pico).
    assert.equal(
      evaluateFloorBreach({
        isIntradayMethodology: true,
        nextEquityUsd: 53000,
        floorUsd: 51000,
        floorBeforeUsd: 48000,
        intradayWorstEquityUsd: 50500,
        intradayAdverseOffsetUsd: 2500,
      }),
      true
    );
  });

  it('daily sim regression: trailing win ≥ drawdown no longer stops the account', () => {
    const firm = makeFirm(0, 'trailing_intraday');
    // +3000 com piso de 2000 (input): o piso pós-fecho (51000) fica acima da
    // abertura (50000) — o check antigo parava a conta; o novo não.
    const sim = runDailySimulation(
      [{ id: 'w1', mesaPnlUsd: 3000, intradayPeakOffsetUsd: 700 }],
      firm,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.notEqual(sim.status, 'Reprovado (Stop)');
    // Com adverse real cruzando o piso do dia, continua parando.
    const simAdverse = runDailySimulation(
      [
        { id: 'w1', mesaPnlUsd: 3000, intradayPeakOffsetUsd: 700, intradayAdverseOffsetUsd: 60000 },
      ],
      firm,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.equal(simAdverse.status, 'Reprovado (Stop)');
    assert.match(simAdverse.failureReason ?? '', /Trailing Intradiário violado|Drawdown máximo atingido/);
  });

  it('MC: intraday adverse option triggers floor stop; default keeps healthy baseline', () => {
    const firmTrailing = makeFirm(0, 'trailing_intraday');
    // Com adverse de 60000, TODAS as rodadas violam o piso no dia 1.
    const withAdverse = mc(firmTrailing, 60000);
    assert.deepEqual(
      {
        stopInEvalCount: withAdverse.stopInEvalCount,
        stopInFundedCount: withAdverse.stopInFundedCount,
        payoutCount: withAdverse.payoutCount,
      },
      { stopInEvalCount: 200, stopInFundedCount: 0, payoutCount: 0 }
    );
    // Sem adverse: baseline saudável congelada (era 200/200/0 pelo falso
    // positivo antes da correção do piso).
    const baseline = mc(firmTrailing);
    assert.deepEqual(
      {
        stopInEvalCount: baseline.stopInEvalCount,
        stopInFundedCount: baseline.stopInFundedCount,
        payoutCount: baseline.payoutCount,
      },
      { stopInEvalCount: 77, stopInFundedCount: 49, payoutCount: 74 }
    );
  });

  it('MC: adverse also feeds the daily-loss check (parity with daily sim)', () => {
    const firmStatic = makeFirm(500, 'static');
    // Adverse 600 > limite diário 500: qualquer dia (mesmo vencedor) estoura.
    const withAdverse = mc(firmStatic, 600);
    assert.deepEqual(
      {
        stopInEvalCount: withAdverse.stopInEvalCount,
        stopInFundedCount: withAdverse.stopInFundedCount,
        payoutCount: withAdverse.payoutCount,
        incompleteCount: withAdverse.incompleteCount,
      },
      { stopInEvalCount: 200, stopInFundedCount: 0, payoutCount: 0, incompleteCount: 0 }
    );
    // Paridade: o daily sim com a mesma entrada para pelo mesmo motivo.
    const dailySim = runDailySimulation(
      [{ id: 'w1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 600 }],
      firmStatic,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.equal(dailySim.status, 'Reprovado (Stop)');
    assert.match(dailySim.failureReason ?? '', /Perda diária excedeu/);
    // Sem adverse o mesmo dia não estoura o limite diário.
    const dailyNoAdverse = runDailySimulation(
      [{ id: 'w1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 }],
      firmStatic,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.equal(dailyNoAdverse.status, 'Em Andamento');
  });

  it('B-02 UI: DailySimulationStep expõe intradayAdverseOffsetUsd da entry', () => {
    // Ciclo A: a fonte da excursão adversa precisa estar visível no passo
    // (o editor de linha faz passthrough, como o pico).
    const firmStatic = makeFirm(500, 'static');
    const sim = runDailySimulation(
      [{ id: 'w1', mesaPnlUsd: 1000, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 600 }],
      firmStatic,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.equal(sim.steps[0]!.intradayAdverseOffsetUsd, 600);
    // Sem adverse informado → 0 (default honesto).
    const simNoAdverse = runDailySimulation(
      [{ id: 'w1', mesaPnlUsd: 1000, intradayPeakOffsetUsd: 0 }],
      firmStatic,
      baseArb,
      hedge,
      true,
      undefined,
      true
    );
    assert.equal(simNoAdverse.steps[0]!.intradayAdverseOffsetUsd, 0);
  });
});

// ---------------------------------------------------------------------------
// B-04 (P1/Q-09, Q-11) · Base do teto percentual de saque + invariante de
// honestidade: pct > 0 com buffer > 0 nunca é silencioso.
// ---------------------------------------------------------------------------
describe('B-04 · Withdrawal pct base (profit vs profit-above-buffer) + honesty gate', () => {
  const verified = <T>(value: T | null) => ({
    value,
    status: 'verified' as const,
    effectiveDate: '2026-11-01',
    lastVerifiedDate: '2026-11-01',
  });

  function makePctFirm(base: 'profit' | 'profit_above_buffer' | null): PropFirmPreset {
    const apex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'apex-50k');
    assert.ok(apex);
    return {
      ...apex,
      fundedRules: {
        ...apex.fundedRules,
        maxWithdrawalPct: verified(50),
        ...(base ? { maxWithdrawalPctBase: verified(base) } : {}),
      },
    };
  }

  const steps = Array.from({ length: 8 }, () => ({ netMesaPnlUsd: 450 })); // lucro 3600

  it('base selection changes gross withdrawal exactly as contracted', () => {
    // Apex: buffer 2600, lucro 3600 → acima do buffer 1000, teto 50%.
    const defaulted = evaluatePayoutEligibility(53600, steps, makePctFirm(null));
    const aboveBuffer = evaluatePayoutEligibility(53600, steps, makePctFirm('profit_above_buffer'));
    const totalProfit = evaluatePayoutEligibility(53600, steps, makePctFirm('profit'));

    // Default documentado = lucro acima do buffer (1000 × 50% = 500).
    assert.equal(defaulted.grossEligibleWithdrawalUsd, 500);
    assert.equal(aboveBuffer.grossEligibleWithdrawalUsd, 500);
    // Base explícita 'profit' = lucro total (3600 × 50% = 1800).
    assert.equal(totalProfit.grossEligibleWithdrawalUsd, 1800);
    // Min withdrawal (500) não bloqueia nos dois casos.
    assert.equal(defaulted.isEligible, true);
    assert.equal(totalProfit.isEligible, true);
  });

  it('validateFirmContract warns when base matters (buffer > 0) and is unverified', () => {
    const warned = validateFirmContract(makePctFirm(null));
    assert.ok(
      warned.unverifiedWarnings.some((w) => w.includes('Base do teto de saque não verificada')),
      'base ausente com buffer > 0 deve avisar'
    );
    const verifiedBase = validateFirmContract(makePctFirm('profit'));
    assert.ok(
      !verifiedBase.unverifiedWarnings.some((w) => w.includes('Base do teto de saque')),
      'base verificada não deve avisar'
    );
    // Buffer = 0: bases equivalentes → nenhuma premissa com consequência → sem aviso.
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(lucid);
    assert.equal(lucid.fundedRules.profitBufferUsd.value, 0);
    const noBuffer = validateFirmContract(lucid);
    assert.ok(
      !noBuffer.unverifiedWarnings.some((w) => w.includes('Base do teto de saque')),
      'buffer 0 não gera aviso de base'
    );
  });

  it('invariant: every preset with pct > 0 AND buffer > 0 is explicit (verified base or warning)', () => {
    let checked = 0;
    for (const firm of DEFAULT_PROP_FIRMS_2026) {
      const pct = firm.fundedRules.maxWithdrawalPct.value ?? 0;
      const buffer = firm.fundedRules.profitBufferUsd.value ?? 0;
      if (pct > 0 && buffer > 0) {
        checked += 1;
        const baseField = firm.fundedRules.maxWithdrawalPctBase;
        const hasVerifiedBase =
          baseField?.value != null && baseField.status === 'verified';
        const warned = validateFirmContract(firm).unverifiedWarnings.some((w) =>
          w.includes('Base do teto de saque')
        );
        assert.ok(
          hasVerifiedBase || warned,
          `${firm.id}: teto ${pct}% com buffer ${buffer} sem base verificada E sem warning (premissa silenciosa!)`
        );
      }
    }
    // Sanity: ao menos o Fxify Expert (pct 60 + buffer 1000) é coberto pela
    // invariante; FundedNext Flex ficou com buffer 0 (oficial) e sai do escopo.
    assert.ok(checked >= 1, `esperava >= 1 preset com pct>0 e buffer>0, vi ${checked}`);
  });

  it('target fallback (preset sem target) vira warning — nunca silencioso', () => {
    const instant = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fundingtraders-instant-50k');
    assert.ok(instant);
    const res = validateFirmContract(instant);
    assert.ok(
      res.unverifiedWarnings.some((w) => w.includes('Target do preset ausente')),
      'preset sem target deve avisar que a simulação usa o valor do usuário'
    );
    // Preset com target proveniente → sem esse warning.
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(lucid);
    const ok = validateFirmContract(lucid);
    assert.ok(!ok.unverifiedWarnings.some((w) => w.includes('Target do preset ausente')));
  });
});

// ---------------------------------------------------------------------------
// Ciclo C · B-14 (Q-08) — runs censurados: contagens inclusivas,
// distribuições (média/percentis/min-max/histograma/curva diária) SOMENTE
// sobre runs terminais (payout/stop), com fallback quando não há terminal.
// ---------------------------------------------------------------------------

describe('B-14 · política de runs censurados no MC', () => {
  const outcome = (
    status: 'Aprovado para Saque' | 'Reprovado (Stop)' | 'Em Andamento',
    finalNetUsd: number,
    daysTaken: number,
    extra: { stoppedInEval?: boolean; stoppedInFunded?: boolean; payoutsCount?: number } = {}
  ) => ({
    id: Math.round(Math.abs(finalNetUsd)),
    status,
    stoppedInEval: extra.stoppedInEval ?? false,
    stoppedInFunded: extra.stoppedInFunded ?? false,
    // R3.5: o ledger é a evidência do sucesso — fixture explícita.
    payoutsCount: extra.payoutsCount ?? 0,
    passedEval: status !== 'Reprovado (Stop)' || !extra.stoppedInEval,
    finalNetUsd,
    daysTaken,
    maxBrokerOutlayUsd: 4000,
    series: [finalNetUsd / 2, finalNetUsd],
  });

  // R3.5 · 'first_payout': TODOS os runs formam a população estatística (o
  // mesmo denominador da taxa de sucesso). A exclusão de censurados da B-14
  // continua valendo só para 'lifecycle', onde todo run é terminal.
  it('R3.5 · first_payout: média/percentis incluem os censurados (denominador único)', () => {
    const results = [
      outcome('Aprovado para Saque', 1000, 10, { payoutsCount: 1 }),
      outcome('Reprovado (Stop)', -500, 5, { stoppedInEval: true }),
      outcome('Em Andamento', -99999, 15), // censurado com valor extremo
    ];
    const agg = aggregateMonteCarloRuns(results, { numRuns: 3, longestDay: 15 });

    // Nada é excluído em silêncio: a média descreve os 3 runs.
    assert.equal(agg.expectedNetUsd, -33166.33); // (1000 − 500 − 99999) / 3
    assert.equal(agg.minNetUsd, -99999);
    assert.equal(agg.maxNetUsd, 1000);
    assert.equal(agg.avgDaysToFinish, 10); // (10 + 5 + 15) / 3

    // Contagens sobre TODOS os runs; sucesso = receipt.
    assert.equal(agg.payoutCount, 1);
    assert.equal(agg.stopInEvalCount, 1);
    assert.equal(agg.stopInFundedCount, 0);
    assert.equal(agg.incompleteCount, 1);

    // Histograma e curva diária sobre a mesma população (3 runs).
    const histTotal = agg.histogram.reduce((acc, bin) => acc + bin.count, 0);
    assert.equal(histTotal, 3);
    assert.ok(agg.percentilesByDay.length > 0);
    assert.equal(agg.statPopulation, 'all_runs');
    assert.equal(agg.statSampleSize, 3);

    // B-14 preservada no modo multi-payout: lá a população é terminal.
    const life = aggregateMonteCarloRuns(results, { numRuns: 3, longestDay: 15, journeyMode: 'lifecycle' });
    assert.equal(life.expectedNetUsd, 250); // (1000 − 500) / 2
    assert.equal(life.minNetUsd, -500);
    assert.equal(life.avgDaysToFinish, 7.5);
    const lifeHist = life.histogram.reduce((acc, bin) => acc + bin.count, 0);
    assert.equal(lifeHist, 2);
    assert.equal(life.statPopulation, 'terminal_only');
    assert.equal(life.statSampleSize, 2);
  });

  it('fallback do lifecycle: sem run terminal, usa todos (não NaN/vazio)', () => {
    const results = [
      outcome('Em Andamento', -100, 15),
      outcome('Em Andamento', -300, 15),
    ];
    const agg = aggregateMonteCarloRuns(results, { numRuns: 2, longestDay: 15, journeyMode: 'lifecycle' });
    assert.equal(agg.incompleteCount, 2);
    assert.equal(agg.expectedNetUsd, -200); // média de todos
    const histTotal = agg.histogram.reduce((acc, bin) => acc + bin.count, 0);
    assert.equal(histTotal, 2);
    assert.equal(agg.statPopulation, 'all_runs_fallback');
    assert.equal(agg.statSampleSize, 2);

    // Em first_payout o rótulo é 'all_runs' (não é fallback: é o contrato).
    const first = aggregateMonteCarloRuns(results, { numRuns: 2, longestDay: 15 });
    assert.equal(first.statPopulation, 'all_runs');
    assert.equal(first.statSampleSize, 2);
  });

  it('B-14/F: zero payouts → avgPayout 0 sem inventar valor', () => {
    const results = [
      outcome('Reprovado (Stop)', -500, 4, { stoppedInEval: true }),
      outcome('Reprovado (Stop)', -800, 6, { stoppedInFunded: true }),
    ];
    const agg = aggregateMonteCarloRuns(results, { numRuns: 2, longestDay: 10 });
    assert.equal(agg.payoutCount, 0);
    assert.equal(agg.avgPayoutNetUsd, 0);
    assert.equal(agg.avgNetAtFirstPayoutUsd, null);
    assert.equal(agg.statPopulation, 'all_runs');
    assert.equal(agg.statSampleSize, 2);
    assert.equal(agg.avgStopNetUsd, -650); // média só dos stops
  });

  it('B-14/F: curva diária respeita o horizonte informado (horizons distintos)', () => {
    const results = [
      outcome('Aprovado para Saque', 400, 3),
      outcome('Reprovado (Stop)', -200, 2, { stoppedInEval: true }),
    ];
    const short = aggregateMonteCarloRuns(results, { numRuns: 2, longestDay: 3 });
    const long = aggregateMonteCarloRuns(results, { numRuns: 2, longestDay: 9 });
    assert.equal(short.percentilesByDay.length, 3);
    assert.equal(long.percentilesByDay.length, 9);
    // Mesma população em ambos.
    assert.equal(short.statSampleSize, 2);
    assert.equal(long.statSampleSize, 2);
  });

  it('B-14/F: sinais dos terminais — média positiva só com positivos, negativa só com negativos', () => {
    const positive = aggregateMonteCarloRuns(
      [outcome('Aprovado para Saque', 900, 5), outcome('Aprovado para Saque', 300, 7)],
      { numRuns: 2, longestDay: 10 }
    );
    assert.ok(positive.expectedNetUsd > 0);
    const negative = aggregateMonteCarloRuns(
      [outcome('Reprovado (Stop)', -900, 5, { stoppedInEval: true }),
       outcome('Reprovado (Stop)', -300, 7, { stoppedInFunded: true })],
      { numRuns: 2, longestDay: 10 }
    );
    assert.ok(negative.expectedNetUsd < 0);
  });
});
