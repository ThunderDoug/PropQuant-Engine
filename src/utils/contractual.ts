import type {
  ArbitrageViability,
  ConsistencyMethodology,
  ConsistencyRule,
  ContractEvidence,
  ContractualPricing,
  ContractualRuleOptions,
  ContractualValidationResult,
  ContractualValue,
  ContractualValueOptions,
  DailyLossMethodology,
  DailyLossRule,
  DrawdownMethodology,
  DrawdownRule,
  DrawdownType,
  EvaluationRules,
  EvaluationType,
  FundedAccountRules,
  PropFirmCategory,
  PropFirmPreset,
  VerificationStatus,
} from '../types/quant.ts';

export function makeVerified(
  value: null,
  effectiveDate?: string,
  methodology?: string,
  sourceUrl?: string,
  options?: ContractualValueOptions
): ContractualValue<never>;
export function makeVerified<T>(
  value: T | null,
  effectiveDate?: string,
  methodology?: string,
  sourceUrl?: string,
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>>;
export function makeVerified<T>(
  value: T | null,
  effectiveDate = '2026-11-01',
  methodology?: string,
  sourceUrl?: string,
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'verified',
    methodology,
    effectiveDate,
    effectiveTo: options?.effectiveTo,
    lastVerifiedDate: options?.lastVerifiedDate,
    evidence: options?.evidence,
    nullMeaning: options?.nullMeaning,
    sourceUrl,
  };
}

export function makeUnverified(
  value: null,
  effectiveDate?: string,
  missingReason?: string,
  methodology?: string,
  options?: ContractualValueOptions
): ContractualValue<never>;
export function makeUnverified<T>(
  value: T | null,
  effectiveDate?: string,
  missingReason?: string,
  methodology?: string,
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>>;
export function makeUnverified<T>(
  value: T | null,
  effectiveDate = '2026-11-01',
  missingReason?: string,
  methodology?: string,
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'unverified',
    methodology,
    effectiveDate,
    effectiveTo: options?.effectiveTo,
    lastVerifiedDate: options?.lastVerifiedDate,
    evidence: options?.evidence,
    nullMeaning: options?.nullMeaning,
    missingReason,
  };
}

export function makeMissing<T = never>(
  missingReason: string,
  effectiveDate = '2026-11-01',
  methodology?: string,
  options?: ContractualValueOptions
): ContractualValue<T> {
  return {
    value: null,
    status: 'missing',
    methodology,
    effectiveDate,
    effectiveTo: options?.effectiveTo,
    lastVerifiedDate: options?.lastVerifiedDate,
    evidence: options?.evidence,
    nullMeaning: options?.nullMeaning,
    missingReason,
  };
}

export function makeUserAssumed(
  value: null,
  methodology?: string,
  effectiveDate?: string,
  options?: ContractualValueOptions
): ContractualValue<never>;
export function makeUserAssumed<T>(
  value: T | null,
  methodology?: string,
  effectiveDate?: string,
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>>;
export function makeUserAssumed<T>(
  value: T | null,
  methodology?: string,
  effectiveDate = new Date().toISOString().slice(0, 10),
  options?: ContractualValueOptions
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'user_assumed',
    methodology,
    effectiveDate,
    effectiveTo: options?.effectiveTo,
    lastVerifiedDate: options?.lastVerifiedDate,
    evidence: options?.evidence,
    nullMeaning: options?.nullMeaning,
  };
}

export function drawdownMethodologyToUiLabel(methodology: DrawdownMethodology): DrawdownType {
  switch (methodology) {
    case 'static':
      return 'Estático';
    case 'trailing_eod':
    case 'trailing_eod_locked':
      return 'Trailing EOD';
    case 'trailing_intraday':
    case 'trailing_intraday_locked':
      return 'Trailing Intradiário';
  }
}

export function uiLabelToDrawdownMethodology(label: DrawdownType): DrawdownMethodology {
  switch (label) {
    case 'Estático':
      return 'static';
    case 'Trailing EOD':
      return 'trailing_eod';
    case 'Trailing Intradiário':
      return 'trailing_intraday';
  }
}

export function makeDailyLossRule(
  amountUsd: number | null,
  methodology: DailyLossMethodology,
  status: VerificationStatus = 'verified',
  resetTime = '17:00',
  timezone = 'America/New_York',
  effectiveDate = '2026-11-01',
  missingReason?: string,
  options?: ContractualRuleOptions
): DailyLossRule {
  return {
    amountUsd: {
      value: methodology === 'none' ? null : amountUsd,
      status,
      methodology,
      effectiveDate,
      effectiveTo: options?.amount?.effectiveTo,
      lastVerifiedDate: options?.amount?.lastVerifiedDate,
      evidence: options?.amount?.evidence,
      nullMeaning: options?.amount?.nullMeaning,
      missingReason,
    },
    methodology,
    resetTime,
    timezone,
    provenance: options?.provenance,
  };
}

export function makeDrawdownRule(
  amountUsd: number | null,
  methodology: DrawdownMethodology,
  basis: 'balance' | 'equity' = 'equity',
  lockOffsetUsd: number | null = null,
  status: VerificationStatus = 'verified',
  effectiveDate = '2026-11-01',
  missingReason?: string,
  options?: ContractualRuleOptions
): DrawdownRule {
  return {
    amountUsd: {
      value: amountUsd,
      status,
      methodology,
      effectiveDate,
      effectiveTo: options?.amount?.effectiveTo,
      lastVerifiedDate: options?.amount?.lastVerifiedDate,
      evidence: options?.amount?.evidence,
      nullMeaning: options?.amount?.nullMeaning,
      missingReason,
    },
    methodology,
    basis,
    lockOffsetUsd,
    provenance: options?.provenance,
  };
}

export function makeConsistencyRule(
  pct: number | null,
  methodology: ConsistencyMethodology,
  status: VerificationStatus = 'verified',
  effectiveDate = '2026-11-01',
  missingReason?: string,
  options?: ContractualRuleOptions
): ConsistencyRule {
  return {
    pct: {
      value: methodology === 'none' ? null : pct,
      status,
      methodology,
      effectiveDate,
      effectiveTo: options?.amount?.effectiveTo,
      lastVerifiedDate: options?.amount?.lastVerifiedDate,
      evidence: options?.amount?.evidence,
      nullMeaning: options?.amount?.nullMeaning,
      missingReason,
    },
    methodology,
    provenance: options?.provenance,
  };
}

export interface FirmSeedSpec {
  id: string;
  firmId: string;
  planId: string;
  name: string;
  model: string;
  category: PropFirmCategory;
  evaluationType: EvaluationType;
  accountSize: number;
  contractVersion?: string;
  effectiveDate?: string;
  lastVerificationDate?: string;
  verificationStatus?: VerificationStatus;
  sourceUrls?: string[];
  pricing: ContractualPricing;
  evaluationRules: EvaluationRules;
  fundedRules: FundedAccountRules;
  viability: ArbitrageViability;
  rulesSummary: string;
  operationalAlert?: string;
  isCustom?: boolean;
}

export function buildFirmPreset(spec: FirmSeedSpec): PropFirmPreset {
  const effectiveDate = spec.effectiveDate ?? '2026-11-01';
  const evalDdVal = spec.evaluationRules.maxDrawdown.amountUsd.value ?? 0;
  const evalDailyLossVal = spec.evaluationRules.dailyLossLimit.amountUsd.value ?? 0;
  const evalFeeVal = spec.pricing.evaluationFee.value ?? 0;
  const actFeeVal = spec.pricing.activationFee.value ?? 0;
  const p1Val = spec.evaluationRules.phase1TargetUsd.value ?? 0;
  const p2Val = spec.evaluationRules.phase2TargetUsd.value ?? 0;
  const minDaysVal = spec.evaluationRules.minTradingDays.value ?? 0;
  const splitVal = spec.fundedRules.profitSplitPct.value ?? 80;
  const refundVal = spec.fundedRules.refundOnFirstPayout.value ?? false;

  // For legacy flat compatibility, keep effective consistency pct if active in eval or funded
  const flatConsistency =
    spec.evaluationRules.consistency.pct.value ??
    spec.fundedRules.consistency.pct.value ??
    null;

  // If either eval or funded is trailing intraday, reflect highest risk type in summary badge
  const effectiveDrawdownType =
    spec.fundedRules.maxDrawdown.methodology === 'trailing_intraday' ||
    spec.fundedRules.maxDrawdown.methodology === 'trailing_intraday_locked' ||
    spec.evaluationRules.maxDrawdown.methodology === 'trailing_intraday' ||
    spec.evaluationRules.maxDrawdown.methodology === 'trailing_intraday_locked'
      ? 'Trailing Intradiário'
      : drawdownMethodologyToUiLabel(spec.evaluationRules.maxDrawdown.methodology);

  return {
    id: spec.id,
    firmId: spec.firmId,
    planId: spec.planId,
    name: spec.name,
    model: spec.model,
    category: spec.category,
    evaluationType: spec.evaluationType,
    accountSize: spec.accountSize,
    contractVersion: spec.contractVersion ?? '2026.11',
    effectiveDate,
    lastVerificationDate: spec.lastVerificationDate,
    verificationStatus: spec.verificationStatus ?? 'unverified',
    sourceUrls: spec.sourceUrls ?? [],
    pricing: spec.pricing,
    evaluationRules: spec.evaluationRules,
    fundedRules: spec.fundedRules,
    phase1TargetUsd: p1Val,
    phase2TargetUsd: p2Val,
    dailyLossLimitUsd: evalDailyLossVal,
    maxDrawdownUsd: evalDdVal,
    drawdownType: effectiveDrawdownType,
    minTradingDays: minDaysVal,
    profitSplitPct: splitVal,
    consistencyRulePct: flatConsistency,
    evaluationFeeUsd: evalFeeVal,
    activationFeeUsd: actFeeVal,
    refundOnFirstPayout: refundVal,
    viability: spec.viability,
    rulesSummary: spec.rulesSummary,
    operationalAlert: spec.operationalAlert,
    isCustom: spec.isCustom,
  };
}

/**
 * Safely migrates legacy v1 flat PropFirmPreset objects (e.g. from older localStorage)
 * to the normalized contractual schema without losing custom user data.
 */
export function normalizePropFirmPreset(raw: Partial<PropFirmPreset> & { id: string; name: string; model: string }): PropFirmPreset {
  if (raw.pricing && raw.evaluationRules && raw.fundedRules) {
    return migratePropFirmPresetProvenance(raw as PropFirmPreset);
  }

  const today = new Date().toISOString().slice(0, 10);
  const accountSize = typeof raw.accountSize === 'number' && raw.accountSize > 0 ? raw.accountSize : 50000;
  const p1 = typeof raw.phase1TargetUsd === 'number' ? raw.phase1TargetUsd : 3000;
  const p2 = typeof raw.phase2TargetUsd === 'number' ? raw.phase2TargetUsd : 0;
  const dd = typeof raw.maxDrawdownUsd === 'number' && raw.maxDrawdownUsd > 0 ? raw.maxDrawdownUsd : 2000;
  const dailyLoss = typeof raw.dailyLossLimitUsd === 'number' && raw.dailyLossLimitUsd > 0 ? raw.dailyLossLimitUsd : null;
  const ddType: DrawdownType = raw.drawdownType ?? 'Estático';
  const ddMethod = uiLabelToDrawdownMethodology(ddType);
  const minDays = typeof raw.minTradingDays === 'number' ? raw.minTradingDays : 0;
  const split = typeof raw.profitSplitPct === 'number' && raw.profitSplitPct > 0 ? raw.profitSplitPct : 80;
  const evalFee = typeof raw.evaluationFeeUsd === 'number' ? raw.evaluationFeeUsd : 0;
  const actFee = typeof raw.activationFeeUsd === 'number' ? raw.activationFeeUsd : 0;
  const refund = Boolean(raw.refundOnFirstPayout);
  const consistency = raw.consistencyRulePct ?? null;
  const status: VerificationStatus = raw.isCustom ? 'user_assumed' : 'historical';

  return buildFirmPreset({
    id: raw.id,
    firmId: raw.firmId ?? raw.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    planId: raw.planId ?? raw.id,
    name: raw.name,
    model: raw.model,
    category: raw.category ?? 'CFD / Forex',
    evaluationType: p2 > 0 ? '2-Step' : '1-Step',
    accountSize,
    contractVersion: raw.contractVersion ?? 'legacy-migrated',
    effectiveDate: raw.effectiveDate ?? today,
    lastVerificationDate: raw.lastVerificationDate,
    verificationStatus: raw.verificationStatus ?? status,
    sourceUrls: raw.sourceUrls ?? [],
    pricing: {
      currency: 'USD',
      evaluationFee: { value: evalFee, status, effectiveDate: today },
      activationFee: { value: actFee, status, effectiveDate: today },
      resetFee: makeMissing('Taxa de reset não informada no registro legado', today),
      monthlySubscription: { value: 0, status, effectiveDate: today },
    },
    evaluationRules: {
      phase1TargetUsd: { value: p1, status, effectiveDate: today },
      phase2TargetUsd: { value: p2 > 0 ? p2 : null, status, effectiveDate: today },
      dailyLossLimit: makeDailyLossRule(
        dailyLoss,
        dailyLoss ? 'balance_based' : 'none',
        status,
        '17:00',
        'America/New_York',
        today
      ),
      maxDrawdown: makeDrawdownRule(dd, ddMethod, 'equity', null, status, today),
      minTradingDays: { value: minDays, status, effectiveDate: today },
      consistency: makeConsistencyRule(
        consistency,
        consistency ? 'best_day_over_net_profit' : 'none',
        status,
        today
      ),
      permittedStrategies: ['Hedge / Arbitragem permitida sob confirmação contratual'],
      newsTradingRestricted: null,
      weekendHoldingRestricted: null,
      maxTradingDays: { value: null, status, effectiveDate: today },
    },
    fundedRules: {
      dailyLossLimit: makeDailyLossRule(
        dailyLoss,
        dailyLoss ? 'balance_based' : 'none',
        status,
        '17:00',
        'America/New_York',
        today
      ),
      maxDrawdown: makeDrawdownRule(dd, ddMethod, 'equity', null, status, today),
      consistency: makeConsistencyRule(
        consistency,
        consistency ? 'best_day_over_net_profit' : 'none',
        status,
        today
      ),
      profitBufferUsd: { value: 0, status, effectiveDate: today },
      minProfitableDays: { value: Math.max(1, minDays), status, effectiveDate: today },
      minDailyProfitUsd: { value: 0, status, effectiveDate: today },
      minWithdrawalUsd: { value: 100, status, effectiveDate: today },
      maxPayoutUsd: makeMissing('Teto de payout não especificado no registro legado', today),
      maxWithdrawalPct: makeMissing('Percentual máximo de saque não especificado', today),
      payoutFrequency: 'Sob demanda / ciclo da mesa',
      payoutCycleDays: { value: Math.max(1, minDays), status, effectiveDate: today },
      profitSplitPct: { value: split, status, effectiveDate: today },
      refundOnFirstPayout: { value: refund, status, effectiveDate: today },
    },
    viability: raw.viability ?? 'Moderada',
    rulesSummary: raw.rulesSummary ?? '',
    operationalAlert: raw.operationalAlert,
    isCustom: raw.isCustom,
  });
}

/**
 * Summary and sampled findings from a structured contractual catalogue audit.
 */
export interface ContractCatalogueAudit {
  presetCount: number;
  contractualValueCount: number;
  verifiedValueCount: number;
  unsupportedVerifiedValueCount: number;
  unsupportedCompositeRuleCount: number;
  nullValueCount: number;
  nullWithoutMeaningCount: number;
  nullUnknownMeaningCount: number;
  programStatusCounts: Record<string, number>;
  valueStatusCounts: Record<string, number>;
  findingCount: number;
  findings: string[];
}

type AuditedContractualValue = {
  path: string;
  value: ContractualValue<unknown>;
};

function isValidEvidenceDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function hasCompleteRuleEvidence(evidence?: ContractEvidence[]): boolean {
  return Boolean(
    evidence?.length &&
      evidence.every((item) => {
        let validSourceUrl = false;
        try {
          const source = new URL(item.sourceUrl);
          validSourceUrl = source.protocol === 'https:' || source.protocol === 'http:';
        } catch {
          validSourceUrl = false;
        }
        return (
          Boolean(item.id?.trim()) &&
          validSourceUrl &&
          Boolean(item.provision?.trim()) &&
          isValidEvidenceDate(item.accessedAt) &&
          isValidEvidenceDate(item.effectiveFrom) &&
          Boolean(item.contractVersion?.trim())
        );
      })
  );
}

function hasCompleteCompositeProvenance(
  provenance: PropFirmPreset['evaluationRules']['dailyLossLimit']['provenance']
): boolean {
  return Boolean(
    provenance &&
      isValidEvidenceDate(provenance.effectiveFrom) &&
      hasCompleteRuleEvidence(provenance.evidence)
  );
}

function hasAdequateValueProvenance(field: ContractualValue<unknown>): boolean {
  return (
    hasCompleteRuleEvidence(field.evidence) &&
    (field.value !== null || field.nullMeaning === 'no_limit' || field.nullMeaning === 'not_applicable')
  );
}

function collectContractualValues(firm: PropFirmPreset): AuditedContractualValue[] {
  const asUnknown = (value: ContractualValue<unknown> | ContractualValue<number> | ContractualValue<boolean>) =>
    value as ContractualValue<unknown>;
  return [
    ...Object.entries(firm.pricing).filter(([key]) => key !== 'currency').map(([key, value]) => ({
      path: 'pricing.' + key,
      value: asUnknown(value as ContractualValue<number>),
    })),
    { path: 'evaluation.phase1TargetUsd', value: asUnknown(firm.evaluationRules.phase1TargetUsd) },
    { path: 'evaluation.phase2TargetUsd', value: asUnknown(firm.evaluationRules.phase2TargetUsd) },
    { path: 'evaluation.dailyLossLimit.amountUsd', value: asUnknown(firm.evaluationRules.dailyLossLimit.amountUsd) },
    { path: 'evaluation.maxDrawdown.amountUsd', value: asUnknown(firm.evaluationRules.maxDrawdown.amountUsd) },
    { path: 'evaluation.minTradingDays', value: asUnknown(firm.evaluationRules.minTradingDays) },
    { path: 'evaluation.maxTradingDays', value: asUnknown(firm.evaluationRules.maxTradingDays) },
    { path: 'evaluation.consistency.pct', value: asUnknown(firm.evaluationRules.consistency.pct) },
    { path: 'funded.dailyLossLimit.amountUsd', value: asUnknown(firm.fundedRules.dailyLossLimit.amountUsd) },
    { path: 'funded.maxDrawdown.amountUsd', value: asUnknown(firm.fundedRules.maxDrawdown.amountUsd) },
    { path: 'funded.consistency.pct', value: asUnknown(firm.fundedRules.consistency.pct) },
    { path: 'funded.profitBufferUsd', value: asUnknown(firm.fundedRules.profitBufferUsd) },
    { path: 'funded.minProfitableDays', value: asUnknown(firm.fundedRules.minProfitableDays) },
    { path: 'funded.minDailyProfitUsd', value: asUnknown(firm.fundedRules.minDailyProfitUsd) },
    { path: 'funded.minWithdrawalUsd', value: asUnknown(firm.fundedRules.minWithdrawalUsd) },
    { path: 'funded.maxPayoutUsd', value: asUnknown(firm.fundedRules.maxPayoutUsd) },
    { path: 'funded.maxWithdrawalPct', value: asUnknown(firm.fundedRules.maxWithdrawalPct) },
    { path: 'funded.payoutCycleDays', value: asUnknown(firm.fundedRules.payoutCycleDays) },
    { path: 'funded.profitSplitPct', value: asUnknown(firm.fundedRules.profitSplitPct) },
    { path: 'funded.refundOnFirstPayout', value: asUnknown(firm.fundedRules.refundOnFirstPayout) },
  ];
}

function migrateContractualValue<T>(field: ContractualValue<T>): ContractualValue<T> {
  const hasEvidence = hasAdequateValueProvenance(field as ContractualValue<unknown>);
  return {
    ...field,
    status: field.status === 'verified' && !hasEvidence ? 'unverified' : field.status,
    nullMeaning: field.value === null ? field.nullMeaning ?? 'unknown' : field.nullMeaning,
  };
}

function migrateRuleProvenance(
  provenance: PropFirmPreset['evaluationRules']['dailyLossLimit']['provenance'],
  effectiveFrom: string
): NonNullable<PropFirmPreset['evaluationRules']['dailyLossLimit']['provenance']> {
  if (!provenance) {
    return { status: 'unverified', evidence: [], effectiveFrom };
  }
  return {
    ...provenance,
    status:
      provenance.status === 'verified' && !hasCompleteCompositeProvenance(provenance)
        ? 'unverified'
        : provenance.status,
  };
}

export function migratePropFirmPresetProvenance(firm: PropFirmPreset): PropFirmPreset {
  const pricing = {
    ...firm.pricing,
    evaluationFee: migrateContractualValue(firm.pricing.evaluationFee),
    activationFee: migrateContractualValue(firm.pricing.activationFee),
    resetFee: migrateContractualValue(firm.pricing.resetFee),
    monthlySubscription: migrateContractualValue(firm.pricing.monthlySubscription),
  };
  const evaluationRules = {
    ...firm.evaluationRules,
    phase1TargetUsd: migrateContractualValue(firm.evaluationRules.phase1TargetUsd),
    phase2TargetUsd: migrateContractualValue(firm.evaluationRules.phase2TargetUsd),
    dailyLossLimit: {
      ...firm.evaluationRules.dailyLossLimit,
      amountUsd: migrateContractualValue(firm.evaluationRules.dailyLossLimit.amountUsd),
      provenance: migrateRuleProvenance(
        firm.evaluationRules.dailyLossLimit.provenance,
        firm.evaluationRules.dailyLossLimit.amountUsd.effectiveDate
      ),
    },
    maxDrawdown: {
      ...firm.evaluationRules.maxDrawdown,
      amountUsd: migrateContractualValue(firm.evaluationRules.maxDrawdown.amountUsd),
      provenance: migrateRuleProvenance(
        firm.evaluationRules.maxDrawdown.provenance,
        firm.evaluationRules.maxDrawdown.amountUsd.effectiveDate
      ),
    },
    minTradingDays: migrateContractualValue(firm.evaluationRules.minTradingDays),
    maxTradingDays: migrateContractualValue(firm.evaluationRules.maxTradingDays),
    consistency: {
      ...firm.evaluationRules.consistency,
      pct: migrateContractualValue(firm.evaluationRules.consistency.pct),
      provenance: migrateRuleProvenance(
        firm.evaluationRules.consistency.provenance,
        firm.evaluationRules.consistency.pct.effectiveDate
      ),
    },
    permittedStrategiesProvenance: migrateRuleProvenance(
      firm.evaluationRules.permittedStrategiesProvenance,
      firm.effectiveDate
    ),
    newsTradingRestrictionProvenance: migrateRuleProvenance(
      firm.evaluationRules.newsTradingRestrictionProvenance,
      firm.effectiveDate
    ),
    weekendHoldingRestrictionProvenance: migrateRuleProvenance(
      firm.evaluationRules.weekendHoldingRestrictionProvenance,
      firm.effectiveDate
    ),
  };
  const fundedRules = {
    ...firm.fundedRules,
    dailyLossLimit: {
      ...firm.fundedRules.dailyLossLimit,
      amountUsd: migrateContractualValue(firm.fundedRules.dailyLossLimit.amountUsd),
      provenance: migrateRuleProvenance(
        firm.fundedRules.dailyLossLimit.provenance,
        firm.fundedRules.dailyLossLimit.amountUsd.effectiveDate
      ),
    },
    maxDrawdown: {
      ...firm.fundedRules.maxDrawdown,
      amountUsd: migrateContractualValue(firm.fundedRules.maxDrawdown.amountUsd),
      provenance: migrateRuleProvenance(
        firm.fundedRules.maxDrawdown.provenance,
        firm.fundedRules.maxDrawdown.amountUsd.effectiveDate
      ),
    },
    consistency: {
      ...firm.fundedRules.consistency,
      pct: migrateContractualValue(firm.fundedRules.consistency.pct),
      provenance: migrateRuleProvenance(
        firm.fundedRules.consistency.provenance,
        firm.fundedRules.consistency.pct.effectiveDate
      ),
    },
    profitBufferUsd: migrateContractualValue(firm.fundedRules.profitBufferUsd),
    minProfitableDays: migrateContractualValue(firm.fundedRules.minProfitableDays),
    minDailyProfitUsd: migrateContractualValue(firm.fundedRules.minDailyProfitUsd),
    minWithdrawalUsd: migrateContractualValue(firm.fundedRules.minWithdrawalUsd),
    maxPayoutUsd: migrateContractualValue(firm.fundedRules.maxPayoutUsd),
    maxWithdrawalPct: migrateContractualValue(firm.fundedRules.maxWithdrawalPct),
    payoutFrequencyProvenance: migrateRuleProvenance(
      firm.fundedRules.payoutFrequencyProvenance,
      firm.effectiveDate
    ),
    payoutCycleDays: migrateContractualValue(firm.fundedRules.payoutCycleDays),
    profitSplitPct: migrateContractualValue(firm.fundedRules.profitSplitPct),
    refundOnFirstPayout: migrateContractualValue(firm.fundedRules.refundOnFirstPayout),
  };

  const migrated: PropFirmPreset = { ...firm, pricing, evaluationRules, fundedRules };
  const values = collectContractualValues(migrated);
  const compositeProvenance = [
    evaluationRules.dailyLossLimit.provenance,
    evaluationRules.maxDrawdown.provenance,
    evaluationRules.consistency.provenance,
    evaluationRules.permittedStrategiesProvenance,
    evaluationRules.newsTradingRestrictionProvenance,
    evaluationRules.weekendHoldingRestrictionProvenance,
    fundedRules.dailyLossLimit.provenance,
    fundedRules.maxDrawdown.provenance,
    fundedRules.consistency.provenance,
    fundedRules.payoutFrequencyProvenance,
  ];
  const fullyEvidenceBacked =
    values.every(({ value }) => value.status === 'verified' && hasAdequateValueProvenance(value)) &&
    compositeProvenance.every(
      (provenance) => provenance?.status === 'verified' && hasCompleteCompositeProvenance(provenance)
    );

  if (migrated.verificationStatus === 'verified' && !fullyEvidenceBacked) {
    migrated.verificationStatus = 'unverified';
  }
  return migrated;
}

export function migratePropFirmCatalogue(firms: PropFirmPreset[]): PropFirmPreset[] {
  return firms.map((firm) => migratePropFirmPresetProvenance(firm));
}

export function auditPropFirmCatalogue(firms: PropFirmPreset[]): ContractCatalogueAudit {
  const programStatusCounts: Record<string, number> = {};
  const valueStatusCounts: Record<string, number> = {};
  const findings: string[] = [];
  let contractualValueCount = 0;
  let verifiedValueCount = 0;
  let unsupportedVerifiedValueCount = 0;
  let unsupportedCompositeRuleCount = 0;
  let nullValueCount = 0;
  let nullWithoutMeaningCount = 0;
  let nullUnknownMeaningCount = 0;
  let findingCount = 0;
  const addFinding = (finding: string) => {
    findingCount += 1;
    if (findings.length < 50) findings.push(finding);
  };

  for (const firm of firms) {
    programStatusCounts[firm.verificationStatus] = (programStatusCounts[firm.verificationStatus] ?? 0) + 1;
    for (const { path, value } of collectContractualValues(firm)) {
      contractualValueCount += 1;
      valueStatusCounts[value.status] = (valueStatusCounts[value.status] ?? 0) + 1;
      if (value.status === 'verified') {
        verifiedValueCount += 1;
        if (!hasAdequateValueProvenance(value)) {
          unsupportedVerifiedValueCount += 1;
          addFinding(firm.id + '.' + path + ': verified without complete rule-level evidence');
        }
      }
      if (value.value === null) {
        nullValueCount += 1;
        if (!value.nullMeaning) {
          nullWithoutMeaningCount += 1;
          addFinding(firm.id + '.' + path + ': null meaning is not explicit');
        } else if (value.nullMeaning === 'unknown') {
          nullUnknownMeaningCount += 1;
        }
      }
    }
    const compositeRules = [
      ['evaluation.dailyLossLimit', firm.evaluationRules.dailyLossLimit.provenance],
      ['evaluation.maxDrawdown', firm.evaluationRules.maxDrawdown.provenance],
      ['evaluation.consistency', firm.evaluationRules.consistency.provenance],
      ['evaluation.permittedStrategies', firm.evaluationRules.permittedStrategiesProvenance],
      ['evaluation.newsTradingRestriction', firm.evaluationRules.newsTradingRestrictionProvenance],
      ['evaluation.weekendHoldingRestriction', firm.evaluationRules.weekendHoldingRestrictionProvenance],
      ['funded.dailyLossLimit', firm.fundedRules.dailyLossLimit.provenance],
      ['funded.maxDrawdown', firm.fundedRules.maxDrawdown.provenance],
      ['funded.consistency', firm.fundedRules.consistency.provenance],
      ['funded.payoutFrequency', firm.fundedRules.payoutFrequencyProvenance],
    ] as const;
    for (const [path, provenance] of compositeRules) {
      if (!provenance || provenance.status !== 'verified' || !hasCompleteCompositeProvenance(provenance)) {
        unsupportedCompositeRuleCount += 1;
        addFinding(firm.id + '.' + path + ': composite rule lacks complete rule-level evidence');
      }
    }
  }

  return {
    presetCount: firms.length,
    contractualValueCount,
    verifiedValueCount,
    unsupportedVerifiedValueCount,
    unsupportedCompositeRuleCount,
    nullValueCount,
    nullWithoutMeaningCount,
    nullUnknownMeaningCount,
    findingCount,
    programStatusCounts,
    valueStatusCounts,
    findings,
  };
}

/**
 * Audits contractual completeness and integrity so the engine fails closed
 * when critical rules are missing instead of converting unknowns into 0.
 */
export function validateFirmContract(firm: PropFirmPreset): ContractualValidationResult {
  const missingCriticalFields: string[] = [];
  const unverifiedWarnings: string[] = [];
  const userAssumedFields: string[] = [];

  const inspect = <T>(label: string, field: ContractualValue<T>, critical: boolean) => {
    if (field.status === 'missing') {
      const reason = field.missingReason ? ` (${field.missingReason})` : '';
      if (critical) {
        missingCriticalFields.push(`${label}${reason}`);
      } else {
        unverifiedWarnings.push(`${label} ausente${reason}`);
      }
    } else if (field.status === 'unverified') {
      unverifiedWarnings.push(`${label} pendente de verificação oficial`);
    } else if (field.status === 'user_assumed') {
      userAssumedFields.push(label);
    }
  };

  inspect('Taxa de Avaliação (T)', firm.pricing.evaluationFee, true);
  inspect('Taxa de Ativação Funded', firm.pricing.activationFee, false);
  inspect('Meta Fase 1', firm.evaluationRules.phase1TargetUsd, true);
  inspect('Drawdown Máximo (Avaliação)', firm.evaluationRules.maxDrawdown.amountUsd, true);
  inspect('Drawdown Máximo (Funded)', firm.fundedRules.maxDrawdown.amountUsd, true);
  inspect('Profit Split (%)', firm.fundedRules.profitSplitPct, true);
  inspect('Consistência (Avaliação)', firm.evaluationRules.consistency.pct, false);
  inspect('Consistência (Funded)', firm.fundedRules.consistency.pct, false);
  inspect('Buffer de Lucro (Funded)', firm.fundedRules.profitBufferUsd, false);
  inspect('Mín. Dias Lucrativos (Payout)', firm.fundedRules.minProfitableDays, false);
  inspect('Lucro Mínimo Diário (Payout)', firm.fundedRules.minDailyProfitUsd, false);
  inspect('Teto de Payout', firm.fundedRules.maxPayoutUsd, false);

  if (firm.evaluationRules.dailyLossLimit.methodology === 'unknown') {
    missingCriticalFields.push(
      'Metodologia de Daily Loss na Avaliação desconhecida (regra não pode ser aplicada)'
    );
  } else if (
    firm.evaluationRules.dailyLossLimit.methodology !== 'none' &&
    firm.evaluationRules.dailyLossLimit.amountUsd.status === 'missing'
  ) {
    missingCriticalFields.push('Valor do Daily Loss na Avaliação ausente no contrato');
  }
  if (firm.fundedRules.dailyLossLimit.methodology === 'unknown') {
    missingCriticalFields.push(
      'Metodologia de Daily Loss na Funded desconhecida (regra não pode ser aplicada)'
    );
  } else if (
    firm.fundedRules.dailyLossLimit.methodology !== 'none' &&
    firm.fundedRules.dailyLossLimit.amountUsd.status === 'missing'
  ) {
    missingCriticalFields.push('Valor do Daily Loss na Funded ausente no contrato');
  }

  return {
    isCompleteForSimulation: missingCriticalFields.length === 0,
    missingCriticalFields,
    unverifiedWarnings,
    userAssumedFields,
  };
}
