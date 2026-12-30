import type {
  ArbitrageInputs,
  CapitalBonusInputs,
  FundedMethod101Inputs,
  PayoutCycleHistory,
  PropFirmPreset,
} from '../../types/quant.ts';
import { QuantInputValidationError } from './errors.ts';

/** JavaScript cannot represent every finite number exactly. Inputs outside
 * this range are rejected instead of being allowed to lose integer precision. */
export const MAX_SAFE_INPUT_MAGNITUDE = Number.MAX_SAFE_INTEGER;
export const UINT32_MAX = 0xffff_ffff;

// These are resource limits, not normalization clamps. A value outside them
// is rejected with a field error; it is never silently changed to the limit.
export const MAX_MONTE_CARLO_RUNS = 10_000;
export const MAX_MONTE_CARLO_HORIZON_DAYS = 10_000;
export const MAX_MONTE_CARLO_WORK = 10_000_000;
export const MAX_BOOTSTRAP_RESAMPLES = 1_000_000;

export interface NumberRule {
  min?: number;
  max?: number;
  /** Require strictly greater than min instead of greater than or equal. */
  exclusiveMin?: boolean;
  /** Require strictly less than max instead of less than or equal. */
  exclusiveMax?: boolean;
  integer?: boolean;
}

export function assertFiniteNumber(
  field: string,
  value: unknown,
  rule: NumberRule = {},
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new QuantInputValidationError(field, 'must be a finite number', value);
  }
  if (Math.abs(value) > MAX_SAFE_INPUT_MAGNITUDE) {
    throw new QuantInputValidationError(
      field,
      `must be within the safe numeric range ±${MAX_SAFE_INPUT_MAGNITUDE}`,
      value,
    );
  }
  if (rule.integer && !Number.isInteger(value)) {
    throw new QuantInputValidationError(field, 'must be an integer', value);
  }
  if (rule.min !== undefined) {
    const invalid = rule.exclusiveMin ? value <= rule.min : value < rule.min;
    if (invalid) {
      throw new QuantInputValidationError(
        field,
        `must be ${rule.exclusiveMin ? 'greater than' : 'greater than or equal to'} ${rule.min}`,
        value,
      );
    }
  }
  if (rule.max !== undefined) {
    const invalid = rule.exclusiveMax ? value >= rule.max : value > rule.max;
    if (invalid) {
      throw new QuantInputValidationError(
        field,
        `must be ${rule.exclusiveMax ? 'less than' : 'less than or equal to'} ${rule.max}`,
        value,
      );
    }
  }
  return value;
}

export function assertOptionalFiniteNumber(
  field: string,
  value: unknown,
  rule: NumberRule = {},
): number | undefined {
  return value === undefined ? undefined : assertFiniteNumber(field, value, rule);
}

export function assertBoolean(field: string, value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new QuantInputValidationError(field, 'must be a boolean', value);
  }
  return value;
}

export function assertOptionalBoolean(field: string, value: unknown): boolean | undefined {
  return value === undefined ? undefined : assertBoolean(field, value);
}

export function assertEnum<T extends string>(field: string, value: unknown, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new QuantInputValidationError(
      field,
      `must be one of ${allowed.map((item) => JSON.stringify(item)).join(', ')}`,
      value,
    );
  }
  return value as T;
}

export function assertSeed(field: string, value: unknown): number {
  return assertFiniteNumber(field, value, { integer: true, min: 0, max: UINT32_MAX });
}

export function assertFiniteResult(field: string, value: unknown): number {
  return assertFiniteNumber(field, value);
}

function requireObject(field: string, value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new QuantInputValidationError(field, 'must be an object', value);
  }
  return value as Record<string, unknown>;
}

/** Public structural guard for APIs that accept runtime JSON-like input. */
export function assertObject(field: string, value: unknown): Record<string, unknown> {
  return requireObject(field, value);
}

export function validatePayoutCycleHistory(
  value: unknown,
  field = 'options.payoutCycleHistory',
): PayoutCycleHistory | undefined {
  if (value === undefined) return undefined;
  const history = requireObject(field, value);
  const strikeWarnings = assertOptionalFiniteNumber(`${field}.strikeWarnings`, history.strikeWarnings, {
    integer: true,
    min: 0,
  });
  const bestDayBeforeCycleUsd = assertOptionalFiniteNumber(
    `${field}.bestDayBeforeCycleUsd`,
    history.bestDayBeforeCycleUsd,
    { min: 0 },
  );
  return {
    ...(strikeWarnings === undefined ? {} : { strikeWarnings }),
    ...(bestDayBeforeCycleUsd === undefined ? {} : { bestDayBeforeCycleUsd }),
  };
}

/**
 * Validate the common random-trajectory/Monte-Carlo options without applying
 * defaults. Callers still use `??` only for properties that were actually
 * absent, after this function has rejected every present malformed value.
 */
export function validateRandomSimulationOptions(value: unknown): void {
  const options = requireObject('options', value);
  const probability = { min: 0, max: 100 } as const;
  const positive = { min: 0, exclusiveMin: true } as const;
  const nonNegative = { min: 0 } as const;
  const positiveInteger = { min: 1, integer: true } as const;

  for (const field of ['winRatePct', 'fundedWinRatePct'] as const) {
    assertOptionalFiniteNumber(`options.${field}`, options[field], probability);
  }
  assertOptionalFiniteNumber('options.rewardToRisk', options.rewardToRisk, positive);
  assertOptionalFiniteNumber('options.baseRiskUsd', options.baseRiskUsd, positive);
  assertOptionalFiniteNumber('options.fundedShortTargetUsd', options.fundedShortTargetUsd, positive);
  assertOptionalFiniteNumber('options.fundedStopMaxUsd', options.fundedStopMaxUsd, positive);
  assertOptionalFiniteNumber('options.minDaysDivisor', options.minDaysDivisor, positiveInteger);
  assertOptionalFiniteNumber('options.fundedActiveDaysTarget', options.fundedActiveDaysTarget, positiveInteger);
  assertOptionalFiniteNumber('options.intradayAdverseOffsetUsd', options.intradayAdverseOffsetUsd, nonNegative);
  assertOptionalFiniteNumber('options.executionCostPerDayUsd', options.executionCostPerDayUsd, nonNegative);
  assertOptionalFiniteNumber('options.numRuns', options.numRuns, {
    integer: true,
    min: 1,
    max: MAX_MONTE_CARLO_RUNS,
  });
  assertOptionalFiniteNumber('options.maxDays', options.maxDays, {
    integer: true,
    min: 1,
    max: MAX_MONTE_CARLO_HORIZON_DAYS,
  });
  if (options.seed !== undefined) assertSeed('options.seed', options.seed);

  for (const field of [
    'hedgeDuringFunded',
    'funded101Enabled',
    'protectDoubleLoss',
    'requireHedgeCoverageForPayout',
    'collectRunNets',
    'collectRunLedgers',
  ] as const) {
    assertOptionalBoolean(`options.${field}`, options[field]);
  }
  if (options.sizingMode !== undefined) {
    assertEnum('options.sizingMode', options.sizingMode, [
      'dd_max_meta_dias',
      'dd_max_rr',
      'meta_dias_rr',
      'fixed_risk',
    ]);
  }
  if (options.journeyMode !== undefined) {
    assertEnum('options.journeyMode', options.journeyMode, ['first_payout', 'lifecycle']);
  }
  if (options.runSeedStrategy !== undefined) {
    assertEnum('options.runSeedStrategy', options.runSeedStrategy, ['shared_stream', 'per_run']);
  }
  validatePayoutCycleHistory(options.payoutCycleHistory);
}

export interface ArbitrageValidationOptions {
  /** Null is an explicitly unknown activation fee. The existing public
   * arbitrage API reports that case itself; simulation engines handle it as a
   * ContractIncompleteError before calling this validator. */
  allowNullActivationFee?: boolean;
}

/** Validate arbitrage inputs and return no normalized/defaulted values. */
export function validateArbitrageInputs(
  value: unknown,
  options: ArbitrageValidationOptions = {},
): void {
  const inputs = requireObject('arbitrageInputs', value) as unknown as ArbitrageInputs;
  const nonNegative = { min: 0 } as const;
  const positive = { min: 0, exclusiveMin: true } as const;

  if (inputs.hedgeFactorMode !== undefined) {
    assertEnum('arbitrageInputs.hedgeFactorMode', inputs.hedgeFactorMode, [
      'include_dd',
      'fee_only',
    ]);
  }
  assertFiniteNumber('arbitrageInputs.drawdownUsd', inputs.drawdownUsd, positive);
  assertFiniteNumber('arbitrageInputs.evaluationFeeUsd', inputs.evaluationFeeUsd, nonNegative);
  if (inputs.activationFeeUsd === null && options.allowNullActivationFee) {
    // Explicitly unknown, not zero and not an omitted value.
  } else {
    assertFiniteNumber('arbitrageInputs.activationFeeUsd', inputs.activationFeeUsd, nonNegative);
  }
  assertFiniteNumber('arbitrageInputs.additionalProfitUsd', inputs.additionalProfitUsd, nonNegative);
  assertFiniteNumber('arbitrageInputs.totalTargetUsd', inputs.totalTargetUsd, nonNegative);
  assertFiniteNumber('arbitrageInputs.payoutGrossProfitUsd', inputs.payoutGrossProfitUsd, nonNegative);
  assertFiniteNumber('arbitrageInputs.profitSplitPct', inputs.profitSplitPct, {
    min: 0,
    exclusiveMin: true,
    max: 100,
  });
  assertBoolean('arbitrageInputs.refundOnFirstPayout', inputs.refundOnFirstPayout);
  assertOptionalFiniteNumber('arbitrageInputs.monthlySubscriptionUsd', inputs.monthlySubscriptionUsd, nonNegative);
  assertOptionalFiniteNumber('arbitrageInputs.evaluationCycles', inputs.evaluationCycles, {
    integer: true,
    min: 1,
  });
  if (inputs.refundOnPayoutNumber !== undefined && inputs.refundOnPayoutNumber !== null) {
    assertFiniteNumber('arbitrageInputs.refundOnPayoutNumber', inputs.refundOnPayoutNumber, {
      integer: true,
      min: 1,
    });
  }
  assertOptionalFiniteNumber('arbitrageInputs.payoutTransferFeeUsd', inputs.payoutTransferFeeUsd, nonNegative);
}

export function validateFundedMethod101Inputs(value: unknown): void {
  const inputs = requireObject('funded101Inputs', value) as unknown as FundedMethod101Inputs;
  const positive = { min: 0, exclusiveMin: true } as const;
  assertFiniteNumber('funded101Inputs.shortTargetUsd', inputs.shortTargetUsd, positive);
  assertFiniteNumber('funded101Inputs.remainingDrawdownUsd', inputs.remainingDrawdownUsd, positive);
  assertFiniteNumber('funded101Inputs.stopLossPoints', inputs.stopLossPoints, positive);
  assertFiniteNumber('funded101Inputs.activeDaysTarget', inputs.activeDaysTarget, {
    integer: true,
    min: 1,
  });
  assertFiniteNumber('funded101Inputs.statisticalWinRatePct', inputs.statisticalWinRatePct, {
    min: 0,
    max: 100,
  });
}

export function validateTradeSizingInputs(value: unknown): void {
  const inputs = requireObject('tradeSizingInputs', value) as Record<string, unknown>;
  assertEnum('tradeSizingInputs.instrumentId', inputs.instrumentId, [
    'US30', 'US100', 'US500', 'FX_MAJOR', 'XAUUSD', 'CUSTOM',
  ]);
  assertFiniteNumber('tradeSizingInputs.customPointValueUsd', inputs.customPointValueUsd, { min: 0 });
  if (inputs.instrumentId === 'CUSTOM') {
    assertFiniteNumber('tradeSizingInputs.customPointValueUsd', inputs.customPointValueUsd, {
      min: 0,
      exclusiveMin: true,
    });
  }
  assertFiniteNumber('tradeSizingInputs.desiredRiskUsd', inputs.desiredRiskUsd, {
    min: 0,
    exclusiveMin: true,
  });
  assertFiniteNumber('tradeSizingInputs.stopLossPoints', inputs.stopLossPoints, {
    min: 0,
    exclusiveMin: true,
  });
}

export function validateCapitalBonusInputs(value: unknown): void {
  const inputs = requireObject('capitalBonusInputs', value) as unknown as CapitalBonusInputs;
  assertEnum('capitalBonusInputs.basis', inputs.basis, ['dd_buffer_15', 'phase1_buffer_10']);
  assertEnum('capitalBonusInputs.bonusType', inputs.bonusType, [
    'none',
    'bonus_50',
    'bonus_100',
    'custom',
  ]);
  assertFiniteNumber('capitalBonusInputs.phase1TargetUsd', inputs.phase1TargetUsd, { min: 0 });
  assertFiniteNumber('capitalBonusInputs.customBonusPct', inputs.customBonusPct, {
    min: 0,
    max: 200,
  });
}

export function validateFunded101StageConfig(value: unknown): void {
  if (value === undefined) return;
  const config = requireObject('funded101', value);
  assertBoolean('funded101.enabled', config.enabled);
  assertFiniteNumber('funded101.activeDaysTarget', config.activeDaysTarget, {
    integer: true,
    min: 1,
  });
  assertFiniteNumber('funded101.shortTargetUsd', config.shortTargetUsd, {
    min: 0,
    exclusiveMin: true,
  });
  assertOptionalFiniteNumber('funded101.stopMaxUsd', config.stopMaxUsd, {
    min: 0,
    exclusiveMin: true,
  });
}

export function validateDailyTradeEntries(value: unknown): void {
  if (!Array.isArray(value)) {
    throw new QuantInputValidationError('entries', 'must be an array of daily trade entries', value);
  }
  value.forEach((entry, index) => {
    const field = `entries[${index}]`;
    const item = requireObject(field, entry);
    assertFiniteNumber(`${field}.mesaPnlUsd`, item.mesaPnlUsd);
    assertFiniteNumber(`${field}.intradayPeakOffsetUsd`, item.intradayPeakOffsetUsd, { min: 0 });
    assertOptionalFiniteNumber(`${field}.intradayAdverseOffsetUsd`, item.intradayAdverseOffsetUsd, { min: 0 });
    assertOptionalFiniteNumber(`${field}.openingFloatingPnlUsd`, item.openingFloatingPnlUsd);
    assertOptionalFiniteNumber(`${field}.commissionAndFeesUsd`, item.commissionAndFeesUsd, { min: 0 });
    assertOptionalFiniteNumber(`${field}.strikeWarningsToDate`, item.strikeWarningsToDate, {
      integer: true,
      min: 0,
    });
  });
}

function numberRuleForFirmPath(path: string): NumberRule | null {
  if (path === 'firm.accountSize') return { min: 0, exclusiveMin: true };
  if (path === 'firm.consistencyRulePct') return { min: 0, max: 100 };
  if (
    path.endsWith('positionLimits.maxMiniLots') ||
    path.endsWith('positionLimits.maxMicroLots') ||
    path.endsWith('positionLimits.maxLots') ||
    path.endsWith('maxMiniLots') ||
    path.endsWith('maxMicroLots')
  ) {
    return { min: 0 };
  }
  if (
    /(^|\.)(maxDrawdownUsd|drawdownUsd)$/.test(path) ||
    path.endsWith('maxDrawdown.amountUsd.value')
  ) {
    return { min: 0, exclusiveMin: true };
  }
  if (path.endsWith('profitSplitPct') || path.endsWith('profitSplitPct.value')) {
    return { min: 0, exclusiveMin: true, max: 100 };
  }
  if (
    (path.includes('consistency') && path.endsWith('pct.value')) ||
    path.endsWith('maxWithdrawalPct.value') ||
    path.endsWith('pctOfPeakProfit')
  ) {
    return { min: 0, max: 100 };
  }
  if (
    path.endsWith('minTradingDays') ||
    path.endsWith('minTradingDays.value') ||
    path.endsWith('maxTradingDays.value') ||
    path.endsWith('minProfitableDays.value') ||
    path.endsWith('payoutCycleDays.value') ||
    path.endsWith('maxOccurrences') ||
    path.endsWith('windowDays')
  ) {
    return { integer: true, min: 0 };
  }
  if (
    path.endsWith('maxPayoutCount.value') ||
    path.endsWith('refundOnPayoutNumber.value') ||
    path.endsWith('fromPayout')
  ) {
    return { integer: true, min: 1 };
  }
  if (
    path.endsWith('phase1TargetUsd') ||
    path.endsWith('phase2TargetUsd') ||
    path.endsWith('dailyLossLimitUsd') ||
    path.endsWith('evaluationFeeUsd') ||
    path.endsWith('activationFeeUsd') ||
    path.endsWith('phase1TargetUsd.value') ||
    path.endsWith('phase2TargetUsd.value') ||
    path.endsWith('amountUsd.value') ||
    path.endsWith('profitBufferUsd.value') ||
    path.endsWith('minDailyProfitUsd.value') ||
    path.endsWith('minWithdrawalUsd.value') ||
    path.endsWith('maxPayoutUsd.value') ||
    path.endsWith('maxTotalPayoutsUsd.value') ||
    path.endsWith('payoutTransferFeeUsd.value') ||
    path.endsWith('minimumBalanceToRequestUsd.value') ||
    path.endsWith('evaluationFee.value') ||
    path.endsWith('activationFee.value') ||
    path.endsWith('monthlySubscription.value') ||
    path.endsWith('resetFee.value') ||
    path.endsWith('fromProfitUsd') ||
    path.endsWith('capUsd.value') ||
    (path.includes('cycleProfitGoalUsd') &&
      (path.endsWith('first.value') || path.endsWith('subsequent.value'))) ||
    path.endsWith('activationProfitUsd') ||
    path.endsWith('profitBufferUsd') ||
    path.endsWith('profitBufferUsd.value') ||
    path.endsWith('minDailyProfitUsd') ||
    path.endsWith('minDailyProfitUsd.value') ||
    path.endsWith('minWithdrawalUsd') ||
    path.endsWith('minWithdrawalUsd.value') ||
    path.endsWith('maxPayoutUsd') ||
    path.endsWith('maxTotalPayoutsUsd') ||
    path.endsWith('payoutTransferFeeUsd') ||
    path.endsWith('monthlySubscriptionUsd') ||
    path.endsWith('resetFeeUsd')
  ) {
    return { min: 0 };
  }
  if (path.endsWith('profitSplitPct')) {
    return { min: 0, exclusiveMin: true, max: 100 };
  }
  if (
    (path.includes('withdrawalPct') && path.endsWith('pct.value')) ||
    path.endsWith('pct')
  ) {
    return { min: 0, max: 100 };
  }
  return null;
}

const NON_NUMERIC_CONTRACTUAL_PATHS = new Set([
  'firm.fundedRules.maxWithdrawalPctBase',
  'firm.fundedRules.refundOnFirstPayout',
  'firm.fundedRules.maxTotalPayoutsBasis',
]);

function isContractualValueObject(value: unknown): value is { value: unknown; status: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'value' in value &&
    'status' in value
  );
}

/**
 * Validate every numeric field reachable in a firm preset, including nested
 * contractual values and payout schedules. Null remains null (unknown or
 * explicitly not applicable); it is never converted to zero by this walker.
 */
export function validateFirmNumericInputs(value: unknown): void {
  const firm = requireObject('firm', value) as unknown as PropFirmPreset;
  assertFiniteNumber('firm.accountSize', firm.accountSize, { min: 0, exclusiveMin: true });

  // Check the containers used by the engines before walking leaves. A missing
  // nested object must not become a TypeError or a silent zero-valued rule.
  const pricing = requireObject('firm.pricing', firm.pricing);
  const evaluationRules = requireObject('firm.evaluationRules', firm.evaluationRules);
  const fundedRules = requireObject('firm.fundedRules', firm.fundedRules);
  for (const [field, container, key] of [
    ['firm.pricing.evaluationFee', pricing, 'evaluationFee'],
    ['firm.pricing.activationFee', pricing, 'activationFee'],
    ['firm.evaluationRules.phase1TargetUsd', evaluationRules, 'phase1TargetUsd'],
    ['firm.evaluationRules.phase2TargetUsd', evaluationRules, 'phase2TargetUsd'],
    ['firm.evaluationRules.minTradingDays', evaluationRules, 'minTradingDays'],
    ['firm.evaluationRules.maxDrawdown', evaluationRules, 'maxDrawdown'],
    ['firm.evaluationRules.dailyLossLimit', evaluationRules, 'dailyLossLimit'],
    ['firm.fundedRules.maxDrawdown', fundedRules, 'maxDrawdown'],
    ['firm.fundedRules.dailyLossLimit', fundedRules, 'dailyLossLimit'],
    ['firm.fundedRules.profitSplitPct', fundedRules, 'profitSplitPct'],
  ] as const) {
    requireObject(field, container[key]);
  }
  for (const [field, rule] of [
    ['firm.evaluationRules.maxDrawdown', evaluationRules.maxDrawdown],
    ['firm.fundedRules.maxDrawdown', fundedRules.maxDrawdown],
    ['firm.evaluationRules.dailyLossLimit', evaluationRules.dailyLossLimit],
    ['firm.fundedRules.dailyLossLimit', fundedRules.dailyLossLimit],
  ] as const) {
    requireObject(`${field}.amountUsd`, (rule as { amountUsd?: unknown }).amountUsd);
  }

  const seen = new Set<object>();
  const walk = (current: unknown, path: string): void => {
    const rule = numberRuleForFirmPath(path);
    const contractualValue = isContractualValueObject(current);

    // ContractualValue objects deliberately allow null (unknown/not applicable).
    // Every supplied value, however, must be numeric and satisfy its field's
    // domain. This catches runtime JSON such as { value: "bad", status: ... }.
    if (
      contractualValue &&
      !NON_NUMERIC_CONTRACTUAL_PATHS.has(path) &&
      current.value !== null &&
      current.value !== undefined
    ) {
      assertFiniteNumber(
        `${path}.value`,
        current.value,
        numberRuleForFirmPath(`${path}.value`) ?? {},
      );
    }

    if (current === null || current === undefined) return;
    if (rule !== null && !contractualValue) {
      // This also rejects a scalar/object/array where a numeric field was
      // expected, rather than silently ignoring a malformed runtime value.
      assertFiniteNumber(path, current, rule);
      return;
    }
    if (typeof current === 'number') {
      assertFiniteNumber(path, current, rule ?? {});
      return;
    }
    if (typeof current !== 'object') return;
    if (seen.has(current)) throw new QuantInputValidationError(path, 'must not contain a cyclic object', current);
    seen.add(current);
    if (Array.isArray(current)) {
      current.forEach((item, index) => walk(item, `${path}[${index}]`));
    } else {
      for (const [key, child] of Object.entries(current)) {
        walk(child, path === 'firm' ? `firm.${key}` : `${path}.${key}`);
      }
    }
    seen.delete(current);
  };
  walk(firm, 'firm');
}

export function assertMonteCarloWorkBudget(numRuns: number, maxDays: number): void {
  const work = numRuns * maxDays;
  if (!Number.isSafeInteger(work) || work > MAX_MONTE_CARLO_WORK) {
    throw new QuantInputValidationError(
      'options.numRuns/options.maxDays',
      `requested simulation work (${work}) exceeds the supported budget of ${MAX_MONTE_CARLO_WORK} run-days`,
      { numRuns, maxDays },
    );
  }
}
