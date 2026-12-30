// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { computePhaseDrawdownFloor, peakAfterPayout } from './drawdown';
import { formatUsd, roundCurrency, roundTo } from './format';
import { FUNDING_PIPS_PAYOUT_CYCLES } from '../../data/fundingPipsPayoutCycles.ts';
import { evaluatePayoutCycle } from './payoutCycle.ts';
import { assertFiniteNumber, assertObject, validateFirmNumericInputs } from './validation.ts';

import type {
  ConsistencyRule,
  PayoutEligibilityResult,
  PayoutHedgeContext,
  PropFirmPreset,
  WithdrawalPctBase,
} from '../../types/quant.ts';

export interface ConsistencyEvaluation {
  ratioPct: number | null;
  limitPct: number | null;
  passed: boolean;
  violated: boolean;
}


export function evaluateConsistency(
  positiveDays: number[],
  netPhaseProfit: number,
  phaseTarget: number,
  rule: ConsistencyRule
): ConsistencyEvaluation {
  if (rule.methodology === 'none') {
    return {
      ratioPct: null,
      limitPct: null,
      passed: true,
      violated: false,
    };
  }

  const limitPct = rule.pct.value;

  if (
    rule.methodology === 'unknown' ||
    rule.pct.status === 'missing' ||
    limitPct === null ||
    !Number.isFinite(limitPct)
  ) {
    return {
      ratioPct: null,
      limitPct: limitPct !== null && Number.isFinite(limitPct) ? limitPct : null,
      passed: false,
      violated: false,
    };
  }

  const positives = positiveDays.filter((value) => Number.isFinite(value) && value > 0);
  const maxDay = positives.length > 0 ? Math.max(...positives) : 0;
  let ratioPct: number | null = null;

  if (rule.methodology === 'best_day_over_gross_positive') {
    const totalPos = positives.reduce((acc, v) => acc + v, 0);
    ratioPct = totalPos > 0 ? roundTo((maxDay / totalPos) * 100, 2) : null;
  } else if (rule.methodology === 'best_day_over_net_profit') {
    // Fail-closed: without a positive net profit the ratio is undefined and can
    // never certify compliance (previously returned a magic 100%).
    ratioPct = netPhaseProfit > 0 ? roundTo((maxDay / netPhaseProfit) * 100, 2) : null;
  } else if (rule.methodology === 'best_day_over_target') {
    const denom = phaseTarget > 0 ? phaseTarget : Math.max(netPhaseProfit, 1);
    ratioPct = positives.length > 0 ? roundTo((maxDay / denom) * 100, 2) : null;
  }

  // Apex says "50% or more" is a violation; UProfit's historical wording is
  // "must not exceed 30%". Keep the existing inclusive default and make the
  // strict boundary explicit on the rule rather than changing every firm.
  const violated =
    ratioPct !== null &&
    (rule.limitComparison === 'must_be_below'
      ? ratioPct >= limitPct - 1e-6
      : ratioPct > limitPct + 1e-6);
  const passed = ratioPct !== null && !violated;

  return {
    ratioPct,
    limitPct,
    passed,
    violated,
  };
}


/** Ciclo de saque em pregões: dias corridos viram 5 pregões por semana. */
export function getPayoutCycleTradingDays(firm: PropFirmPreset): number | null {
  if (firm.firmId === 'funding-pips') {
    const profile = FUNDING_PIPS_PAYOUT_CYCLES.find((candidate) => candidate.id === firm.fundedRules.payoutCycleProfileId);
    if (!profile) return null;
    // 0 explicitly represents an On Demand profile with no fixed waiting timer;
    // its separate qualification/consistency rules remain enforced by the evaluator.
    if (profile.cycle.waitingDays === null) return 0;
    return profile.cycle.waitingDays;
  }
  const { payoutCycleDays, payoutCycleUnit } = firm.fundedRules;
  const days = payoutCycleDays.value;
  if (days === null || payoutCycleUnit !== 'calendar_days') return days;
  return Math.ceil((days * 5) / 7);
}

/** Teto do próximo saque; `null` = nenhum teto publicado (não é garantia). */
export function getPayoutCapUsd(firm: PropFirmPreset, payoutsCompleted: number): number | null {
  const next = payoutsCompleted + 1;
  const tier = (firm.fundedRules.payoutCapSchedule ?? [])
    .filter((t) => t.fromPayout <= next)
    .sort((a, b) => b.fromPayout - a.fromPayout)[0];
  return (tier?.capUsd ?? firm.fundedRules.maxPayoutUsd).value;
}

/** Percentual máximo do próximo saque; `null` = sem limite percentual publicado. */
export function getWithdrawalPct(firm: PropFirmPreset, payoutsCompleted: number): number | null {
  const next = payoutsCompleted + 1;
  const tier = (firm.fundedRules.withdrawalPctSchedule ?? [])
    .filter((t) => t.fromPayout <= next)
    .sort((a, b) => b.fromPayout - a.fromPayout)[0];
  return (tier?.pct ?? firm.fundedRules.maxWithdrawalPct).value;
}

/**
 * Verdadeiro quando a conta simulada já fez o último saque publicado: pelo número
 * de saques ou pela soma bruta deles (`maxTotalPayoutsUsd`).
 */
export const hasReachedPayoutLimit = (
  firm: PropFirmPreset,
  payoutsCompleted: number,
  grossPaidUsd = 0
): boolean => {
  const { maxPayoutCount, maxTotalPayoutsUsd } = firm.fundedRules;
  return (
    (maxPayoutCount?.value != null && payoutsCompleted >= maxPayoutCount.value) ||
    (maxTotalPayoutsUsd?.value != null && grossPaidUsd >= maxTotalPayoutsUsd.value - 1e-8)
  );
};

/** Contratos permitidos para o lucro atual da conta funded. */
export function getScalingLimit(firm: PropFirmPreset, profitUsd: number) {
  return (firm.fundedRules.scalingPlan?.tiers ?? [])
    .filter((t) => t.fromProfitUsd <= Math.max(0, profitUsd))
    .sort((a, b) => b.fromProfitUsd - a.fromProfitUsd)[0];
}

export function getFundedContractMinDays(firm: PropFirmPreset): number {
  return Math.max(
    1,
    firm.fundedRules.minProfitableDays.value ?? 1,
    getPayoutCycleTradingDays(firm) ?? 1
  );
}


export function evaluatePayoutEligibility(
  phaseEquity: number,
  fundedSteps: Array<{ netMesaPnlUsd: number }>,
  firm: PropFirmPreset,
  overrideProfitSplitPct?: number,
  overrideFundedTargetUsd?: number,
  hedgeContext?: PayoutHedgeContext
): PayoutEligibilityResult {
  validateFirmNumericInputs(firm);
  if (overrideProfitSplitPct !== undefined) {
    assertFiniteNumber('overrideProfitSplitPct', overrideProfitSplitPct, {
      min: 0,
      exclusiveMin: true,
      max: 100,
    });
  }
  if (overrideFundedTargetUsd !== undefined) {
    assertFiniteNumber('overrideFundedTargetUsd', overrideFundedTargetUsd, { min: 0 });
  }
  const invalidStateResult = (field: string): PayoutEligibilityResult => ({
    isEligible: false,
    isContractuallyEligible: false,
    coversHedgeAndFees: false,
    blockedReasons: [`Estado de pagamento inválido: ${field} não é um número finito.`],
    qualifyingDaysCount: 0,
    requiredProfitableDays: 0,
    minDailyProfitRequiredUsd: 0,
    currentProfitUsd: 0,
    requiredBufferUsd: 0,
    withdrawableAboveBufferUsd: 0,
    grossEligibleWithdrawalUsd: 0,
    withdrawalPctBasis: 'contractual',
    profitSplitPct: 0,
    netTraderPayoutUsd: 0,
    retainedBalanceUsd: firm.accountSize,
    postPayoutDrawdownRemainingUsd: 0,
    consistencyRatioPct: null,
    consistencyLimitPct: null,
    consistencyPassed: false,
    requiredNetPayoutToBreakEvenUsd: 0,
    requiredGrossProfitToBreakEvenUsd: 0,
    additionalGrossProfitForBreakEvenUsd: 0,
    projectedConsolidatedNetUsd: 0,
    isSinglePayoutCappedBelowBreakEven: false,
    hedgeBlocksBreakEven: false,
  });

  // This public helper historically returns a non-eligible result for bad
  // account state. Preserve that contract instead of allowing NaN to reach
  // roundCurrency or the checked drawdown-floor calculation.
  if (!Number.isFinite(phaseEquity)) return invalidStateResult('phaseEquity');
  if (!Array.isArray(fundedSteps)) return invalidStateResult('fundedSteps');
  const invalidStep = fundedSteps.findIndex((step) =>
    !step || typeof step !== 'object' || !Number.isFinite(step.netMesaPnlUsd)
  );
  if (invalidStep >= 0) return invalidStateResult(`fundedSteps[${invalidStep}].netMesaPnlUsd`);
  if (hedgeContext !== undefined) {
    try {
      assertObject('hedgeContext', hedgeContext as unknown);
    } catch {
      return invalidStateResult('hedgeContext');
    }
    for (const key of [
      'brokerCumulativePnlUsd',
      'feesPaidCumulativeUsd',
      'feeRefundUsd',
      'payoutsReceivedCumulativeUsd',
      'payoutsCompletedCount',
      'payoutsGrossDebitedCumulativeUsd',
      'effectiveFundedHedgeFactor',
      'highWaterMarkUsd',
      'highestCloseUsd',
      'payoutCycleStrikeWarnings',
      'payoutCycleBestDayBeforeCycleUsd',
    ] as const) {
      const value = hedgeContext[key];
      if (value !== undefined && !Number.isFinite(value)) return invalidStateResult(key);
    }
  }

  const rules = firm.fundedRules;
  const currentProfitUsd = roundCurrency(phaseEquity - firm.accountSize);
  const blockedReasons: string[] = [];
  // Sem contagem informada, saque anterior conhecido = pelo menos 1.
  const payoutsCompleted =
    hedgeContext?.payoutsCompletedCount ??
    ((hedgeContext?.payoutsReceivedCumulativeUsd ?? 0) > 0 ? 1 : 0);
  let payoutCycleStatus: 'eligible' | 'not_eligible' | 'blocked_contractual_input' | 'not_applicable' = 'not_applicable';
  let payoutCycleReason: string | undefined;
  let payoutCycleWarnings: string[] = [];
  let payoutCycleMaxRequestUsd: number | null = null;
  let payoutCycleSplitPct: number | null = null;
  let selectedCycleProfile: (typeof FUNDING_PIPS_PAYOUT_CYCLES)[number] | undefined;
  if (firm.firmId === 'funding-pips') {
    const profileId = rules.payoutCycleProfileId;
    selectedCycleProfile = profileId ? FUNDING_PIPS_PAYOUT_CYCLES.find((candidate) => candidate.id === profileId) : undefined;
    if (!selectedCycleProfile) {
      payoutCycleStatus = 'blocked_contractual_input';
      payoutCycleReason = profileId ? `Unknown FundingPips payout-cycle profile: ${profileId}.` : 'Explicit FundingPips payout-cycle profile selection is missing.';
      blockedReasons.push(payoutCycleReason);
    } else {
      const cycle = evaluatePayoutCycle(selectedCycleProfile, {
        netProfitUsd: currentProfitUsd, balanceUsd: firm.accountSize,
        fundedStepsNetUsd: fundedSteps.map((step) => step.netMesaPnlUsd),
        payoutsCount: payoutsCompleted,
        bestDayBeforeCycleUsd: hedgeContext?.payoutCycleBestDayBeforeCycleUsd,
        strikeWarnings: hedgeContext?.payoutCycleStrikeWarnings,
      });
      payoutCycleStatus = cycle.status; payoutCycleReason = cycle.reason;
      payoutCycleWarnings = cycle.verificationWarnings; payoutCycleMaxRequestUsd = cycle.maxRequestUsd;
      payoutCycleSplitPct = cycle.effectiveSplitPct ?? selectedCycleProfile.withdrawal.splitPct;
      if (cycle.status !== 'eligible') blockedReasons.push(`FundingPips payout cycle: ${cycle.reason}`);
    }
  }

  // 1. Profit Split — fail closed when the contract does not state one and no
  // explicit override was supplied (never silently assume the 80% default).
  const splitValue = rules.profitSplitPct.value;
  const hasValidOverride = overrideProfitSplitPct !== undefined;
  const splitPct = payoutCycleSplitPct ?? (hasValidOverride
    ? overrideProfitSplitPct
    : (splitValue ?? firm.profitSplitPct));
  if (!hasValidOverride && (splitValue === null || rules.profitSplitPct.status === 'missing')) {
    blockedReasons.push('Profit Split (%) ausente no contrato; saque não pode ser certificado.');
  }
  if (splitPct !== null && splitPct !== undefined) {
    assertFiniteNumber('profitSplitPct', splitPct, { min: 0, max: 100 });
  }
  const splitRatio = (splitPct ?? 0) / 100;

  // 2. Profit Buffer
  let requiredBufferUsd = 0;
  if (rules.profitBufferUsd.status === 'missing' || rules.profitBufferUsd.value === null) {
    blockedReasons.push('Buffer mínimo obrigatório na conta Funded ausente no contrato.');
  } else {
    requiredBufferUsd = Math.max(0, rules.profitBufferUsd.value);
  }

  // Apex publishes the request balance separately. It already includes the
  // safety net and the minimum payout; never add those amounts a second time.
  const requestBalance = rules.minimumBalanceToRequestUsd;
  if (requestBalance) {
    if (requestBalance.status === 'missing' || requestBalance.value === null) {
      blockedReasons.push('Saldo mínimo para solicitar payout ausente no contrato.');
    } else if (phaseEquity + 1e-8 < requestBalance.value) {
      blockedReasons.push(
        `Saldo atual (${formatUsd(phaseEquity)}) abaixo do mínimo para solicitar payout de ${formatUsd(requestBalance.value)}.`
      );
    }
  }

  // 3. Minimum daily profit & qualifying profitable days
  let minDailyProfitRequiredUsd = 0;
  if (rules.minDailyProfitUsd.status === 'missing' || rules.minDailyProfitUsd.value === null) {
    blockedReasons.push('Lucro mínimo diário qualificado ausente no contrato.');
  } else {
    minDailyProfitRequiredUsd = Math.max(0, rules.minDailyProfitUsd.value);
  }

  let requiredProfitableDays = 0;
  if (rules.minProfitableDays.status === 'missing' || rules.minProfitableDays.value === null) {
    blockedReasons.push('Mínimo de dias lucrativos para payout ausente no contrato.');
  } else {
    requiredProfitableDays = Math.max(0, rules.minProfitableDays.value);
  }

  const qualifyingDaysCount = fundedSteps.filter((s) =>
    minDailyProfitRequiredUsd > 0
      ? s.netMesaPnlUsd >= minDailyProfitRequiredUsd
      : s.netMesaPnlUsd > 0
  ).length;

  if (requiredProfitableDays > 0 && qualifyingDaysCount < requiredProfitableDays) {
    blockedReasons.push(
      `Dias qualificados insuficientes: ${qualifyingDaysCount}/${requiredProfitableDays} (mínimo ${formatUsd(
        minDailyProfitRequiredUsd > 0 ? minDailyProfitRequiredUsd : 1
      )}/dia).`
    );
  }

  // 4. Payout Cycle Days — fail closed when the cycle is not stated in the contract
  const cycleDays = selectedCycleProfile ? selectedCycleProfile.cycle.waitingDays : getPayoutCycleTradingDays(firm);
  if (!selectedCycleProfile && (rules.payoutCycleDays.status === 'missing' || cycleDays === null)) {
    blockedReasons.push('Ciclo mínimo de payout ausente no contrato.');
  } else if (cycleDays !== null && cycleDays > 0 && fundedSteps.length < cycleDays) {
    blockedReasons.push(
      `Ciclo mínimo da conta Funded não cumprido: ${fundedSteps.length}/${cycleDays} dia(s).`
    );
  }

  // 4b. Operational active days target (Funded 10:1) — can only tighten, never relax the contractual floor
  const contractualCycleFloor = Math.max(cycleDays ?? 0, requiredProfitableDays);
  const minActiveDaysOverride = hedgeContext?.minActiveDaysOverride;
  // R7 T4 preserves the established NaN-override sentinel. Other supplied
  // values are not rounded or clamped: fractional/negative/infinite values
  // are malformed, while zero is a real (non-tightening) override.
  const minActiveDaysTarget =
    minActiveDaysOverride === undefined || Number.isNaN(minActiveDaysOverride)
      ? null
      : assertFiniteNumber('hedgeContext.minActiveDaysOverride', minActiveDaysOverride, {
          integer: true,
          min: 0,
        });
  if (
    minActiveDaysTarget !== null &&
    minActiveDaysTarget > contractualCycleFloor &&
    fundedSteps.length < minActiveDaysTarget
  ) {
    blockedReasons.push(
      `Meta operacional de dias ativos na Funded não atingida: ${fundedSteps.length}/${minActiveDaysTarget} dia(s).`
    );
  }

  // 5. Buffer check & optional non-10:1 payout gross target
  if (currentProfitUsd <= 0) {
    blockedReasons.push('Conta Funded sem lucro líquido positivo para saque.');
  } else if (currentProfitUsd <= requiredBufferUsd) {
    blockedReasons.push(
      `Lucro atual (${formatUsd(currentProfitUsd)}) ainda não supera o buffer retido obrigatório de ${formatUsd(
        requiredBufferUsd
      )}.`
    );
  }

  if (
    overrideFundedTargetUsd !== undefined &&
    overrideFundedTargetUsd > 0 &&
    currentProfitUsd < overrideFundedTargetUsd
  ) {
    blockedReasons.push(
      `Lucro atual (${formatUsd(currentProfitUsd)}) abaixo da meta projetada de saque (${formatUsd(
        overrideFundedTargetUsd
      )}).`
    );
  }

  // 6. Consistency check in Funded
  const positiveDays = fundedSteps
    .map((s) => s.netMesaPnlUsd)
    .filter((v) => v > 0);

  // `fundedSteps` recomeça após cada saque: a soma é o lucro líquido do ciclo.
  const cycleNetProfitUsd = roundCurrency(
    fundedSteps.reduce((acc, s) => acc + s.netMesaPnlUsd, 0)
  );
  if (rules.requireCycleNetProfit && cycleNetProfitUsd <= 0) {
    blockedReasons.push('Ciclo de saque sem lucro líquido positivo desde o último saque.');
  }
  if (rules.cycleProfitGoalUsd) {
    const goal =
      (hedgeContext?.payoutsReceivedCumulativeUsd ?? 0) > 0
        ? rules.cycleProfitGoalUsd.subsequent
        : rules.cycleProfitGoalUsd.first;
    if (goal.status === 'missing' || goal.value === null) {
      blockedReasons.push('Meta de lucro do ciclo de saque ausente no contrato.');
    } else if (cycleNetProfitUsd < goal.value) {
      blockedReasons.push(
        `Lucro do ciclo (${formatUsd(cycleNetProfitUsd)}) abaixo da meta contratual do ciclo de saque (${formatUsd(
          goal.value
        )}).`
      );
    }
  }

  const consistencyEval = evaluateConsistency(
    positiveDays,
    rules.consistency.profitBasis === 'cycle_net_profit' || rules.requireCycleNetProfit
      ? cycleNetProfitUsd
      : currentProfitUsd,
    overrideFundedTargetUsd ?? Math.max(currentProfitUsd, 1),
    rules.consistency
  );

  if (rules.consistency.methodology === 'unknown' || rules.consistency.pct.status === 'missing') {
    blockedReasons.push('Metodologia ou limite de consistência Funded ausente no contrato.');
  } else if (!consistencyEval.passed && rules.consistency.methodology !== 'none') {
    blockedReasons.push(
      `Consistência Funded violada (${consistencyEval.ratioPct?.toFixed(1) ?? '—'}%; limite ${
        consistencyEval.limitPct ?? '—'
      }%${rules.consistency.limitComparison === 'must_be_below' ? ' — o valor deve ser menor que o limite' : ''}).`
    );
  }

  // 7. Withdrawal Caps & Minimum Withdrawal — missing caps fail closed instead
  // of silently behaving as "no cap"; an explicit verified null still means
  // "sem teto" (no contractual cap).
  // Stage G (G5) · ausência de limite percentual com teto verificado publicado:
  // os critérios de saque Lucid são lista FECHADA (meta + consistência +
  // mínimo $500 + teto por solicitação + split) — não existe regra de % na
  // fonte. O teto verificado É o limite operacional; sem ele o limite real é
  // desconhecido e o bloqueio continua. Fallback pct = 100% já era o cálculo
  // existente (`maxPct` abaixo) — aqui apenas alinhamos o gate ao cálculo.
  const capGovernedNoPctLimit =
    rules.maxWithdrawalPct.status === 'missing' &&
    rules.maxPayoutUsd.status === 'verified' &&
    rules.maxPayoutUsd.value !== null &&
    rules.maxPayoutUsd.value > 0;
  if (rules.maxWithdrawalPct.status === 'missing' && !capGovernedNoPctLimit) {
    blockedReasons.push('Percentual máximo de saque ausente no contrato.');
  }
  if (rules.maxPayoutUsd.status === 'missing') {
    blockedReasons.push('Teto de payout ausente no contrato.');
  }
  // FundingPips has not published a nominal reward cap. Null here is unknown,
  // not an unlimited cap; do not certify a payout unless an explicit cap is supplied.
  if (firm.firmId === 'funding-pips' && selectedCycleProfile &&
      selectedCycleProfile.withdrawal.maxPayoutUsd === null &&
      (rules.maxPayoutUsd.value === null || rules.maxPayoutUsd.status !== 'verified')) {
    blockedReasons.push('FundingPips reward cap is unpublished/unknown; payout amount cannot be certified as uncapped.');
  }
  if (
    rules.maxPayoutCount?.value != null &&
    payoutsCompleted >= rules.maxPayoutCount.value
  ) {
    blockedReasons.push(
      `Limite de ${rules.maxPayoutCount.value} saques da conta simulada atingido: a mesa passa a avaliar a conta Live.`
    );
  }
  const totalPayoutsCapUsd = rules.maxTotalPayoutsUsd?.value ?? null;
  // Sem saque anterior a soma é zero; com saque, só a informada pelo motor.
  const grossPaidUsd =
    hedgeContext?.payoutsGrossDebitedCumulativeUsd ?? (payoutsCompleted === 0 ? 0 : null);
  let payoutCapUsd = getPayoutCapUsd(firm, payoutsCompleted);
  if (totalPayoutsCapUsd !== null) {
    const remainingUsd =
      grossPaidUsd === null ? 0 : roundCurrency(Math.max(0, totalPayoutsCapUsd - grossPaidUsd));
    if (grossPaidUsd === null) {
      blockedReasons.push('Soma bruta dos saques anteriores não informada: o teto total da conta não pode ser verificado.');
    } else if (remainingUsd === 0) {
      blockedReasons.push(
        `Teto total de ${formatUsd(totalPayoutsCapUsd)} em saques da conta atingido: a mesa passa a avaliar a conta Live.`
      );
    }
    payoutCapUsd = Math.min(payoutCapUsd ?? remainingUsd, remainingUsd);
  }
  const withdrawableAboveBufferUsd = roundCurrency(Math.max(0, currentProfitUsd - requiredBufferUsd));
  const publishedPct = getWithdrawalPct(firm, payoutsCompleted);
  if (publishedPct !== null) {
    assertFiniteNumber('firm.fundedRules.maxWithdrawalPct.value', publishedPct, { min: 0, max: 100 });
  }
  // Null means that no percentage was published. Zero is an explicit 0%
  // limit, not a request to restore the legacy 100% fallback.
  const maxPct = publishedPct ?? 100;
  if (maxPct === 0) {
    blockedReasons.push('Percentual máximo de saque é zero; saque não pode ser certificado.');
  }
  // B-04/Q-09: base contratual do teto percentual. Default documentado
  // 'profit_above_buffer' quando ausente — validateFirmContract avisa quando a
  // base importa (buffer > 0) e não está verificada. Nunca premissa silenciosa.
  const withdrawalPctBase: WithdrawalPctBase =
    rules.maxWithdrawalPctBase?.value ?? 'profit_above_buffer';
  const withdrawalBaseAmountUsd =
    withdrawalPctBase === 'profit'
      ? roundCurrency(Math.max(0, currentProfitUsd))
      : withdrawableAboveBufferUsd;
  let grossEligibleWithdrawalUsd = roundCurrency(withdrawalBaseAmountUsd * (maxPct / 100));

  if (payoutCapUsd !== null && (payoutCapUsd > 0 || totalPayoutsCapUsd !== null)) {
    grossEligibleWithdrawalUsd = roundCurrency(
      Math.min(grossEligibleWithdrawalUsd, payoutCapUsd)
    );
  }

  if (rules.minWithdrawalUsd.status === 'missing' || rules.minWithdrawalUsd.value === null) {
    blockedReasons.push('Valor mínimo de saque ausente no contrato.');
  } else if (grossEligibleWithdrawalUsd < rules.minWithdrawalUsd.value) {
    blockedReasons.push(
      `Saque bruto disponível (${formatUsd(grossEligibleWithdrawalUsd)}) abaixo do mínimo contratual de ${formatUsd(
        rules.minWithdrawalUsd.value
      )}.`
    );
  }

  const transferFeeUsd = Math.max(0, rules.payoutTransferFeeUsd?.value ?? 0);

  if (payoutCycleMaxRequestUsd !== null) {
    const maxGrossBySelectedCycle = splitRatio > 0 ? (payoutCycleMaxRequestUsd + transferFeeUsd) / splitRatio : 0;
    grossEligibleWithdrawalUsd = roundCurrency(Math.min(grossEligibleWithdrawalUsd, maxGrossBySelectedCycle));
  }
  const netTraderPayoutUsd = roundCurrency(
    Math.max(0, grossEligibleWithdrawalUsd * splitRatio - transferFeeUsd)
  );
  const retainedBalanceUsd = roundCurrency(
    firm.accountSize + Math.max(0, currentProfitUsd - grossEligibleWithdrawalUsd)
  );
  const safetyNetBalanceUsd = roundCurrency(firm.accountSize + requiredBufferUsd);
  if (retainedBalanceUsd + 1e-8 < safetyNetBalanceUsd) {
    blockedReasons.push(
      `Saque deixaria o saldo (${formatUsd(retainedBalanceUsd)}) abaixo do safety net de ${formatUsd(safetyNetBalanceUsd)}.`
    );
  }
  // O safety net é regra contratual, não apenas cobertura econômica de hedge.
  // Calcule o flag depois dele, mas antes das razões de break-even abaixo.
  const isContractuallyEligible = blockedReasons.length === 0;
  // Stage G (G2) · piso pós-saque usa o HWM REAL da fase quando informado: o
  // saque reduz o equity corrente e só reancora o piso com `resetAfterPayout`.
  // Sem o campo, fallback legado phaseEquity (chamadores antigos bit-idênticos).
  const phaseHighWaterMark = hedgeContext?.highWaterMarkUsd ?? phaseEquity;
  const postPayoutFloor = computePhaseDrawdownFloor(
    firm.accountSize,
    rules.maxDrawdown.amountUsd.value ?? firm.maxDrawdownUsd,
    rules.maxDrawdown,
    peakAfterPayout(firm.accountSize, rules.maxDrawdown, phaseHighWaterMark),
    true,
    // O saldo desta chamada também é um fechamento.
    Math.max(phaseEquity, hedgeContext?.highestCloseUsd ?? phaseEquity)
  );
  const postPayoutDrawdownRemainingUsd = roundCurrency(Math.max(0, retainedBalanceUsd - postPayoutFloor));

  // 8. Consolidated Break-even Analysis (Prop Firm Payout vs. Accumulated Broker Hedge + Fees)
  const brokerPnl = hedgeContext?.brokerCumulativePnlUsd ?? 0;
  const feesPaid = hedgeContext?.feesPaidCumulativeUsd ?? 0;
  const feeRefund = hedgeContext?.feeRefundUsd ?? 0;
  const priorPayouts = hedgeContext?.payoutsReceivedCumulativeUsd ?? 0;
  const netCostToRecoverUsd = Math.max(0, feesPaid - feeRefund - brokerPnl - priorPayouts);
  const requiredNetPayoutToBreakEvenUsd = roundCurrency(netCostToRecoverUsd);
  const projectedConsolidatedNetUsd = roundCurrency(
    priorPayouts + netTraderPayoutUsd + feeRefund - feesPaid + brokerPnl
  );
  const coversHedgeAndFees =
    netCostToRecoverUsd > 0
      ? projectedConsolidatedNetUsd > 0
      : projectedConsolidatedNetUsd >= 0;

  const requiredGrossWithdrawalForBreakEven =
    splitRatio > 0 && requiredNetPayoutToBreakEvenUsd > 0
      ? (requiredNetPayoutToBreakEvenUsd + transferFeeUsd) / splitRatio
      : 0;
  const isSinglePayoutCappedBelowBreakEven =
    payoutCapUsd !== null &&
    payoutCapUsd > 0 &&
    requiredGrossWithdrawalForBreakEven > payoutCapUsd;

  const withdrawableRatio = maxPct / 100;
  const requiredGrossProfitToBreakEvenUsd = roundCurrency(
    requiredNetPayoutToBreakEvenUsd > 0 && withdrawableRatio > 0
      ? requiredBufferUsd + requiredGrossWithdrawalForBreakEven / withdrawableRatio
      : 0
  );
  const additionalGrossProfitForBreakEvenUsd = roundCurrency(
    Math.max(0, requiredGrossProfitToBreakEvenUsd - currentProfitUsd)
  );

  const marginalPayoutCaptureRatio = splitRatio * withdrawableRatio;
  const hedgeBlocksBreakEven = Boolean(
    hedgeContext?.hedgeDuringFunded &&
      !coversHedgeAndFees &&
      (hedgeContext.effectiveFundedHedgeFactor ?? 0) >= marginalPayoutCaptureRatio
  );

  if (hedgeContext?.requireHedgeCoverage && !coversHedgeAndFees) {
    if (isSinglePayoutCappedBelowBreakEven && payoutCapUsd !== null) {
      blockedReasons.push(
        `Teto de saque da mesa (${formatUsd(payoutCapUsd)}) impede cobrir hedge + taxas em um único saque (necessário ${formatUsd(
          requiredNetPayoutToBreakEvenUsd
        )} líquido; consolidado atual: ${formatUsd(projectedConsolidatedNetUsd, true)}).`
      );
    } else {
      blockedReasons.push(
        `Saque líquido atual (${formatUsd(netTraderPayoutUsd)}) ainda não deixa o consolidado positivo após hedge + taxas (necessário > ${formatUsd(
          requiredNetPayoutToBreakEvenUsd
        )} líquido / faltam ${formatUsd(
          additionalGrossProfitForBreakEvenUsd
        )} bruto na Funded; consolidado: ${formatUsd(projectedConsolidatedNetUsd, true)}).`
      );
    }
  }

  return {
    isEligible: blockedReasons.length === 0,
    isContractuallyEligible,
    coversHedgeAndFees,
    blockedReasons, payoutCycleStatus, payoutCycleReason, payoutCycleWarnings,
    qualifyingDaysCount,
    requiredProfitableDays,
    minDailyProfitRequiredUsd,
    currentProfitUsd,
    requiredBufferUsd,
    withdrawableAboveBufferUsd,
    grossEligibleWithdrawalUsd,
    withdrawalPctBasis: capGovernedNoPctLimit ? 'cap_governed_no_pct_limit' : 'contractual',
    profitSplitPct: splitPct,
    netTraderPayoutUsd,
    retainedBalanceUsd,
    postPayoutDrawdownRemainingUsd,
    consistencyRatioPct: consistencyEval.ratioPct,
    consistencyLimitPct: consistencyEval.limitPct,
    consistencyPassed: consistencyEval.passed,
    requiredNetPayoutToBreakEvenUsd,
    requiredGrossProfitToBreakEvenUsd,
    additionalGrossProfitForBreakEvenUsd,
    projectedConsolidatedNetUsd,
    isSinglePayoutCappedBelowBreakEven,
    hedgeBlocksBreakEven,
  };
}

/** Espaço mínimo até o piso para sacar sem cobertura e a conta seguir operando. */
const MIN_ROOM_AFTER_UNCOVERED_PAYOUT_USD = 50;

/**
 * Regra operacional (não contratual) da diária, do Monte Carlo e do lifecycle:
 * com cobertura exigida e ainda não atingida, um saque permitido pelo contrato
 * só sai para abater o custo do hedge e se a conta continuar com espaço até o piso.
 */
export function allowsUncoveredPayout(
  eligibility: PayoutEligibilityResult,
  requireHedgeCoverage: boolean,
  hedgeDuringFunded: boolean
): boolean {
  return (
    requireHedgeCoverage &&
    eligibility.isContractuallyEligible &&
    !eligibility.coversHedgeAndFees &&
    (hedgeDuringFunded || eligibility.isSinglePayoutCappedBelowBreakEven) &&
    eligibility.postPayoutDrawdownRemainingUsd >= MIN_ROOM_AFTER_UNCOVERED_PAYOUT_USD
  );
}

export interface Funded101StageConfig {
  enabled: boolean;
  activeDaysTarget: number;
  shortTargetUsd: number;
  stopMaxUsd?: number;
}
