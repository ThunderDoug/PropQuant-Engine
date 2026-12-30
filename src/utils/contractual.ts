import type {
  ArbitrageViability,
  ConsistencyMethodology,
  ConsistencyRule,
  ConsistencyLimitComparison,
  ConsistencyProfitBasis,
  ContractualPricing,
  ContractualValidationResult,
  ContractualValue,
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
  sourceUrl?: string
): ContractualValue<never>;
export function makeVerified<T>(
  value: T | null,
  effectiveDate?: string,
  methodology?: string,
  sourceUrl?: string
): ContractualValue<NonNullable<T>>;
export function makeVerified<T>(
  value: T | null,
  effectiveDate = '2026-11-01',
  methodology?: string,
  sourceUrl?: string
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'verified',
    methodology,
    effectiveDate,
    lastVerifiedDate: effectiveDate,
    sourceUrl,
  };
}

export function makeUnverified(
  value: null,
  effectiveDate?: string,
  missingReason?: string,
  methodology?: string
): ContractualValue<never>;
export function makeUnverified<T>(
  value: T | null,
  effectiveDate?: string,
  missingReason?: string,
  methodology?: string
): ContractualValue<NonNullable<T>>;
export function makeUnverified<T>(
  value: T | null,
  effectiveDate = '2026-11-01',
  missingReason?: string,
  methodology?: string
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'unverified',
    methodology,
    effectiveDate,
    missingReason,
  };
}

export function makeMissing<T = never>(
  missingReason: string,
  effectiveDate = '2026-11-01',
  methodology?: string
): ContractualValue<T> {
  return {
    value: null,
    status: 'missing',
    methodology,
    effectiveDate,
    missingReason,
  };
}

export function makeUserAssumed(
  value: null,
  methodology?: string,
  effectiveDate?: string
): ContractualValue<never>;
export function makeUserAssumed<T>(
  value: T | null,
  methodology?: string,
  effectiveDate?: string
): ContractualValue<NonNullable<T>>;
export function makeUserAssumed<T>(
  value: T | null,
  methodology?: string,
  effectiveDate = new Date().toISOString().slice(0, 10)
): ContractualValue<NonNullable<T>> {
  return {
    value: value as NonNullable<T> | null,
    status: 'user_assumed',
    methodology,
    effectiveDate,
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
  status?: VerificationStatus,
  resetTime?: string,
  timezone?: string,
  effectiveDate = '2026-11-01',
  missingReason?: string,
  breach?: {
    mode: 'hard' | 'soft';
    maxOccurrences?: number | null;
    windowDays?: number | null;
  }
): DailyLossRule {
  const breachMode = breach?.mode ?? 'hard';
  // Decisão obrigatória 1: relógio SEM argumento explícito = fallback técnico,
  // nunca informação contratual verificada. Explícito sem evidência = 'unevidenced'.
  const clockExplicit = resetTime !== undefined && timezone !== undefined;
  // Decisão obrigatória 2: methodology 'none' com status omitido NÃO nasce
  // 'verified' — exige evidência explícita de que a restrição não existe.
  const effectiveStatus =
    status ?? (methodology === 'none' ? 'unverified' : 'verified');
  return {
    amountUsd: {
      value: methodology === 'none' ? null : amountUsd,
      status: effectiveStatus,
      methodology,
      effectiveDate,
      lastVerifiedDate: effectiveStatus === 'verified' ? effectiveDate : undefined,
      missingReason,
    },
    methodology,
    resetTime: resetTime ?? '17:00',
    timezone: timezone ?? 'America/New_York',
    resetClockStatus: clockExplicit ? 'unevidenced' : 'technical_default',
    breachMode,
    ...(breachMode === 'soft'
      ? {
          softBreach: {
            maxOccurrences: breach?.maxOccurrences ?? null,
            windowDays: breach?.windowDays ?? null,
          },
        }
      : {}),
  };
}

export function makeDrawdownRule(
  amountUsd: number | null,
  methodology: DrawdownMethodology,
  basis?: 'balance' | 'equity',
  lockOffsetUsd: number | null = null,
  status: VerificationStatus = 'verified',
  effectiveDate = '2026-11-01',
  missingReason?: string
): DrawdownRule {
  return {
    amountUsd: {
      value: amountUsd,
      status,
      methodology,
      effectiveDate,
      lastVerifiedDate: status === 'verified' ? effectiveDate : undefined,
      missingReason,
    },
    methodology,
    // Decisão obrigatória 1 (mesma semântica do relógio de reset).
    basis: basis ?? 'equity',
    basisStatus: basis === undefined ? 'technical_default' : 'unevidenced',
    lockOffsetUsd,
  };
}

export function makeConsistencyRule(
  pct: number | null,
  methodology: ConsistencyMethodology,
  status?: VerificationStatus,
  effectiveDate = '2026-11-01',
  missingReason?: string,
  limitComparison?: ConsistencyLimitComparison,
  profitBasis?: ConsistencyProfitBasis
): ConsistencyRule {
  // Decisão obrigatória 2: methodology 'none' com status omitido NÃO nasce
  // 'verified' — exige evidência explícita de que a regra não existe.
  const effectiveStatus =
    status ?? (methodology === 'none' ? 'unverified' : 'verified');
  return {
    pct: {
      value: methodology === 'none' ? null : pct,
      status: effectiveStatus,
      methodology,
      effectiveDate,
      lastVerifiedDate: effectiveStatus === 'verified' ? effectiveDate : undefined,
      missingReason,
    },
    methodology,
    ...(limitComparison ? { limitComparison } : {}),
    ...(profitBasis ? { profitBasis } : {}),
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
  positionLimits?: {
    maxMiniLots?: number | null;
    maxMicroLots?: number | null;
    maxLots?: number | null;
    notes?: string;
  };
}

export function buildFirmPreset(spec: FirmSeedSpec): PropFirmPreset {
  const effectiveDate = spec.effectiveDate ?? '2026-11-01';
  const evalDdVal = spec.evaluationRules.maxDrawdown.amountUsd.value ?? 0;
  const evalDailyLossVal = spec.evaluationRules.dailyLossLimit.amountUsd.value ?? 0;
  const evalFeeVal = spec.pricing.evaluationFee.value ?? 0;
  // A taxa ausente permanece ausente no compat field também. Zero só existe
  // quando o próprio registro contratual declara um zero conhecido.
  const actFeeVal = spec.pricing.activationFee.value;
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
    lastVerificationDate: spec.lastVerificationDate ?? effectiveDate,
    verificationStatus: spec.verificationStatus ?? 'verified',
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
    positionLimits: spec.positionLimits,
    viability: spec.viability,
    rulesSummary: spec.rulesSummary,
    operationalAlert: spec.operationalAlert,
    isCustom: spec.isCustom,
  };
}

/**
 * Resultado do builder ESTRICT para registros novos (decisão obrigatória 3):
 * valores críticos ausentes NUNCA viram `0`/`80` silenciosos — o registro
 * permanece visivelmente incompleto (`issues`) e NÃO é materializado.
 * O builder legado `buildFirmPreset` preserva os valores legados dos 49
 * presets; a taxa de ativação ausente, porém, continua `null` e nunca vira zero.
 */
export type StrictPresetBuildResult =
  | { ok: true; preset: PropFirmPreset }
  | { ok: false; issues: string[] };

/** Checagem de valores críticos DIRETO no spec (antes de qualquer default). */
function strictSpecIssues(spec: FirmSeedSpec): string[] {
  const issues: string[] = [];
  const crit = (label: string, field: ContractualValue<unknown> | undefined): void => {
    if (!field || field.status === 'missing' || field.value === null || field.value === undefined) {
      issues.push(`${label}: valor crítico ausente (permanece incompleto — nunca zerado)`);
    }
  };
  crit('Taxa de Avaliação (T)', spec.pricing.evaluationFee);
  crit('Meta Fase 1', spec.evaluationRules.phase1TargetUsd);
  crit('Drawdown Máximo (Avaliação)', spec.evaluationRules.maxDrawdown.amountUsd);
  crit('Drawdown Máximo (Funded)', spec.fundedRules.maxDrawdown.amountUsd);
  crit('Profit Split (%)', spec.fundedRules.profitSplitPct);

  for (const [phase, rule] of [
    ['Avaliação', spec.evaluationRules.dailyLossLimit],
    ['Funded', spec.fundedRules.dailyLossLimit],
  ] as const) {
    if (rule.methodology === 'unknown') {
      issues.push(`Metodologia de Daily Loss na ${phase} desconhecida`);
    } else if (rule.methodology !== 'none' && rule.amountUsd.value == null) {
      issues.push(`Valor do Daily Loss na ${phase} ausente (metodologia ${rule.methodology})`);
    }
  }
  return issues;
}

/**
 * Builder estrito para NOVOS registros contratuais (Stage B):
 * 1. valida os valores críticos no spec ANTES de construir (sem `?? 0`);
 * 2. roda `validateFirmContract` (sem enfraquecer a validação existente);
 * 3. só materializa `PropFirmPreset` quando completo.
 */
export function buildStrictFirmPreset(spec: FirmSeedSpec): StrictPresetBuildResult {
  const issues = strictSpecIssues(spec);
  if (issues.length > 0) return { ok: false, issues };
  const preset = buildFirmPreset(spec);
  const validation = validateFirmContract(preset);
  if (!validation.isCompleteForSimulation) {
    return { ok: false, issues: validation.missingCriticalFields };
  }
  return { ok: true, preset };
}

/**
 * Safely migrates legacy v1 flat PropFirmPreset objects (e.g. from older localStorage)
 * to the normalized contractual schema without losing custom user data.
 */
export function normalizePropFirmPreset(raw: Partial<PropFirmPreset> & { id: string; name: string; model: string }): PropFirmPreset {
  if (raw.pricing && raw.evaluationRules && raw.fundedRules) {
    // O campo flat é apenas compatibilidade. Quando o registro estruturado
    // declara null, não podemos reintroduzir o zero legado na migração.
    return {
      ...raw,
      activationFeeUsd: raw.pricing.activationFee.value,
    } as PropFirmPreset;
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
  const status: VerificationStatus = raw.isCustom ? 'user_assumed' : 'historical';
  // Num registro flat antigo, zero não distingue "sem taxa" de "não publiei".
  // Preserve valores positivos como históricos; zero/ausente vira desconhecido.
  // Um zero deliberado pode ser declarado novamente pelo formulário editável.
  const legacyActFee = raw.activationFeeUsd;
  const actFee: number | null =
    typeof legacyActFee === 'number' && legacyActFee > 0 ? legacyActFee : null;
  const actFeeStatus: VerificationStatus = actFee !== null ? status : 'missing';
  const actFeeMissingReason =
    actFee === null
      ? 'Registro legado não comprova que a taxa de ativação seja zero; valor permanece desconhecido'
      : undefined;
  const refund = Boolean(raw.refundOnFirstPayout);
  const consistency = raw.consistencyRulePct ?? null;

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
    lastVerificationDate: raw.lastVerificationDate ?? today,
    verificationStatus: raw.verificationStatus ?? status,
    sourceUrls: raw.sourceUrls ?? [],
    pricing: {
      currency: 'USD',
      evaluationFee: { value: evalFee, status, effectiveDate: today },
      activationFee: {
        value: actFee,
        status: actFeeStatus,
        effectiveDate: today,
        ...(actFeeMissingReason ? { missingReason: actFeeMissingReason } : {}),
      },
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
      permittedStrategies: ['Hedge / Arbitragem: sem informação no contrato (não é permissão)'],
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
 * Audits contractual completeness and integrity so the engine fails closed
 * when critical rules are missing instead of converting unknowns into 0.
 */
export function validateFirmContract(firm: PropFirmPreset): ContractualValidationResult {
  const missingCriticalFields: string[] = [];
  const unverifiedWarnings: string[] = [];
  const userAssumedFields: string[] = [];
  /** Campos por motivo da dúvida, para um motivo comum virar um aviso só. */
  const uncertainFields = new Map<string, string[]>();

  const inspect = <T>(label: string, field: ContractualValue<T>, critical: boolean) => {
    if (!field || typeof field !== 'object') {
      if (critical) missingCriticalFields.push(`${label}: valor crítico ausente`);
      return;
    }
    if (field.uncertainApplicability) {
      const { reason, earliestSourceDate } = field.uncertainApplicability;
      const fields = uncertainFields.get(reason) ?? [];
      uncertainFields.set(reason, [...fields, `${label}, fonte de ${earliestSourceDate}`]);
    }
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

  const inspectNumeric = (
    label: string,
    field: ContractualValue<number> | undefined,
    rule: { positive?: boolean; nonNegative?: boolean; integer?: boolean; max?: number } = {},
    critical = true,
  ) => {
    if (!field || typeof field !== 'object') {
      if (critical) missingCriticalFields.push(`${label}: valor crítico ausente`);
      return;
    }
    // `inspect` already records a missing-status field; avoid duplicate
    // diagnostics while still rejecting null/unverified active inputs.
    if (field.status === 'missing') return;
    const value = field.value;
    if (value === null || value === undefined) {
      // A critical numeric facet cannot be replaced by a fallback. Optional
      // facets use critical=false and retain their explicit-null semantics.
      if (critical) missingCriticalFields.push(`${label}: valor crítico ausente`);
      return;
    }
    const invalid =
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      (rule.positive && value <= 0) ||
      (rule.nonNegative && value < 0) ||
      (rule.integer && !Number.isInteger(value)) ||
      (rule.max !== undefined && value > rule.max);
    if (invalid && critical) {
      missingCriticalFields.push(`${label}: valor numérico ausente ou inválido`);
    }
  };

  inspect('Taxa de Avaliação (T)', firm.pricing.evaluationFee, true);
  inspectNumeric('Taxa de Avaliação (T)', firm.pricing.evaluationFee, { nonNegative: true });
  // R3.2: as PAs da Apex declaram ativação obrigatória, mas o valor não está
  // disponível. Não é zero nem uma taxa inferred: sem ela a jornada funded não
  // pode ser certificada. This is deliberately scoped to the reviewed Apex PA
  // presets; other presets keep their historical, separately documented behavior.
  inspect(
    'Taxa de Ativação Funded',
    firm.pricing.activationFee,
    firm.id === 'apex-25k-eod' || firm.id === 'apex-50k-eod-pa'
  );
  inspect('Meta Fase 1', firm.evaluationRules.phase1TargetUsd, true);
  inspect('Drawdown Máximo (Avaliação)', firm.evaluationRules.maxDrawdown.amountUsd, true);
  inspectNumeric(
    'Drawdown Máximo (Avaliação)',
    firm.evaluationRules.maxDrawdown.amountUsd,
    { positive: true },
  );
  inspect('Drawdown Máximo (Funded)', firm.fundedRules.maxDrawdown.amountUsd, true);
  inspectNumeric(
    'Drawdown Máximo (Funded)',
    firm.fundedRules.maxDrawdown.amountUsd,
    { positive: true },
  );
  inspect('Profit Split (%)', firm.fundedRules.profitSplitPct, true);
  inspectNumeric('Profit Split (%)', firm.fundedRules.profitSplitPct, {
    positive: true,
    max: 100,
  });
  inspect('Consistência (Avaliação)', firm.evaluationRules.consistency.pct, false);
  inspect('Consistência (Funded)', firm.fundedRules.consistency.pct, false);
  inspect('Buffer de Lucro (Funded)', firm.fundedRules.profitBufferUsd, false);
  if (firm.fundedRules.minimumBalanceToRequestUsd) {
    inspect('Saldo Mínimo para Solicitar (Funded)', firm.fundedRules.minimumBalanceToRequestUsd, false);
  }
  inspect('Mín. Dias Lucrativos (Payout)', firm.fundedRules.minProfitableDays, false);
  inspect('Lucro Mínimo Diário (Payout)', firm.fundedRules.minDailyProfitUsd, false);
  inspect('Teto de Payout', firm.fundedRules.maxPayoutUsd, false);

  if (firm.evaluationRules.dailyLossLimit.methodology === 'unknown') {
    missingCriticalFields.push(
      'Metodologia de Daily Loss na Avaliação desconhecida (regra não pode ser aplicada)'
    );
  } else if (firm.evaluationRules.dailyLossLimit.methodology !== 'none') {
    if (firm.evaluationRules.dailyLossLimit.amountUsd.status === 'missing') {
      missingCriticalFields.push('Valor do Daily Loss na Avaliação ausente no contrato');
    }
    inspectNumeric(
      'Valor do Daily Loss na Avaliação',
      firm.evaluationRules.dailyLossLimit.amountUsd,
      { nonNegative: true },
    );
  }
  if (firm.fundedRules.dailyLossLimit.methodology === 'unknown') {
    missingCriticalFields.push(
      'Metodologia de Daily Loss na Funded desconhecida (regra não pode ser aplicada)'
    );
  } else if (firm.fundedRules.dailyLossLimit.methodology !== 'none') {
    if (firm.fundedRules.dailyLossLimit.amountUsd.status === 'missing') {
      missingCriticalFields.push('Valor do Daily Loss na Funded ausente no contrato');
    }
    inspectNumeric(
      'Valor do Daily Loss na Funded',
      firm.fundedRules.dailyLossLimit.amountUsd,
      { nonNegative: true },
    );
  }

  // Tiered DLL is a complete rule table, not an optional display detail. If a
  // caller supplies one, an absent/invalid table must not fall back to the
  // base amount and silently relax the published limit.
  for (const [phase, rule] of [
    ['Avaliação', firm.evaluationRules.dailyLossLimit],
    ['Funded', firm.fundedRules.dailyLossLimit],
  ] as const) {
    const tiered = rule.tieredDailyLoss;
    if (!tiered) continue;
    const tiers = tiered.tiers;
    const validTiers =
      Array.isArray(tiers) &&
      tiers.length > 0 &&
      tiers.every(
        (tier) =>
          Number.isFinite(tier.fromProfitUsd) &&
          tier.fromProfitUsd >= 0 &&
          Number.isFinite(tier.dailyLossLimitUsd) &&
          tier.dailyLossLimitUsd > 0
      ) &&
      tiers.every((tier, index) => index === 0 || tier.fromProfitUsd > tiers[index - 1]!.fromProfitUsd);
    if (tiered.status === 'missing' || !validTiers || !tiered.sourceUrl) {
      missingCriticalFields.push(
        `Tabela de Daily Loss por-tier na ${phase} ausente ou inválida no contrato`
      );
    } else if (tiered.status !== 'verified') {
      unverifiedWarnings.push(`Tabela de Daily Loss por-tier na ${phase} pendente de verificação oficial`);
    }
  }

  // B-04 (critério 3): target do preset ausente/zero → os engines usam o valor
  // informado pelo usuário (`arbitrageInputs.totalTargetUsd`) — fallback que
  // antes era silencioso, agora vira warning (mesma condição dos engines:
  // `(evaluationRules.value ?? raw) > 0`, senão fallback).
  const effectiveTarget = firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd;
  if (!(effectiveTarget > 0)) {
    unverifiedWarnings.push(
      'Target do preset ausente — a simulação usa o valor informado pelo usuário'
    );
  }

  // B-04/Q-09: se teto percentual e buffer são ambos relevantes, a base do
  // percentual muda o resultado — exige verificação explícita (nunca silêncio).
  // Com buffer = 0 as bases são equivalentes (max(0, lucro − 0)), então não há
  // premissa com consequência numérica e nenhum warning é necessário.
  const pctField = firm.fundedRules.maxWithdrawalPct;
  const bufferField = firm.fundedRules.profitBufferUsd;
  if ((pctField.value ?? 0) > 0 && (bufferField.value ?? 0) > 0) {
    const baseField = firm.fundedRules.maxWithdrawalPctBase;
    if (!baseField || baseField.value === null || baseField.status !== 'verified') {
      unverifiedWarnings.push(
        'Base do teto de saque não verificada — o motor usa o lucro acima do buffer; confirme se o firmante aplica o percentual sobre o lucro total'
      );
    }
  }

  const ruleCaveats = [...uncertainFields].map(
    ([reason, fields]) => `Versão da conta não confirmada: ${reason} (${fields.join('; ')})`
  );
  if (
    firm.fundedRules.maxTotalPayoutsUsd &&
    firm.fundedRules.maxTotalPayoutsBasis?.status !== 'verified'
  ) {
    ruleCaveats.push(
      'Premissa operacional: o teto total de saques soma valores brutos (antes do split); a fonte oficial não diz se o teto é bruto ou líquido'
    );
  }
  unverifiedWarnings.push(...ruleCaveats);

  return {
    isCompleteForSimulation: missingCriticalFields.length === 0,
    missingCriticalFields,
    unverifiedWarnings,
    userAssumedFields,
    ruleCaveats,
  };
}
