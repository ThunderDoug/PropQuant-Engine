import { INSTRUMENT_SPECS } from '../data/propFirms2026.ts';
import type {
  ArbitrageInputs,
  FundedMethod101Inputs,
  FundedMethod101Outputs,
  InstrumentId,
  JourneyPhase,
  JourneyStatus,
  MonteCarloHistogramBin,
  MonteCarloPercentilePoint,
  MonteCarloSamplePath,
  MonteCarloSummary,
  PropFirmPreset,
  RandomSizingMode,
  SavedSimulation,
  SoftBreachEvent,
} from '../types/quant.ts';
import { validateFirmContract } from './contractual.ts';
import { sanitizeCsvCell } from './security.ts';

export type { ConsistencyEvaluation, Funded101StageConfig } from './quant/eligibility';
export { evaluateConsistency, evaluatePayoutEligibility } from './quant/eligibility';

export { calculateArbitrage, calculateArbitragePayoffCurve } from './quant/arbitrage';

export { computeIntradayWorstEquity, evaluateDailyBreach, evaluateFloorBreach, runDailySimulation, calculateStepPreview } from './quant/daily';
import { computeIntradayWorstEquity, evaluateDailyBreach, evaluateFloorBreach } from './quant/daily';

export type { RandomSimulationOptions } from './quant/trajectories';
import type { RandomSimulationOptions } from './quant/trajectories';
export { generateApprovalTrajectory, generateRandomTrajectory, generateStopOutTrajectory } from './quant/trajectories';

// ---------------------------------------------------------------------------
import {
  isFiniteNonNegative,
  roundTo,
  roundCurrency,
  roundPoints,
  formatUsd,
} from './quant/format';
import { ContractIncompleteError } from './quant/errors';
import { createSeededPrng } from './quant/prng';

export {
  roundTo,
  roundCurrency,
  roundLots,
  roundFactor,
  roundPoints,
  formatUsd,
  formatLot,
  formatFactor,
} from './quant/format';

export { calculateCapitalBonus, calculateTradeSizing, calculateTradeSizingSensitivityMatrix } from './quant/sizing';
export { computePhaseDrawdownFloor } from './quant/drawdown';
import { evaluateConsistency, evaluatePayoutEligibility } from './quant/eligibility';
import { computePhaseDrawdownFloor } from './quant/drawdown';
export { ContractIncompleteError } from './quant/errors';
export { createSeededPrng } from './quant/prng';
// Module 1: Arbitrage & Asymmetric Hedging Engine
// ---------------------------------------------------------------------------



// ---------------------------------------------------------------------------
// Module 2: Trade-by-Trade Sizing
// ---------------------------------------------------------------------------



// ---------------------------------------------------------------------------
// Module 3: Capital & Deposit Bonus Optimizer
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Secure CSV Export (CWE-1236 Protected)
// ---------------------------------------------------------------------------

export function exportSimulationsToCsv(simulations: SavedSimulation[]): string {
  const headers = [
    'ID',
    'Data',
    'Mesa',
    'Modelo',
    'Versao_Contrato',
    'Drawdown_USD',
    'Taxa_Avaliacao_USD',
    'Taxa_Ativacao_USD',
    'Lucro_Adic_USD',
    'Meta_Total_USD',
    'Fator_F',
    'Cenario_A_Liquido_USD',
    'Cenario_B_1Payout_USD',
    'Ativo',
    'Lote_Mesa_LM',
    'Lote_Corretora_LC',
    'Equidade_Necessaria_USD',
    'Deposito_Real_USD',
    'Bonus_Pct',
    'Insumos_Nao_Verificados',
  ];

  const rows = simulations.map((sim) => [
    sanitizeCsvCell(sim.id),
    sanitizeCsvCell(sim.createdAt),
    sanitizeCsvCell(sim.firmName),
    sanitizeCsvCell(sim.firmModel),
    sanitizeCsvCell(sim.contractVersion ?? 'legacy'),
    sanitizeCsvCell(sim.arbitrageInputs.drawdownUsd.toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.evaluationFeeUsd.toFixed(2)),
    sanitizeCsvCell((sim.arbitrageInputs.activationFeeUsd ?? 0).toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.additionalProfitUsd.toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.totalTargetUsd.toFixed(2)),
    sanitizeCsvCell(sim.hedgeFactor.toFixed(4)),
    sanitizeCsvCell(sim.scenarioANet.toFixed(2)),
    sanitizeCsvCell(sim.scenarioBFirstNet.toFixed(2)),
    sanitizeCsvCell(sim.instrumentId),
    sanitizeCsvCell(sim.propFirmLot.toFixed(2)),
    sanitizeCsvCell(sim.brokerHedgeLot.toFixed(2)),
    sanitizeCsvCell(sim.requiredEquityUsd.toFixed(2)),
    sanitizeCsvCell(sim.realDepositUsd.toFixed(2)),
    sanitizeCsvCell(sim.bonusPct.toFixed(0)),
    sanitizeCsvCell(String(sim.unverifiedWarningCount ?? 0)),
  ]);

  return [headers.map((h) => sanitizeCsvCell(h)).join(','), ...rows.map((r) => r.join(','))].join('\n');
}

// ---------------------------------------------------------------------------
// Consistency, Drawdown & Payout Eligibility Sub-Engines
// ---------------------------------------------------------------------------





// ---------------------------------------------------------------------------
// Phase-by-Phase Chronological Simulator & State Machine
// ---------------------------------------------------------------------------







// ---------------------------------------------------------------------------
// Preset & Stochastic Trajectory Generators
// ---------------------------------------------------------------------------





// ---------------------------------------------------------------------------
// Module 5: Funded 10:1 / 1:10 Method Sizing
// ---------------------------------------------------------------------------

export function calculateFundedMethod101(
  inputs: FundedMethod101Inputs,
  instrumentId: InstrumentId,
  customPointValueUsd: number,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  protectDoubleLoss = true
): FundedMethod101Outputs {
  const spec = INSTRUMENT_SPECS.find((item) => item.id === instrumentId);
  const pointValue =
    instrumentId === 'CUSTOM'
      ? customPointValueUsd
      : (spec?.pointValuePerStandardLot ?? 1);

  if (
    !Number.isFinite(inputs.shortTargetUsd) ||
    inputs.shortTargetUsd <= 0 ||
    !Number.isFinite(inputs.remainingDrawdownUsd) ||
    inputs.remainingDrawdownUsd <= 0 ||
    !Number.isFinite(inputs.stopLossPoints) ||
    inputs.stopLossPoints <= 0 ||
    !Number.isFinite(pointValue) ||
    pointValue <= 0
  ) {
    return {
      isValid: false,
      validationError:
        'Alvo curto, drawdown remanescente, stop loss em pontos e valor do ponto devem ser maiores que zero.',
      effectiveHedgeFactor: 0,
      propFirmLot: 0,
      brokerHedgeLot: 0,
      takeProfitPoints: 0,
      impliedNegativeRatio: 0,
      normalDay: {
        mesaGainUsd: 0,
        hedgeCostUsd: 0,
        netAfterSplitUsd: 0,
        calendarMesaTotalUsd: 0,
        calendarHedgeCostTotalUsd: 0,
        calendarNetAfterSplitUsd: 0,
      },
      failureDay: {
        mesaLossUsd: 0,
        brokerInsuranceGainUsd: 0,
        netBeforeFeeUsd: 0,
        netAfterFeeUsd: 0,
      },
    };
  }

  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const totalFees =
    (isFiniteNonNegative(arbitrageInputs.evaluationFeeUsd) ? arbitrageInputs.evaluationFeeUsd : 0) +
    (isFiniteNonNegative(arbitrageInputs.activationFeeUsd) ? arbitrageInputs.activationFeeUsd : 0);

  const effectiveHedgeFactor = protectDoubleLoss
    ? roundTo(
        Math.max(
          0,
          ((isFeeOnly ? 0 : inputs.remainingDrawdownUsd) +
            totalFees +
            arbitrageInputs.additionalProfitUsd) /
            inputs.remainingDrawdownUsd
        ),
        8
      )
    : Math.max(0, hedgeFactor);

  const propFirmLot = roundTo(inputs.remainingDrawdownUsd / (inputs.stopLossPoints * pointValue), 4);
  const brokerHedgeLot = roundTo(propFirmLot * effectiveHedgeFactor, 4);
  const takeProfitPoints = roundPoints(
    inputs.shortTargetUsd / (propFirmLot * pointValue),
    spec?.tickPrecision ?? 1
  );
  const impliedNegativeRatio = roundTo(inputs.remainingDrawdownUsd / inputs.shortTargetUsd, 2);

  const splitRatio = arbitrageInputs.profitSplitPct / 100;
  const days = Math.max(1, Math.round(inputs.activeDaysTarget));

  const mesaGainUsd = roundCurrency(inputs.shortTargetUsd);
  const hedgeCostUsd = roundCurrency(-(inputs.shortTargetUsd * effectiveHedgeFactor));
  const netAfterSplitUsd = roundCurrency(mesaGainUsd * splitRatio + hedgeCostUsd);

  const calendarMesaTotalUsd = roundCurrency(mesaGainUsd * days);
  const calendarHedgeCostTotalUsd = roundCurrency(hedgeCostUsd * days);
  const calendarNetAfterSplitUsd = roundCurrency(calendarMesaTotalUsd * splitRatio + calendarHedgeCostTotalUsd);

  const mesaLossUsd = isFeeOnly ? 0 : roundCurrency(-inputs.remainingDrawdownUsd);
  const brokerInsuranceGainUsd = roundCurrency(inputs.remainingDrawdownUsd * effectiveHedgeFactor);
  const netBeforeFeeUsd = roundCurrency(mesaLossUsd + brokerInsuranceGainUsd);
  const netAfterFeeUsd = roundCurrency(netBeforeFeeUsd - totalFees);

  return {
    isValid: true,
    effectiveHedgeFactor,
    propFirmLot,
    brokerHedgeLot,
    takeProfitPoints,
    impliedNegativeRatio,
    normalDay: {
      mesaGainUsd,
      hedgeCostUsd,
      netAfterSplitUsd,
      calendarMesaTotalUsd,
      calendarHedgeCostTotalUsd,
      calendarNetAfterSplitUsd,
    },
    failureDay: {
      mesaLossUsd,
      brokerInsuranceGainUsd,
      netBeforeFeeUsd,
      netAfterFeeUsd,
    },
  };
}

// ---------------------------------------------------------------------------
// Module 6: Seeded Monte Carlo Stochastic Stress Engine
// ---------------------------------------------------------------------------

export interface MonteCarloOptions extends RandomSimulationOptions {
  numRuns?: number;
  maxDays?: number;
  /**
   * Excursão adversa intradiária em USD (B-02/Q-02), espelhando o campo
   * `DailyTradeEntry.intradayAdverseOffsetUsd` do runDailySimulation.
   * Default 0 = sem excursão (comportamento histórico do MC, bit-idêntico).
   */
  intradayAdverseOffsetUsd?: number;
}

function getQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function runMonteCarloSimulation(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions = {}
): MonteCarloSummary {
  const contractValidation = validateFirmContract(firm);
  if (!contractValidation.isCompleteForSimulation) {
    throw new ContractIncompleteError(contractValidation.missingCriticalFields);
  }
  const { next: rand, seed: seedUsed } = createSeededPrng(options.seed);
  const numRuns = Math.max(100, Math.min(10000, Math.round(options.numRuns ?? 1000)));
  const requireHedgeCoverageForPayout = options.requireHedgeCoverageForPayout ?? false;
  const maxDays = Math.max(
    15,
    Math.min(120, Math.round(options.maxDays ?? (requireHedgeCoverageForPayout ? 90 : 50)))
  );

  const sizingMode: RandomSizingMode = options.sizingMode ?? 'dd_max_meta_dias';
  const evalWinRate = Math.max(5, Math.min(95, options.winRatePct ?? 58)) / 100;
  const rr = Math.max(0.1, Math.min(6, options.rewardToRisk ?? 0.75));
  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;
  const daysDivisor = Math.max(1, Math.round(options.minDaysDivisor ?? Math.max(1, evalMinDays)));
  const evalDdLimit = Math.max(50, arbitrageInputs.drawdownUsd);
  const fundedDdLimit = Math.max(
    50,
    firm.fundedRules.maxDrawdown.amountUsd.value ?? evalDdLimit
  );
  const fallbackRisk = Math.max(50, Math.round(evalDdLimit * 0.2));
  const baseRisk = Math.max(25, options.baseRiskUsd ?? fallbackRisk);
  const hedgeDuringFunded = options.hedgeDuringFunded ?? true;
  const protectDoubleLoss = options.protectDoubleLoss ?? true;
  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const evalFee = isFiniteNonNegative(arbitrageInputs.evaluationFeeUsd)
    ? arbitrageInputs.evaluationFeeUsd
    : firm.evaluationFeeUsd;
  const activationFee = isFiniteNonNegative(arbitrageInputs.activationFeeUsd)
    ? arbitrageInputs.activationFeeUsd
    : firm.activationFeeUsd;
  const addProfit = isFiniteNonNegative(arbitrageInputs.additionalProfitUsd)
    ? arbitrageInputs.additionalProfitUsd
    : 0;
  const refundAtPayoutNumber =
    firm.fundedRules.refundOnPayoutNumber?.value ?? (arbitrageInputs.refundOnFirstPayout ? 1 : null);
  const feeRefundAmount = evalFee;
  const mcBillingCycles =
    Number.isFinite(arbitrageInputs.evaluationCycles ?? 1) && (arbitrageInputs.evaluationCycles ?? 1) >= 1
      ? Math.floor(arbitrageInputs.evaluationCycles ?? 1)
      : 1;
  const subscriptionFeeUsd = roundCurrency(
    (isFiniteNonNegative(arbitrageInputs.monthlySubscriptionUsd ?? 0)
      ? arbitrageInputs.monthlySubscriptionUsd ?? 0
      : 0) * (mcBillingCycles - 1)
  );

  const funded101Enabled = options.funded101Enabled ?? true;
  const fundedShortTarget = Math.max(50, options.fundedShortTargetUsd ?? 150);
  const fundedStopMax = Math.max(
    50,
    options.fundedStopMaxUsd ?? Math.min(fundedDdLimit, fundedShortTarget * 10)
  );
  const fundedWinRate = Math.max(50, Math.min(99, options.fundedWinRatePct ?? 92)) / 100;
  // B-02: excursão adversa intradiária (default 0 = histórico bit-idêntico).
  const intradayAdverseOffsetUsd = options.intradayAdverseOffsetUsd ?? 0;

  const phase1Target =
    (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd) > 0
      ? (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd)
      : arbitrageInputs.totalTargetUsd;
  const phase2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;
  const fundedTarget = funded101Enabled
    ? 0
    : Math.max(100, arbitrageInputs.payoutGrossProfitUsd);

  const isInstant = firm.evaluationType === 'Instant' || (phase1Target <= 0 && phase2Target <= 0);

  interface RunResult {
    id: number;
    status: JourneyStatus;
    stoppedInEval: boolean;
    stoppedInFunded: boolean;
    passedEval: boolean;
    finalNetUsd: number;
    daysTaken: number;
    maxBrokerOutlayUsd: number;
    series: number[];
  }

  const results: RunResult[] = new Array(numRuns);
  let longestDay = 1;

  for (let r = 0; r < numRuns; r++) {
    let currentPhase: JourneyPhase = isInstant ? 'Funded' : 'Fase 1';
    let status: JourneyStatus = 'Em Andamento';
    let phaseEquity = firm.accountSize;
    let phaseHighWaterMark = firm.accountSize;
    let daysInPhase = 0;
    let phasePositiveDays: number[] = [];
    let fundedSteps: Array<{ netMesaPnlUsd: number }> = [];
    let brokerCumulativePnl = 0;
    let feesPaidCumulativeUsd =
      evalFee +
      subscriptionFeeUsd +
      (isInstant ? activationFee : 0);
    let payoutsCount = 0;
    let payoutsReceivedTotalUsd = 0;
    let feeRefundReceivedUsd = 0;
    let passedEval = isInstant;
    let stoppedInEval = false;
    let stoppedInFunded = false;
    let maxBrokerOutlayUsd = feesPaidCumulativeUsd;
    let finalNetUsd = -feesPaidCumulativeUsd;
    let daysTaken = 0;
    const series: number[] = [];
    // B-01: o MC agora obedece breachMode soft com a MESMA semântica do daily
    // (helper compartilhado evaluateDailyBreach) — eventos rastreados por fase.
    const softBreachEvents: SoftBreachEvent[] = [];

    for (let day = 1; day <= maxDays; day++) {
      if (status !== 'Em Andamento') break;

      const activePhase = currentPhase;
      const isFunded = activePhase === 'Funded';
      const activeDdLimit = isFunded ? fundedDdLimit : evalDdLimit;
      const activeDdRule = isFunded
        ? firm.fundedRules.maxDrawdown
        : firm.evaluationRules.maxDrawdown;
      const activeDailyLoss = isFunded
        ? (firm.fundedRules.dailyLossLimit.amountUsd.value ?? 0)
        : (firm.evaluationRules.dailyLossLimit.amountUsd.value ?? 0);
      const isHedgeActiveToday = !isFunded || hedgeDuringFunded;

      const floorBefore = computePhaseDrawdownFloor(
        firm.accountSize,
        activeDdLimit,
        activeDdRule,
        phaseHighWaterMark
      );
      const remainingToFloorBefore = Math.max(10, phaseEquity - floorBefore);
      const effectiveLiquidationLoss =
        activeDailyLoss > 0
          ? Math.min(remainingToFloorBefore, activeDailyLoss)
          : remainingToFloorBefore;

      const isFunded101Day = isFunded && funded101Enabled;
      const slRiskDenominator = isFunded101Day
        ? Math.min(effectiveLiquidationLoss, fundedStopMax)
        : effectiveLiquidationLoss;

      let appliedHedgeFactor = 0;
      if (isHedgeActiveToday) {
        if (protectDoubleLoss) {
          const projectedLossOnStop = isFeeOnly ? 0 : activeDdLimit;
          const neededBrokerGain =
            projectedLossOnStop +
            feesPaidCumulativeUsd +
            addProfit -
            brokerCumulativePnl -
            payoutsReceivedTotalUsd -
            feeRefundReceivedUsd;
          appliedHedgeFactor = Math.max(0, neededBrokerGain / slRiskDenominator);
        } else {
          appliedHedgeFactor = hedgeFactor;
        }
      }

      const phaseTarget =
        activePhase === 'Fase 1'
          ? phase1Target
          : activePhase === 'Fase 2'
          ? phase2Target
          : fundedTarget;

      let tpUsd = Math.round(phaseTarget / daysDivisor);
      let slUsd = Math.round(activeDdLimit);

      if (isFunded101Day) {
        tpUsd = Math.round(fundedShortTarget);
        slUsd = Math.round(Math.min(fundedStopMax, remainingToFloorBefore));
      } else if (sizingMode === 'dd_max_meta_dias') {
        tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
        slUsd = Math.round(activeDdLimit);
      } else if (sizingMode === 'dd_max_rr') {
        slUsd = Math.round(activeDdLimit);
        tpUsd = Math.max(10, Math.round(slUsd * rr));
      } else if (sizingMode === 'meta_dias_rr') {
        tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
        slUsd = Math.max(10, Math.round(tpUsd / rr));
      } else {
        const variance = 0.65 + rand() * 0.75;
        slUsd = Math.round((baseRisk * variance) / 10) * 10;
        tpUsd = Math.round((baseRisk * rr * variance) / 10) * 10;
      }

      const isWin = rand() < (isFunded101Day ? fundedWinRate : evalWinRate);
      const mesaPnlUsd = isWin ? tpUsd : -Math.min(slUsd, remainingToFloorBefore);
      const isIntraday =
        activeDdRule.methodology === 'trailing_intraday' ||
        activeDdRule.methodology === 'trailing_intraday_locked';
      const isTrailing =
        isIntraday ||
        activeDdRule.methodology === 'trailing_eod' ||
        activeDdRule.methodology === 'trailing_eod_locked';

      const intradayPeakOffsetUsd = isIntraday
        ? Math.round(tpUsd * (0.25 + rand() * 0.6))
        : isWin
        ? Math.round(tpUsd * (0.05 + rand() * 0.15))
        : 0;

      // Same hedge mirror as runDailySimulation: on losing days the broker TP
      // executes at most at the day's stop/liquidation limit (slRiskDenominator),
      // so a loss that gaps through the daily-loss limit cannot double-count
      // hedge gains in the consolidated outcome.
      const mirroredMesaPnlForBroker =
        mesaPnlUsd < 0 ? -Math.min(-mesaPnlUsd, slRiskDenominator) : mesaPnlUsd;
      const brokerDailyPnl = isHedgeActiveToday
        ? roundCurrency(-mirroredMesaPnlForBroker * appliedHedgeFactor)
        : 0;
      brokerCumulativePnl += brokerDailyPnl;
      maxBrokerOutlayUsd = Math.max(
        maxBrokerOutlayUsd,
        feesPaidCumulativeUsd - brokerCumulativePnl
      );

      daysInPhase += 1;
      daysTaken = day;

      let effectiveHwm = phaseHighWaterMark;
      if (isIntraday && intradayPeakOffsetUsd > 0) {
        effectiveHwm = Math.max(effectiveHwm, phaseEquity + intradayPeakOffsetUsd);
      }

      const nextEquity = phaseEquity + mesaPnlUsd;
      if (isTrailing) {
        effectiveHwm = Math.max(effectiveHwm, nextEquity);
      }

      const floorUsd = computePhaseDrawdownFloor(
        firm.accountSize,
        activeDdLimit,
        activeDdRule,
        effectiveHwm
      );
      const phasePnl = nextEquity - firm.accountSize;

      if (mesaPnlUsd > 0) {
        phasePositiveDays.push(mesaPnlUsd);
      }
      if (isFunded) {
        fundedSteps.push({ netMesaPnlUsd: mesaPnlUsd });
      }

      const intradayWorstEquity = computeIntradayWorstEquity({
        openingEquityUsd: phaseEquity,
        netMesaPnlUsd: mesaPnlUsd,
        intradayAdverseOffsetUsd,
      });
      const activeDailyRule = isFunded
        ? firm.fundedRules.dailyLossLimit
        : firm.evaluationRules.dailyLossLimit;
      const dailyBreach = evaluateDailyBreach({
        dayIndex: day,
        worstDailyLossUsd: Math.min(mesaPnlUsd, -intradayAdverseOffsetUsd),
        rule: {
          dailyLossLimitUsd: activeDailyLoss,
          breachMode: activeDailyRule.breachMode,
          maxOccurrences: activeDailyRule.softBreach?.maxOccurrences ?? null,
          windowDays: activeDailyRule.softBreach?.windowDays ?? null,
        },
        phase: activePhase,
        softBreachEvents,
      });
      const violatedDaily = dailyBreach.isTerminalDailyBreach;
      const violatedFloor = evaluateFloorBreach({
        isIntradayMethodology: isIntraday,
        nextEquityUsd: nextEquity,
        floorUsd,
        floorBeforeUsd: floorBefore,
        intradayWorstEquityUsd: intradayWorstEquity,
        intradayAdverseOffsetUsd: intradayAdverseOffsetUsd,
      });

      if (violatedDaily || violatedFloor) {
        status = 'Reprovado (Stop)';
        if (isFunded) stoppedInFunded = true;
        else stoppedInEval = true;
        phaseEquity = nextEquity;
        phaseHighWaterMark = effectiveHwm;
      } else {
        phaseEquity = nextEquity;
        phaseHighWaterMark = effectiveHwm;

        if (!isFunded) {
          const evalConsistency = evaluateConsistency(
            phasePositiveDays,
            phasePnl,
            phaseTarget,
            firm.evaluationRules.consistency
          );
          if (phasePnl >= phaseTarget && daysInPhase >= evalMinDays && evalConsistency.passed) {
            if (activePhase === 'Fase 1' && phase2Target > 0) {
              currentPhase = 'Fase 2';
            } else {
              passedEval = true;
              currentPhase = 'Funded';
              feesPaidCumulativeUsd += activationFee;
            }
            phaseEquity = firm.accountSize;
            phaseHighWaterMark = firm.accountSize;
            daysInPhase = 0;
            phasePositiveDays = [];
            fundedSteps = [];
          }
        } else {
          const pendingFeeRefund = payoutsCount + 1 === refundAtPayoutNumber ? feeRefundAmount : 0;
          const totalFeeRefundIfPayoutToday = feeRefundReceivedUsd + pendingFeeRefund;
          const eligibility = evaluatePayoutEligibility(
            phaseEquity,
            fundedSteps,
            firm,
            arbitrageInputs.profitSplitPct,
            funded101Enabled ? undefined : fundedTarget,
            {
              brokerCumulativePnlUsd: brokerCumulativePnl,
              feesPaidCumulativeUsd,
              feeRefundUsd: totalFeeRefundIfPayoutToday,
              payoutsReceivedCumulativeUsd: payoutsReceivedTotalUsd,
              requireHedgeCoverage: requireHedgeCoverageForPayout,
              hedgeDuringFunded,
              effectiveFundedHedgeFactor: appliedHedgeFactor,
            }
          );
          if (eligibility.isEligible) {
            payoutsCount += 1;
            payoutsReceivedTotalUsd += eligibility.netTraderPayoutUsd;
            feeRefundReceivedUsd = totalFeeRefundIfPayoutToday;
            phaseEquity = eligibility.retainedBalanceUsd;
            status = 'Aprovado para Saque';
          } else if (
            requireHedgeCoverageForPayout &&
            eligibility.isContractuallyEligible &&
            !eligibility.coversHedgeAndFees &&
            (hedgeDuringFunded || eligibility.isSinglePayoutCappedBelowBreakEven) &&
            eligibility.postPayoutDrawdownRemainingUsd >= 50
          ) {
            payoutsCount += 1;
            payoutsReceivedTotalUsd += eligibility.netTraderPayoutUsd;
            feeRefundReceivedUsd = totalFeeRefundIfPayoutToday;
            phaseEquity = eligibility.retainedBalanceUsd;
            daysInPhase = 0;
            phasePositiveDays = [];
            fundedSteps = [];
          }
        }
      }

      let combinedNet =
        payoutsReceivedTotalUsd + feeRefundReceivedUsd + brokerCumulativePnl - feesPaidCumulativeUsd;
      if (status === 'Reprovado (Stop)' && !isFeeOnly) {
        combinedNet -= activeDdLimit;
      }

      finalNetUsd = roundCurrency(combinedNet);
      series.push(finalNetUsd);
    }

    if (series.length > longestDay) longestDay = series.length;

    results[r] = {
      id: r,
      status,
      stoppedInEval,
      stoppedInFunded,
      passedEval,
      finalNetUsd,
      daysTaken,
      maxBrokerOutlayUsd: roundCurrency(maxBrokerOutlayUsd),
      series,
    };
  }

  let payoutCount = 0;
  let stopInEvalCount = 0;
  let stopInFundedCount = 0;
  let incompleteCount = 0;
  let evalPassedCount = 0;
  let negativeOutcomeCount = 0;

  let sumNet = 0;
  let sumDays = 0;
  let sumOutlay = 0;
  let sumPayoutNet = 0;
  let sumStopNet = 0;

  const finalNets: number[] = new Array(numRuns);
  const outlays: number[] = new Array(numRuns);

  for (let i = 0; i < numRuns; i++) {
    const res = results[i];
    finalNets[i] = res.finalNetUsd;
    outlays[i] = res.maxBrokerOutlayUsd;
    sumNet += res.finalNetUsd;
    sumDays += res.daysTaken;
    sumOutlay += res.maxBrokerOutlayUsd;
    if (res.finalNetUsd < 0) negativeOutcomeCount++;
    if (res.passedEval) evalPassedCount++;
    if (res.status === 'Aprovado para Saque') {
      payoutCount++;
      sumPayoutNet += res.finalNetUsd;
    } else if (res.status === 'Reprovado (Stop)') {
      sumStopNet += res.finalNetUsd;
      if (res.stoppedInFunded) stopInFundedCount++;
      else stopInEvalCount++;
    } else {
      incompleteCount++;
    }
  }

  const sortedNets = [...finalNets].sort((a, b) => a - b);
  const sortedOutlays = [...outlays].sort((a, b) => a - b);

  const expectedNetUsd = roundCurrency(sumNet / numRuns);
  const medianNetUsd = roundCurrency(getQuantile(sortedNets, 0.5));
  const p10NetUsd = roundCurrency(getQuantile(sortedNets, 0.1));
  const p90NetUsd = roundCurrency(getQuantile(sortedNets, 0.9));
  const minNetUsd = roundCurrency(sortedNets[0] ?? 0);
  const maxNetUsd = roundCurrency(sortedNets[sortedNets.length - 1] ?? 0);
  const p95MaxBrokerOutlayUsd = roundCurrency(getQuantile(sortedOutlays, 0.95));

  const stopCount = stopInEvalCount + stopInFundedCount;
  const avgPayoutNetUsd = payoutCount > 0 ? roundCurrency(sumPayoutNet / payoutCount) : 0;
  const avgStopNetUsd = stopCount > 0 ? roundCurrency(sumStopNet / stopCount) : 0;

  const percentilesByDay: MonteCarloPercentilePoint[] = [];
  const dayValues = new Array<number>(numRuns);
  for (let d = 0; d < longestDay; d++) {
    for (let r = 0; r < numRuns; r++) {
      const s = results[r].series;
      dayValues[r] = d < s.length ? s[d] : s[s.length - 1] ?? results[r].finalNetUsd;
    }
    const sortedDay = [...dayValues].sort((a, b) => a - b);
    percentilesByDay.push({
      day: d + 1,
      p10: roundCurrency(getQuantile(sortedDay, 0.1)),
      p50: roundCurrency(getQuantile(sortedDay, 0.5)),
      p90: roundCurrency(getQuantile(sortedDay, 0.9)),
    });
  }

  const sortedResults = [...results].sort((a, b) => a.finalNetUsd - b.finalNetUsd);
  const sampleCount = Math.min(24, numRuns);
  const samplePaths: MonteCarloSamplePath[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx =
      sampleCount === 1
        ? 0
        : Math.round((i / (sampleCount - 1)) * (sortedResults.length - 1));
    const picked = sortedResults[idx];
    samplePaths.push({
      id: picked.id,
      outcome: picked.status,
      finalNetUsd: picked.finalNetUsd,
      points: picked.series,
    });
  }

  const binCount = 9;
  const span = maxNetUsd - minNetUsd;
  const histogram: MonteCarloHistogramBin[] = [];
  if (span < 1) {
    histogram.push({
      label: formatUsd(minNetUsd, true),
      minUsd: minNetUsd,
      maxUsd: maxNetUsd,
      count: numRuns,
      pct: 100,
    });
  } else {
    const step = span / binCount;
    const counts = new Array<number>(binCount).fill(0);
    for (let i = 0; i < numRuns; i++) {
      const val = finalNets[i];
      const rawBin = Math.floor((val - minNetUsd) / step);
      const binIdx = Math.max(0, Math.min(binCount - 1, rawBin));
      counts[binIdx] += 1;
    }
    for (let b = 0; b < binCount; b++) {
      const binMin = roundCurrency(minNetUsd + b * step);
      const binMax = roundCurrency(minNetUsd + (b + 1) * step);
      const mid = (binMin + binMax) / 2;
      histogram.push({
        label: `${mid >= 0 ? '+' : '-'}$${Math.round(Math.abs(mid))}`,
        minUsd: binMin,
        maxUsd: binMax,
        count: counts[b],
        pct: roundTo((counts[b] / numRuns) * 100, 2),
      });
    }
  }

  return {
    numRuns,
    seedUsed,
    evalPassRatePct: roundTo((evalPassedCount / numRuns) * 100, 2),
    payoutSuccessRatePct: roundTo((payoutCount / numRuns) * 100, 2),
    stopOutRatePct: roundTo((stopCount / numRuns) * 100, 2),
    stopInEvalCount,
    stopInFundedCount,
    payoutCount,
    incompleteCount,
    expectedNetUsd,
    medianNetUsd,
    p10NetUsd,
    p90NetUsd,
    minNetUsd,
    maxNetUsd,
    negativeOutcomeRatePct: roundTo((negativeOutcomeCount / numRuns) * 100, 2),
    avgDaysToFinish: roundTo(sumDays / numRuns, 2),
    avgMaxBrokerOutlayUsd: roundCurrency(sumOutlay / numRuns),
    p95MaxBrokerOutlayUsd,
    avgPayoutNetUsd,
    avgStopNetUsd,
    samplePaths,
    percentilesByDay,
    histogram,
  };
}
