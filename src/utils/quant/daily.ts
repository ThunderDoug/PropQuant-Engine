// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { validateFirmContract } from '../contractual.ts';
import { ContractIncompleteError } from './errors';
import { computePhaseDrawdownFloor, peakAfterPayout } from './drawdown';
import {
  allowsUncoveredPayout,
  evaluateConsistency,
  evaluatePayoutEligibility,
  getFundedContractMinDays,
  hasReachedPayoutLimit,
  type Funded101StageConfig,
} from './eligibility';
import { formatUsd, isFiniteNonNegative, roundCurrency, roundTo } from './format';
import { afterPayoutCycle, withStrikeWarnings } from './payoutCycle.ts';
import {
  assertNoInputIssues,
  operationalFundedPayoutTargetUsd,
  validateDailyInputs,
} from './inputValidation.ts';
import { chargedTradingLossUsd, consolidatedNetCashUsd } from './cashIdentity';
import type {
  AccountLifecycleState,
  ArbitrageInputs,
  DailyLossMethodology,
  DailyLossRule,
  DailySimulationStep,
  DailySimulationSummary,
  DailyTradeEntry,
  FundedMethod101Inputs,
  JourneyPhase,
  JourneyStatus,
  PayoutCycleHistory,
  PayoutEligibilityResult,
  PhaseTransitionEvent,
  PropFirmPreset,
  RandomSizingMode,
  SoftBreachEvent,
  StepPreviewOutputs,
} from '../../types/quant.ts';

/**
 * Limite diário vigente no dia. LucidScale: depois que o maior fechamento passa
 * do ponto de ativação, vale o maior entre o fixo e X% do lucro de pico.
 */
export function resolveDailyLossLimitUsd(
  rule: DailyLossRule,
  baseLimitUsd: number,
  peakProfitUsd: number
): number {
  const { scaling } = rule;
  if (!scaling || baseLimitUsd <= 0 || peakProfitUsd <= scaling.activationProfitUsd) {
    return baseLimitUsd;
  }
  return Math.max(baseLimitUsd, roundCurrency((peakProfitUsd * scaling.pctOfPeakProfit) / 100));
}

/**
 * Avaliação de daily-loss compartilhada entre `runDailySimulation` e
 * `runMonteCarloSimulation` (B-01/Q-01): mesma semântica hard/soft em ambos os
 * motores para eliminar deriva futura.
 *
 * - `hard` (ou ausente): primeira violação encerra a conta.
 * - `soft`: conta sobrevive e o estouro é contabilizado; só encerra ao atingir
 *   `maxOccurrences` dentro da janela `windowDays` (ex.: goat 3x em 30 dias).
 *   Sem `maxOccurrences` (ex.: blue-guardian) nunca reprova por daily loss.
 * A janela filtra por fase (eventos de eval não contam em funded e vice-versa).
 */
/**
 * Realistic daily-stop cap for the simulated account: once the daily limit or
 * remaining max-loss floor is touched, execution stops there. Cost/slippage
 * must be supplied in `netPnlUsd`/the configured execution-cost model.
 */
export function capDailyLossAtLimit(args: {
  netPnlUsd: number;
  dailyLossLimitUsd: number;
  remainingDrawdownUsd: number;
  worstDailyLossUsd: number;
}): number {
  const { netPnlUsd, dailyLossLimitUsd, remainingDrawdownUsd, worstDailyLossUsd } = args;
  const stopUsd = Math.min(dailyLossLimitUsd, remainingDrawdownUsd);
  if (!(dailyLossLimitUsd > 0) || !(remainingDrawdownUsd > 0) || worstDailyLossUsd > -stopUsd) {
    return netPnlUsd;
  }
  return roundCurrency(-stopUsd);
}

export function evaluateDailyBreach(args: {
  dayIndex: number;
  worstDailyLossUsd: number;
  rule: {
    dailyLossLimitUsd: number;
    breachMode?: 'hard' | 'soft';
    maxOccurrences: number | null;
    windowDays: number | null;
  };
  phase: JourneyPhase;
  softBreachEvents: SoftBreachEvent[];
}): { softBreachToday: boolean; isTerminalDailyBreach: boolean; violationReason: string | undefined } {
  const { dayIndex, worstDailyLossUsd, rule, phase, softBreachEvents } = args;
  if (!(rule.dailyLossLimitUsd > 0) || !(worstDailyLossUsd <= -rule.dailyLossLimitUsd)) {
    return { softBreachToday: false, isTerminalDailyBreach: false, violationReason: undefined };
  }
  if (rule.breachMode !== 'soft') {
    return {
      softBreachToday: false,
      isTerminalDailyBreach: true,
      violationReason: `Perda diária excedeu o limite de ${formatUsd(rule.dailyLossLimitUsd)}.`,
    };
  }
  softBreachEvents.push({ dayIndex, phase });
  const { maxOccurrences, windowDays } = rule;
  if (maxOccurrences !== null && windowDays !== null && windowDays > 0) {
    const inWindow = softBreachEvents.filter(
      (event) => event.phase === phase && event.dayIndex > dayIndex - windowDays
    );
    if (inWindow.length >= maxOccurrences) {
      return {
        softBreachToday: true,
        isTerminalDailyBreach: true,
        violationReason: `Daily loss soft breach ${inWindow.length}x em ${windowDays} dias (limite ${maxOccurrences}x) — conta encerrada.`,
      };
    }
  }
  return { softBreachToday: true, isTerminalDailyBreach: false, violationReason: undefined };
}


/**
 * Reconciliação FP × Stage H (3A) · pior perda do dia com sinal NEGATIVO,
 * conforme a METODOLOGIA contratual do daily loss (base de referência):
 *
 * - `balance_based`    → apenas a perda REALIZADA do dia (G3 Stage G);
 * - `equity_based`     → inclui a pior excursão intradiária (G3 Stage G);
 * - `max_balance_equity` → `equity_based` medida a partir da referência
 *   MAIOR(saldo, equity) da abertura: com floating negativo na abertura
 *   (`openingFloatingPnlUsd < 0`), o saldo excede a equity e a perda medida
 *   cresce exatamente em |floating| (referência = equity + max(0, −floating)).
 *   Sem floating informado ⇒ IDÊNTICO a `equity_based` (retrocompatível);
 * - `none`/`unknown`   → idêntico a `equity_based` (não chegam com limite > 0).
 *
 * Fronteira (tocar = breach) e reset/timezone NÃO mudam — continuam em
 * `evaluateDailyBreach`/`sessionCalendar`.
 */
export function computeWorstDailyLossUsd(args: {
  methodology: DailyLossMethodology;
  netMesaPnlUsd: number;
  intradayAdverseOffsetUsd?: number;
  openingFloatingPnlUsd?: number;
}): number {
  const { methodology, netMesaPnlUsd, intradayAdverseOffsetUsd, openingFloatingPnlUsd } = args;
  if (methodology === 'balance_based') return netMesaPnlUsd;
  const equityBasedWorst = Math.min(netMesaPnlUsd, -(intradayAdverseOffsetUsd ?? 0));
  if (methodology === 'max_balance_equity') {
    // referência = max(saldo, equity) = equity + max(0, −floating)
    const referenceShift = Math.max(0, -(openingFloatingPnlUsd ?? 0));
    return equityBasedWorst - referenceShift;
  }
  return equityBasedWorst;
}


/**
 * Pior equity intradiária compartilhada entre `runDailySimulation` e
 * `runMonteCarloSimulation` (B-02/Q-02): com adverse informado, mede a excursão
 * abaixo da equity de abertura; sem adverse, o pior ponto do dia é o fechamento
 * (perda do dia). Espelha exatamente o histórico do daily sim.
 */
export function computeIntradayWorstEquity(args: {
  openingEquityUsd: number;
  netMesaPnlUsd: number;
  intradayAdverseOffsetUsd?: number;
}): number {
  const { openingEquityUsd, netMesaPnlUsd, intradayAdverseOffsetUsd } = args;
  return intradayAdverseOffsetUsd && intradayAdverseOffsetUsd > 0
    ? roundCurrency(openingEquityUsd - intradayAdverseOffsetUsd)
    : openingEquityUsd + Math.min(0, netMesaPnlUsd);
}


/**
 * Violação de piso compartilhada entre `runDailySimulation` e
 * `runMonteCarloSimulation` (B-02/Q-02).
 *
 * - Fechamento (`nextEquity`) sempre é comparado ao piso do dia (inclui pico e
 *   fecho no `effectiveHwm`).
 * - Com `realTimeBreach` (piso EOD verificado em tempo real, ex.: MLL Topstep),
 *   a excursão intradiária é comparada ao piso do início do dia, que é o piso
 *   vigente durante a sessão.
 * - Sem `realTimeBreach`, a excursão intradiária só conta nas metodologias
 *   trailing intradiário, e a base de comparação é:
 *     - **sem adverse** → o piso do **início do dia** (`floorBeforeUsd`): sem
 *       amostra de dip, a abertura só pode violar um piso que já existia —
 *       comparar contra o piso elevado pelo próprio fecho produziria falso
 *       positivo em qualquer vitória ≥ drawdown (correção de bug latente);
 *     - **com adverse** → o piso do dia (`floorUsd`): o dip é observado e pode
 *       ter cruzado o piso elevado pelo pico intradiário.
 */
export function evaluateFloorBreach(args: {
  isIntradayMethodology: boolean;
  nextEquityUsd: number;
  floorUsd: number;
  floorBeforeUsd: number;
  intradayWorstEquityUsd: number;
  intradayAdverseOffsetUsd: number;
  realTimeBreach?: boolean;
}): boolean {
  const {
    isIntradayMethodology,
    nextEquityUsd,
    floorUsd,
    floorBeforeUsd,
    intradayWorstEquityUsd,
    intradayAdverseOffsetUsd,
    realTimeBreach,
  } = args;
  if (nextEquityUsd <= floorUsd) return true;
  if (!isIntradayMethodology) {
    return Boolean(realTimeBreach) && intradayWorstEquityUsd <= floorBeforeUsd;
  }
  const basisUsd = intradayAdverseOffsetUsd > 0 ? floorUsd : floorBeforeUsd;
  return intradayWorstEquityUsd <= basisUsd;
}


export function runDailySimulation(
  entries: DailyTradeEntry[],
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  hedgeDuringFunded = true,
  funded101?: Funded101StageConfig,
  protectDoubleLoss = true,
  requireHedgeCoverageForPayout = false,
  // R6 · paridade de custo de execução com o Monte Carlo (gate idêntico:
  // só há custo quando o hedge está ativo no dia e o modo ≠ fee_only).
  executionCostPerDayUsd = 0,
  // On Demand: ausente = desconhecido = saque bloqueado. Nunca há valor padrão.
  payoutCycleHistory?: PayoutCycleHistory
): DailySimulationSummary {
  const contractValidation = validateFirmContract(firm);
  if (!contractValidation.isCompleteForSimulation) {
    throw new ContractIncompleteError(contractValidation.missingCriticalFields);
  }
  // R3.7 · fail-closed: dias inventados (NaN, Infinity, negativo, tipo errado)
  // e parâmetros fora de faixa bloqueiam a simulação com erro por campo. Nada
  // é trazido para dentro da faixa em silêncio (`inputValidation.ts`).
  const { issues: inputIssues } = validateDailyInputs({
    entries,
    hedgeFactor,
    executionCostPerDayUsd,
    funded101,
    payoutCycleHistory,
    arbitrageInputs,
  });
  assertNoInputIssues(inputIssues);
  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  // Ausente-opcional herda o contrato (documentado); inválido foi rejeitado.
  const evalFeeUsd = roundCurrency(arbitrageInputs.evaluationFeeUsd ?? firm.evaluationFeeUsd);
  const activationFeeUsd = roundCurrency(arbitrageInputs.activationFeeUsd ?? firm.activationFeeUsd);

  const evalDdLimit = arbitrageInputs.drawdownUsd;
  const fundedDdContract = firm.fundedRules.maxDrawdown.amountUsd.value;
  const fundedDdLimit =
    typeof fundedDdContract === 'number' && Number.isFinite(fundedDdContract) && fundedDdContract > 0
      ? fundedDdContract
      : evalDdLimit;

  const phase1Target =
    (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd) > 0
      ? (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd)
      : arbitrageInputs.totalTargetUsd;
  const phase2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;

  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;
  const fundedMinQualifyingDays = getFundedContractMinDays(firm);
  // Piso CONTRATUAL (dias mínimos da conta) aplicado com divulgação na UI —
  // a simulação não inventa um alvo menor do que o contrato permite.
  const fundedMinDaysTarget =
    funded101?.enabled === true && funded101.activeDaysTarget !== undefined
      ? Math.max(fundedMinQualifyingDays, funded101.activeDaysTarget)
      : fundedMinQualifyingDays;
  // Em 10:1, elegibilidade é avaliada pelo PayoutEligibilityEngine (buffer,
  // dias qualificados, saque mínimo); fora dele, meta contratual com o piso
  // OPERACIONAL divulgado (R3.7).
  const fundedTargetUsd = operationalFundedPayoutTargetUsd(
    funded101?.enabled === true,
    arbitrageInputs.payoutGrossProfitUsd
  );

  const isInstant = firm.evaluationType === 'Instant' || (phase1Target <= 0 && phase2Target <= 0);
  let currentPhase: JourneyPhase = isInstant ? 'Funded' : 'Fase 1';
  let lifecycleState: AccountLifecycleState = isInstant ? 'funded_trading' : 'evaluation_phase_1';
  let status: JourneyStatus = 'Em Andamento';
  let phaseEquity = firm.accountSize;
  let phaseHighWaterMark = firm.accountSize;
  let phaseHighestCloseUsd = firm.accountSize;
  let daysInPhase = 0;
  let phasePositiveDays: number[] = [];
  let fundedPhaseSteps: Array<{ netMesaPnlUsd: number }> = [];
  let brokerCumulativePnl = 0;
  let executionCostTotalUsd = 0; // R6 · acumulado cobrado no período
  const refundAtPayoutNumber =
    firm.fundedRules.refundOnPayoutNumber?.value ?? (arbitrageInputs.refundOnFirstPayout ? 1 : null);
  const subscriptionCycles =
    Number.isFinite(arbitrageInputs.evaluationCycles ?? 1) && (arbitrageInputs.evaluationCycles ?? 1) >= 1
      ? Math.floor(arbitrageInputs.evaluationCycles ?? 1)
      : 1;
  const subscriptionFeeUsd = roundCurrency(
    (isFiniteNonNegative(arbitrageInputs.monthlySubscriptionUsd ?? 0)
      ? arbitrageInputs.monthlySubscriptionUsd ?? 0
      : 0) * (subscriptionCycles - 1)
  );
  let feesPaidCumulativeUsd = roundCurrency(
    evalFeeUsd + subscriptionFeeUsd + (isInstant ? activationFeeUsd : 0)
  );
  let payoutsCount = 0;
  let payoutsReceivedTotalUsd = 0;
  let payoutsGrossDebitedTotalUsd = 0;
  // A conta nasce nesta simulação: não existe ciclo anterior a declarar.
  let cycleHistory: PayoutCycleHistory = {
    ...payoutCycleHistory,
    bestDayBeforeCycleUsd: payoutCycleHistory?.bestDayBeforeCycleUsd ?? 0,
  };
  let feeRefundReceivedUsd = 0;
  let failureReason: string | undefined;
  let payoutEligibility: PayoutEligibilityResult | null = null;
  // Dynamic F actually applied on the most recent Funded day — reused by the
  // post-loop eligibility recompute so both always see the same hedge factor.
  let lastFundedAppliedHedgeFactor: number | null = null;
  const transitions: PhaseTransitionEvent[] = [];

  const getActiveRulesForPhase = (phase: JourneyPhase) => {
    if (phase === 'Funded') {
      return {
        ddLimit: fundedDdLimit,
        ddRule: firm.fundedRules.maxDrawdown,
        dailyLossLimit: firm.fundedRules.dailyLossLimit.amountUsd.value ?? 0,
        dailyLossRule: firm.fundedRules.dailyLossLimit,
        consistencyRule: firm.fundedRules.consistency,
        minDays: fundedMinDaysTarget,
        targetUsd: fundedTargetUsd,
      };
    }
    return {
      ddLimit: evalDdLimit,
      ddRule: firm.evaluationRules.maxDrawdown,
      dailyLossLimit: firm.evaluationRules.dailyLossLimit.amountUsd.value ?? 0,
      dailyLossRule: firm.evaluationRules.dailyLossLimit,
      consistencyRule: firm.evaluationRules.consistency,
      minDays: evalMinDays,
      targetUsd: phase === 'Fase 1' ? phase1Target : phase2Target,
    };
  };

  const steps: DailySimulationStep[] = [];
  const softBreachEvents: SoftBreachEvent[] = [];

  for (let i = 0; i < entries.length; i++) {
    if (status !== 'Em Andamento') break;

    const entry = entries[i];
    cycleHistory = withStrikeWarnings(cycleHistory, entry.strikeWarningsToDate);
    const activePhase = currentPhase;
    const phaseRules = getActiveRulesForPhase(activePhase);
    const activeRules = {
      ...phaseRules,
      dailyLossLimit: resolveDailyLossLimitUsd(
        phaseRules.dailyLossRule,
        phaseRules.dailyLossLimit,
        phaseHighWaterMark - firm.accountSize
      ),
    };
    const isHedgeActiveToday = activePhase !== 'Funded' || hedgeDuringFunded;

    const hasPaidOut = activePhase === 'Funded' && payoutsCount > 0;
    const floorBefore = computePhaseDrawdownFloor(
      firm.accountSize,
      activeRules.ddLimit,
      activeRules.ddRule,
      phaseHighWaterMark,
      hasPaidOut,
      phaseHighestCloseUsd
    );
    const remainingToFloorBefore = Math.max(1, roundCurrency(phaseEquity - floorBefore));
    const effectiveLiquidationLoss =
      activeRules.dailyLossLimit > 0
        ? Math.min(remainingToFloorBefore, activeRules.dailyLossLimit)
        : remainingToFloorBefore;

    const isFunded101Step = activePhase === 'Funded' && Boolean(funded101?.enabled);
    const slRiskDenominator =
      isFunded101Step && funded101?.stopMaxUsd && funded101.stopMaxUsd > 0
        ? Math.min(effectiveLiquidationLoss, Math.max(50, funded101.stopMaxUsd))
        : effectiveLiquidationLoss;

    let appliedHedgeFactor = 0;
    if (isHedgeActiveToday) {
      if (protectDoubleLoss) {
        // Cobre integralmente: perda do stop (activeDdLimit em include_dd) + taxas + L_adic - hedge ganho - saques já recebidos
        const projectedLossOnStop = isFeeOnly ? 0 : activeRules.ddLimit;
        // R7 · alinhado ao R1 §5 (mesmo clamp do MonteCarlo): perdas já
        // realizadas do hedge (brokerCum < 0) NÃO são re-alavancadas; ganhos
        // já realizados reduzem a exposição pendente. Antes o daily usava
        // brokerCum BRUTO — divergência econômica com o MC (R6-T6) e artefato
        // de alavancagem crescente que o R1 declarou defeito.
        const realizedBrokerPnl = Math.max(brokerCumulativePnl, 0);
        const neededBrokerGain =
          projectedLossOnStop +
          feesPaidCumulativeUsd +
          arbitrageInputs.additionalProfitUsd -
          realizedBrokerPnl -
          payoutsReceivedTotalUsd -
          feeRefundReceivedUsd;
        appliedHedgeFactor = roundTo(Math.max(0, neededBrokerGain / slRiskDenominator), 6);
      } else {
        appliedHedgeFactor = hedgeFactor;
      }
    }
    if (activePhase === 'Funded') {
      lastFundedAppliedHedgeFactor = appliedHedgeFactor;
    }

    const commissionAndFeesUsd = isFiniteNonNegative(entry.commissionAndFeesUsd ?? 0)
      ? roundCurrency(entry.commissionAndFeesUsd ?? 0)
      : 0;
    let netMesaPnlUsd = roundCurrency(entry.mesaPnlUsd - commissionAndFeesUsd);
    const observedWorstDailyLoss = computeWorstDailyLossUsd({
      methodology: activeRules.dailyLossRule.methodology,
      netMesaPnlUsd,
      intradayAdverseOffsetUsd: entry.intradayAdverseOffsetUsd,
      openingFloatingPnlUsd: entry.openingFloatingPnlUsd,
    });
    netMesaPnlUsd = capDailyLossAtLimit({
      netPnlUsd: netMesaPnlUsd,
      dailyLossLimitUsd: activeRules.dailyLossLimit,
      remainingDrawdownUsd: remainingToFloorBefore,
      worstDailyLossUsd: observedWorstDailyLoss,
    });

    // O hedge espelha o P&L líquido operado na mesa. Em dias de perda, o TP do hedge na corretora
    // executa no limite máximo de stop/liquidação da mesa (slRiskDenominator), evitando lucro fantasma
    // quando o valor digitado excede o limite de perda diária ou drawdown contratual.
    const mirroredMesaPnlForBroker =
      netMesaPnlUsd < 0 ? -Math.min(-netMesaPnlUsd, slRiskDenominator) : netMesaPnlUsd;
    const brokerDailyPnl = isHedgeActiveToday
      ? roundCurrency(-mirroredMesaPnlForBroker * appliedHedgeFactor)
      : 0;
    // R6 · custo de execução do espelho — MESMO gate do MonteCarlo (L557-561):
    // executionCostPerDayUsd > 0 && isHedgeActiveToday && !isFeeOnly.
    const hedgeExecutionCostUsd =
      executionCostPerDayUsd > 0 && isHedgeActiveToday && !isFeeOnly
        ? executionCostPerDayUsd
        : 0;
    executionCostTotalUsd = roundCurrency(executionCostTotalUsd + hedgeExecutionCostUsd);
    brokerCumulativePnl = roundCurrency(
      brokerCumulativePnl + brokerDailyPnl - hedgeExecutionCostUsd,
    );

    daysInPhase += 1;

    // Drawdown cronológico: considera Trailing Intradiário (pico flutuante) e MAE intradiária opcional
    const isIntradayDd =
      activeRules.ddRule.methodology === 'trailing_intraday' ||
      activeRules.ddRule.methodology === 'trailing_intraday_locked';
    const isTrailingEod =
      activeRules.ddRule.methodology === 'trailing_eod' ||
      activeRules.ddRule.methodology === 'trailing_eod_locked';

    let effectiveHwm = phaseHighWaterMark;
    if (isIntradayDd && entry.intradayPeakOffsetUsd > 0) {
      effectiveHwm = Math.max(effectiveHwm, roundCurrency(phaseEquity + entry.intradayPeakOffsetUsd));
    }

    const intradayWorstEquity = computeIntradayWorstEquity({
      openingEquityUsd: phaseEquity,
      netMesaPnlUsd,
      intradayAdverseOffsetUsd: entry.intradayAdverseOffsetUsd,
    });

    const nextEquity = roundCurrency(phaseEquity + netMesaPnlUsd);
    if (isTrailingEod || isIntradayDd) {
      effectiveHwm = Math.max(effectiveHwm, nextEquity);
    }

    const floorUsd = computePhaseDrawdownFloor(
      firm.accountSize,
      activeRules.ddLimit,
      activeRules.ddRule,
      effectiveHwm,
      hasPaidOut,
      phaseHighestCloseUsd // o fechamento de hoje só aciona a trava a partir de amanhã
    );
    const drawdownRemaining = roundCurrency(Math.max(0, nextEquity - floorUsd));
    const phasePnl = roundCurrency(nextEquity - firm.accountSize);

    if (netMesaPnlUsd > 0) {
      phasePositiveDays.push(netMesaPnlUsd);
    }
    if (activePhase === 'Funded') {
      fundedPhaseSteps.push({ netMesaPnlUsd });
    }

    let violationReason: string | undefined;
    let softBreachToday = false;
    const dailyRule = activeRules.dailyLossRule;
    // Stage G (G3) + reconciliação FP×Stage H (3A) · a METODOLOGIA define a
    // base do DLL — fórmula única em `computeWorstDailyLossUsd` (compartilhada
    // com o Monte Carlo): `balance_based` só perda realizada; `equity_based`
    // inclui a excursão adversa; `max_balance_equity` mede a partir de
    // max(saldo, equity) da abertura (floating informado na entry).
    const worstDailyLoss = computeWorstDailyLossUsd({
      methodology: dailyRule.methodology,
      netMesaPnlUsd,
      intradayAdverseOffsetUsd: entry.intradayAdverseOffsetUsd,
      openingFloatingPnlUsd: entry.openingFloatingPnlUsd,
    });
    const dailyBreach = evaluateDailyBreach({
      dayIndex: i + 1,
      worstDailyLossUsd: worstDailyLoss,
      rule: {
        dailyLossLimitUsd: activeRules.dailyLossLimit,
        breachMode: dailyRule.breachMode,
        maxOccurrences: dailyRule.softBreach?.maxOccurrences ?? null,
        windowDays: dailyRule.softBreach?.windowDays ?? null,
      },
      phase: activePhase,
      softBreachEvents,
    });
    softBreachToday = dailyBreach.softBreachToday;
    violationReason = dailyBreach.violationReason;
    if (
      !violationReason &&
      evaluateFloorBreach({
        isIntradayMethodology: isIntradayDd,
        nextEquityUsd: nextEquity,
        floorUsd,
        floorBeforeUsd: floorBefore,
        intradayWorstEquityUsd: intradayWorstEquity,
        intradayAdverseOffsetUsd: entry.intradayAdverseOffsetUsd ?? 0,
        realTimeBreach: activeRules.ddRule.realTimeBreach,
      })
    ) {
      violationReason =
        isIntradayDd && entry.intradayPeakOffsetUsd > 0
          ? `Trailing Intradiário violado após pico intradiário elevar o piso para ${formatUsd(floorUsd)}.`
          : `Drawdown máximo atingido (piso ${formatUsd(floorUsd)}).`;
    }

    let phaseAdvancedTo: JourneyPhase | undefined;
    let stepPayoutExecutedUsd: number | undefined;
    let stepPayoutGrossDebitUsd: number | undefined;
    let stepPayoutNumber: number | undefined;
    let stepLifecycleState: AccountLifecycleState = lifecycleState;

    if (violationReason) {
      status = 'Reprovado (Stop)';
      transitions.push({
        dayIndex: i + 1,
        from: lifecycleState,
        to: 'account_breached',
        reason: violationReason,
        preconditionsMet: true,
      });
      lifecycleState = 'account_breached';
      stepLifecycleState = 'account_breached';
      failureReason = violationReason;
      phaseEquity = nextEquity;
      phaseHighWaterMark = effectiveHwm;
    } else {
      phaseEquity = nextEquity;
      phaseHighWaterMark = effectiveHwm;
      phaseHighestCloseUsd = Math.max(phaseHighestCloseUsd, nextEquity);

      if (activePhase === 'Fase 1' || activePhase === 'Fase 2') {
        const metTarget = phasePnl >= activeRules.targetUsd;
        const metMinDays = daysInPhase >= activeRules.minDays;
        const evalConsistency = evaluateConsistency(
          phasePositiveDays,
          phasePnl,
          activeRules.targetUsd,
          activeRules.consistencyRule
        );

        if (metTarget && metMinDays && evalConsistency.passed) {
          if (activePhase === 'Fase 1' && phase2Target > 0) {
            phaseAdvancedTo = 'Fase 2';
            transitions.push({
              dayIndex: i + 1,
              from: lifecycleState,
              to: 'evaluation_phase_2',
              reason: 'Meta e consistência da Fase 1 concluídas.',
              preconditionsMet: true,
            });
            lifecycleState = 'evaluation_phase_2';
            currentPhase = 'Fase 2';
          } else {
            phaseAdvancedTo = 'Funded';
            transitions.push(
              {
                dayIndex: i + 1,
                from: lifecycleState,
                to: 'evaluation_completed',
                reason: 'Avaliação aprovada integralmente.',
                preconditionsMet: true,
              },
              {
                dayIndex: i + 1,
                from: 'evaluation_completed',
                to: 'funded_activation',
                reason:
                  activationFeeUsd > 0
                    ? `Taxa de ativação Funded aplicada (${formatUsd(activationFeeUsd)}).`
                    : 'Ativação da conta Funded sem taxa adicional.',
                preconditionsMet: true,
              },
              {
                dayIndex: i + 1,
                from: 'funded_activation',
                to: 'funded_trading',
                reason: 'Conta Funded iniciada.',
                preconditionsMet: true,
              }
            );
            feesPaidCumulativeUsd = roundCurrency(feesPaidCumulativeUsd + activationFeeUsd);
            lifecycleState = 'funded_trading';
            currentPhase = 'Funded';
          }
          stepLifecycleState = lifecycleState;
          phaseEquity = firm.accountSize;
          phaseHighWaterMark = firm.accountSize;
          phaseHighestCloseUsd = firm.accountSize;
          daysInPhase = 0;
          phasePositiveDays = [];
          fundedPhaseSteps = [];
        }
      } else {
        // Em Funded: usa exclusivamente o PayoutEligibilityEngine (nunca aprova apenas por dias corridos!)
        const pendingFeeRefund =
          refundAtPayoutNumber === payoutsCount + 1 ? evalFeeUsd : 0;
        const totalFeeRefundIfPayoutToday = roundCurrency(feeRefundReceivedUsd + pendingFeeRefund);
        const eligibility = evaluatePayoutEligibility(
          phaseEquity,
          fundedPhaseSteps,
          firm,
          arbitrageInputs.profitSplitPct,
          funded101?.enabled ? undefined : fundedTargetUsd,
          {
            brokerCumulativePnlUsd: brokerCumulativePnl,
            feesPaidCumulativeUsd,
            feeRefundUsd: totalFeeRefundIfPayoutToday,
            payoutsReceivedCumulativeUsd: payoutsReceivedTotalUsd,
            payoutsCompletedCount: payoutsCount,
            payoutsGrossDebitedCumulativeUsd: payoutsGrossDebitedTotalUsd,
            requireHedgeCoverage: requireHedgeCoverageForPayout,
            hedgeDuringFunded,
            effectiveFundedHedgeFactor: appliedHedgeFactor,
            minActiveDaysOverride: funded101?.enabled ? fundedMinDaysTarget : undefined,
            highWaterMarkUsd: phaseHighWaterMark,
            highestCloseUsd: phaseHighestCloseUsd,
            payoutCycleStrikeWarnings: cycleHistory.strikeWarnings,
            payoutCycleBestDayBeforeCycleUsd: cycleHistory.bestDayBeforeCycleUsd,
          }
        );
        payoutEligibility = eligibility;

        if (eligibility.isEligible) {
          payoutsCount += 1;
          payoutsReceivedTotalUsd = roundCurrency(
            payoutsReceivedTotalUsd + eligibility.netTraderPayoutUsd
          );
          feeRefundReceivedUsd = totalFeeRefundIfPayoutToday;
          stepPayoutExecutedUsd = eligibility.netTraderPayoutUsd;
          stepPayoutGrossDebitUsd = eligibility.grossEligibleWithdrawalUsd;
          payoutsGrossDebitedTotalUsd = roundCurrency(
            payoutsGrossDebitedTotalUsd + eligibility.grossEligibleWithdrawalUsd
          );
          stepPayoutNumber = payoutsCount;
          phaseEquity = eligibility.retainedBalanceUsd;
          phaseHighWaterMark = peakAfterPayout(firm.accountSize, activeRules.ddRule, phaseHighWaterMark);
          status = 'Aprovado para Saque';
          transitions.push({
            dayIndex: i + 1,
            from: lifecycleState,
            to: 'payout_eligible',
            reason: `Saque #${payoutsCount} liberado (${formatUsd(eligibility.netTraderPayoutUsd)} líquido após split ${eligibility.profitSplitPct}%).`,
            preconditionsMet: true,
          });
          lifecycleState = 'payout_eligible';
          stepLifecycleState = 'payout_eligible';
          // O último saque publicado encerra a conta simulada; uma eventual
          // conta Live é outra fase e não é fabricada pelo motor.
          if (hasReachedPayoutLimit(firm, payoutsCount, payoutsGrossDebitedTotalUsd)) {
            status = 'Limite de Saques Atingido';
            lifecycleState = 'payout_approved';
            stepLifecycleState = 'payout_approved';
          }
          // Stage G (G5) · SUSPEITA INVESTIGADA E DESCARTADA: o ciclo NÃO
          // precisa de reset aqui — 'Aprovado para Saque' é terminal neste
          // motor determinístico (o loop quebra na linha 250) e a jornada
          // multi-payout vive no MC (monteCarlo.ts lifecycle), que já rearma
          // dias/consistência/janela em cada payout (704-710). Paridade
          // verificada nos testes stageG.
        } else if (
          allowsUncoveredPayout(eligibility, requireHedgeCoverageForPayout, hedgeDuringFunded)
        ) {
          // Executa saque intermediário do ciclo atual para abater o custo do hedge (reduzindo F no ciclo seguinte)
          // e mantém a conta Funded operando até o saldo consolidado ficar estritamente positivo (> $0).
          payoutsCount += 1;
          payoutsReceivedTotalUsd = roundCurrency(
            payoutsReceivedTotalUsd + eligibility.netTraderPayoutUsd
          );
          feeRefundReceivedUsd = totalFeeRefundIfPayoutToday;
          stepPayoutExecutedUsd = eligibility.netTraderPayoutUsd;
          stepPayoutGrossDebitUsd = eligibility.grossEligibleWithdrawalUsd;
          payoutsGrossDebitedTotalUsd = roundCurrency(
            payoutsGrossDebitedTotalUsd + eligibility.grossEligibleWithdrawalUsd
          );
          stepPayoutNumber = payoutsCount;
          phaseEquity = eligibility.retainedBalanceUsd;
          phaseHighWaterMark = peakAfterPayout(firm.accountSize, activeRules.ddRule, phaseHighWaterMark);
          daysInPhase = 0;
          phasePositiveDays = [];
          cycleHistory = afterPayoutCycle(cycleHistory, fundedPhaseSteps.map((s) => s.netMesaPnlUsd));
          fundedPhaseSteps = [];
          transitions.push(
            {
              dayIndex: i + 1,
              from: lifecycleState,
              to: 'payout_approved',
              reason: `Saque #${payoutsCount} executado (${formatUsd(eligibility.netTraderPayoutUsd)} líquido); consolidado em ${formatUsd(eligibility.projectedConsolidatedNetUsd, true)} — segue para ciclo #${payoutsCount + 1}.`,
              preconditionsMet: true,
            },
            {
              dayIndex: i + 1,
              from: 'payout_approved',
              to: 'funded_trading',
              reason: `Ciclo #${payoutsCount + 1} iniciado com saldo retido de ${formatUsd(phaseEquity)}.`,
              preconditionsMet: true,
            }
          );
          lifecycleState = 'funded_trading';
          stepLifecycleState = 'payout_approved';
          if (hasReachedPayoutLimit(firm, payoutsCount, payoutsGrossDebitedTotalUsd)) {
            status = 'Limite de Saques Atingido';
            lifecycleState = 'payout_approved';
            stepLifecycleState = 'payout_approved';
          }
        }
      }
    }

    // Fluxo de caixa líquido consolidado até o final deste dia — mesma
    // identidade do MC (R3.6, utils/quant/cashIdentity.ts).
    //
    // Este motor não tem encerramento causado por saque: a rota elegível é
    // terminal ('Aprovado para Saque') e a rota sem cobertura só é permitida
    // com sala ≥ US$ 50 acima do piso (allowsUncoveredPayout), seguindo a
    // operar. Logo todo stop aqui é perda de trading e paga o drawdown.
    const combinedNetCashflowUsd = consolidatedNetCashUsd({
      netPayoutReceiptsUsd: payoutsReceivedTotalUsd,
      feeRefundUsd: feeRefundReceivedUsd,
      feesPaidUsd: feesPaidCumulativeUsd,
      hedgeMirrorPnlUsd: brokerCumulativePnl,
      tradingLossChargeUsd: chargedTradingLossUsd({
        isStop: status === 'Reprovado (Stop)',
        payoutInducedClosure: false,
        feeOnlyHedge: isFeeOnly,
        drawdownLimitUsd: activeRules.ddLimit,
      }),
    });

    steps.push({
      dayIndex: i + 1,
      entryId: entry.id,
      phase: activePhase,
      lifecycleState: stepLifecycleState,
      mesaPnlUsd: entry.mesaPnlUsd,
      commissionAndFeesUsd,
      netMesaPnlUsd,
      intradayPeakOffsetUsd: entry.intradayPeakOffsetUsd,
      intradayAdverseOffsetUsd: entry.intradayAdverseOffsetUsd ?? 0,
      mesaPhaseEquityUsd: nextEquity,
      mesaPhasePnlUsd: phasePnl,
      drawdownFloorUsd: floorUsd,
      drawdownRemainingUsd: drawdownRemaining,
      brokerDailyPnlUsd: brokerDailyPnl,
      brokerCumulativePnlUsd: brokerCumulativePnl,
      appliedHedgeFactor,
      feesPaidCumulativeUsd,
      combinedNetCashflowUsd,
      phaseAdvancedTo,
      payoutExecutedUsd: stepPayoutExecutedUsd,
      payoutGrossDebitUsd: stepPayoutGrossDebitUsd,
      payoutNumber: stepPayoutNumber,
      violationReason,
      softDailyBreach: softBreachToday,
      note: entry.note,
    });
  }

  const lastStep = steps[steps.length - 1];
  const currentPhaseRules = getActiveRulesForPhase(currentPhase);
  const currentPhasePnlUsd =
    status === 'Em Andamento' && lastStep?.phaseAdvancedTo
      ? 0
      : roundCurrency(phaseEquity - firm.accountSize);

  if (currentPhase === 'Funded' && (!payoutEligibility || lastStep?.payoutExecutedUsd !== undefined)) {
    const pendingFeeRefund =
      refundAtPayoutNumber === payoutsCount + 1 ? evalFeeUsd : 0;
    const totalFeeRefundIfPayoutToday = roundCurrency(feeRefundReceivedUsd + pendingFeeRefund);
    if (status !== 'Aprovado para Saque') {
      payoutEligibility = evaluatePayoutEligibility(
        phaseEquity,
        fundedPhaseSteps,
        firm,
        arbitrageInputs.profitSplitPct,
        funded101?.enabled ? undefined : fundedTargetUsd,
        {
          brokerCumulativePnlUsd: brokerCumulativePnl,
          feesPaidCumulativeUsd,
          feeRefundUsd: totalFeeRefundIfPayoutToday,
          payoutsReceivedCumulativeUsd: payoutsReceivedTotalUsd,
          payoutsCompletedCount: payoutsCount,
          payoutsGrossDebitedCumulativeUsd: payoutsGrossDebitedTotalUsd,
          requireHedgeCoverage: requireHedgeCoverageForPayout,
          hedgeDuringFunded,
          effectiveFundedHedgeFactor:
            lastFundedAppliedHedgeFactor ?? (hedgeDuringFunded ? hedgeFactor : 0),
          minActiveDaysOverride: funded101?.enabled ? fundedMinDaysTarget : undefined,
          highWaterMarkUsd: phaseHighWaterMark,
          highestCloseUsd: phaseHighestCloseUsd,
          payoutCycleStrikeWarnings: cycleHistory.strikeWarnings,
          payoutCycleBestDayBeforeCycleUsd: cycleHistory.bestDayBeforeCycleUsd,
        }
      );
    }
  }

  const consistencyEval = evaluateConsistency(
    phasePositiveDays,
    currentPhasePnlUsd,
    currentPhaseRules.targetUsd,
    currentPhaseRules.consistencyRule
  );

  // Mesma identidade do laço diário, aplicada ao desfecho final: a perda de
  // trading cobrada é a da fase que efetivamente rompeu.
  const finalNetOutcomeUsd = consolidatedNetCashUsd({
    netPayoutReceiptsUsd: payoutsReceivedTotalUsd,
    feeRefundUsd: feeRefundReceivedUsd,
    feesPaidUsd: feesPaidCumulativeUsd,
    hedgeMirrorPnlUsd: brokerCumulativePnl,
    tradingLossChargeUsd: chargedTradingLossUsd({
      isStop: status === 'Reprovado (Stop)',
      payoutInducedClosure: false,
      feeOnlyHedge: isFeeOnly,
      drawdownLimitUsd: getActiveRulesForPhase(lastStep?.phase ?? currentPhase).ddLimit,
    }),
  });

  return {
    status,
    lifecycleState,
    currentPhase,
    steps,
    transitions,
    totalDays: steps.length,
    daysInCurrentPhase: daysInPhase,
    minTradingDaysRequired: currentPhaseRules.minDays,
    currentPhasePnlUsd,
    currentPhaseTargetUsd: currentPhaseRules.targetUsd,
    consistencyRatioPct: consistencyEval.ratioPct,
    consistencyLimitPct: consistencyEval.limitPct,
    consistencyMethodology: currentPhaseRules.consistencyRule.methodology,
    consistencyViolated: consistencyEval.violated,
    feesPaidTotalUsd: feesPaidCumulativeUsd,
    brokerCumulativePnlUsd: brokerCumulativePnl,
    executionCostPerDayUsd,
    executionCostTotalUsd,
    payoutsCount,
    payoutsReceivedTotalUsd,
    payoutsGrossDebitedTotalUsd,
    endingTradingEquityUsd: phaseEquity,
    payoutReceiptAssumption: 'assumed_paid_on_eligibility',
    cashAccountingDisclosure: 'Net trader receipts are assumed paid on eligibility, not observed transfers. The account debits the gross withdrawal corresponding to net payout after split and transfer fee. Trading account equity/P&L is separate from external cash; unconfigured costs are excluded.',
    finalNetOutcomeUsd,
    payoutEligibility,
    contractValidation,
    softBreachEvents,
    failureReason,
  };
}


export function calculateStepPreview(
  summary: DailySimulationSummary,
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  sizingMode: RandomSizingMode,
  rewardToRisk: number,
  daysDivisor: number,
  desiredRiskUsd: number,
  funded101Enabled: boolean,
  funded101Inputs: FundedMethod101Inputs
): StepPreviewOutputs {
  const safeDivisor = Math.max(1, Math.round(daysDivisor));
  const safeRr = Math.max(0.1, rewardToRisk);
  const drawdownUsd =
    summary.currentPhase === 'Funded'
      ? (firm.fundedRules.maxDrawdown.amountUsd.value ?? arbitrageInputs.drawdownUsd)
      : arbitrageInputs.drawdownUsd;

  const targetPreview =
    summary.currentPhase === 'Funded'
      ? Math.max(100, arbitrageInputs.payoutGrossProfitUsd)
      : summary.currentPhase === 'Fase 2' && firm.phase2TargetUsd > 0
      ? firm.phase2TargetUsd
      : firm.phase1TargetUsd > 0
      ? firm.phase1TargetUsd
      : Math.max(100, arbitrageInputs.totalTargetUsd);

  const isFunded101Active = summary.currentPhase === 'Funded' && funded101Enabled;

  const tpUsd = isFunded101Active
    ? Math.round(funded101Inputs.shortTargetUsd)
    : sizingMode === 'dd_max_rr'
    ? Math.round(drawdownUsd * safeRr)
    : sizingMode === 'fixed_risk'
    ? Math.round(desiredRiskUsd * safeRr)
    : Math.round(targetPreview / safeDivisor);

  const slUsd = isFunded101Active
    ? Math.round(funded101Inputs.remainingDrawdownUsd)
    : sizingMode === 'meta_dias_rr'
    ? Math.round(tpUsd / safeRr)
    : sizingMode === 'fixed_risk'
    ? Math.round(desiredRiskUsd)
    : Math.round(drawdownUsd);

  const effectiveRr = slUsd > 0 ? roundTo(tpUsd / slUsd, 2) : 0;

  const phaseLabel = isFunded101Active
    ? 'Funded 1:10'
    : summary.currentPhase === 'Funded'
    ? 'Funded · 10:1 Desligado'
    : summary.currentPhase;

  return {
    phaseLabel,
    tpUsd,
    slUsd,
    effectiveRr,
    isFunded101Active,
  };
}
