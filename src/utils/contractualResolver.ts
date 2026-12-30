/**
 * Stage B · Resolução determinística e PURA das regras contratuais por
 * tamanho de conta. Sem `Date.now()`, sem estado mutável — mesmos inputs ⇒
 * mesmos outputs.
 *
 * Semântica §3.4:
 * - fontes aplicáveis: override do TAMAHO (se presente) · PROGRAM (somente
 *   se o tamanho está em `coveredAccountSizes` e firm+versão conferem) ·
 *   FIRMA (somente quando `status === 'verified'` — universalidade exige
 *   evidência);
 * - override `verified` do tamanho vence (regra 1);
 * - override `missing` explícito retém o valor desconhecido (regra 7);
 * - valores divergentes SEM override verificado ⇒ `conflict` EXPLÍCITO com
 *   `conflictSources` (nunca seleção silenciosa);
 * - sem fonte aplicável ⇒ `missing` / `source: 'none'` (nunca valor inventado);
 * - a evidência é REFERENCIADA por ids (nunca duplicada entre escopos);
 * - contaminação entre irmãos é impossível por construção: o resolver
 *   recebe UM registro de tamanho e devolve UM resultado (nunca escreve
 *   de volta no registro nem em outro tamanho).
 *
 * Mecanismo da demonstração obrigatória: uma regra EOD (`dailyLossMethodology`)
 * registrada no PROGRAMA com evidência é materializada em CADA tamanho coberto
 * com o MESMO id de evidência — a evidência aparece uma vez no programa e é
 * referenciada N vezes pelos presets; os tamanhos NÃO cobertos não herdam.
 */
import type {
  AccountSizeContractRecord,
  FirmScopeRules,
  PropFirmProgram,
  ResolvedContractualRecord,
  ResolvedRule,
  ResolvedSharedRules,
  RuleSourceContribution,
  SharedContractualRules,
  SharedRuleFacet,
} from '../types/contractualCatalog';
import type {
  ContractualScope,
  PropFirmProgram as ProgramType,
} from '../types/contractualCatalog';
import type {
  ConsistencyMethodology,
  ConsistencyRule,
  ContractualValue,
  DailyLossMethodology,
  DailyLossRule,
  DrawdownMethodology,
  DrawdownRule,
  VerificationStatus,
} from '../types/quant';
import {
  FirmSeedSpec,
  buildStrictFirmPreset,
} from './contractual';
import {
  newAccountPresetId,
  programVersionKeyString,
  contractualRecordKeyString,
} from './contractualCatalog';
import type { StrictPresetBuildResult } from './contractual';

// ---------------------------------------------------------------------------
// Facetas compartilhadas
// ---------------------------------------------------------------------------

/** Lista fechada e tipada das facetas compartilhadas (§3.4). */
export const SHARED_RULE_FACETS = [
  'drawdownMethodology',
  'drawdownBasis',
  'dailyLossMethodology',
  'consistencyMethodology',
  'breachMode',
  'newsTradingRestricted',
  'weekendHoldingRestricted',
  'permittedStrategies',
] as const satisfies readonly SharedRuleFacet[];

// ---------------------------------------------------------------------------
// Fontes
// ---------------------------------------------------------------------------

interface Contribution {
  scope: ContractualScope;
  ref: string;
  status: VerificationStatus;
  value: unknown;
  evidenceRefs: readonly string[];
}

function statusRank(status: VerificationStatus): number {
  switch (status) {
    case 'verified':
      return 6;
    case 'calibrated':
      return 5;
    case 'historical':
      return 4;
    case 'user_assumed':
      return 3;
    case 'unverified':
      return 2;
    case 'missing':
      return 1;
    case 'conflict':
      return 0;
    default:
      return 0;
  }
}

/** Especificidade: conta > programa > firma. */
function specificityRank(scope: ContractualScope): number {
  if (scope === 'account_size') return 3;
  if (scope === 'program') return 2;
  return 1;
}

/** Comparação canônica (JSON) — determinística; ordem de array importa. */
function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function toContribution(
  scope: ContractualScope,
  ref: string,
  rule: { value: unknown; status: VerificationStatus; evidenceRefs: readonly string[] },
): Contribution {
  return { scope, ref, status: rule.status, value: rule.value, evidenceRefs: rule.evidenceRefs };
}

function conflictSources(contributions: readonly Contribution[]): RuleSourceContribution[] {
  return contributions.map((c) => ({
    scope: c.scope,
    ref: c.ref,
    value: c.value,
    status: c.status,
    evidenceRefs: [...c.evidenceRefs],
  }));
}

function conflictResult(contributions: readonly Contribution[]): ResolvedRule<never> {
  const refs: string[] = [];
  for (const c of contributions) {
    for (const r of c.evidenceRefs) if (!refs.includes(r)) refs.push(r);
  }
  return {
    value: null,
    status: 'conflict',
    source: 'none',
    evidenceRefs: refs,
    conflictSources: conflictSources(contributions),
  };
}

/**
 * Aplica a semântica §3.4 a uma faceta. `programApplies` controla se o
 * programa participa (cobertura + firm + versão verificadas pelo chamador).
 */
function resolveFacet(
  contributions: readonly Contribution[],
): ResolvedRule<unknown> {
  if (contributions.length === 0) {
    return { value: null, status: 'missing', source: 'none', evidenceRefs: [] };
  }
  if (contributions.some((c) => c.status === 'conflict')) {
    return conflictResult(contributions);
  }

  const account = contributions.find((c) => c.scope === 'account_size');
  const others = contributions.filter((c) => c.scope !== 'account_size');

  const refsOf = (cs: readonly Contribution[]): string[] => {
    const refs: string[] = [];
    for (const c of cs) for (const r of c.evidenceRefs) if (!refs.includes(r)) refs.push(r);
    return refs;
  };

  const buildWinner = (
    winner: Contribution,
    supporting: readonly Contribution[],
  ): ResolvedRule<unknown> => {
    const inheritedFrom =
      winner.scope === 'program' || winner.scope === 'firm'
        ? { scope: winner.scope as 'program' | 'firm', ref: winner.ref }
        : undefined;
    return {
      value: winner.value,
      status: winner.status,
      source: winner.scope,
      ...(inheritedFrom ? { inheritedFrom } : {}),
      evidenceRefs: refsOf(supporting),
    };
  };

  if (account) {
    if (account.status === 'verified') {
      // Regra 1: override verificado do tamanho vence.
      return buildWinner(account, [account]);
    }
    if (account.status === 'missing') {
      // Regra 7: `missing` explícito retém o desconhecido (nunca preenche).
      return {
        value: null,
        status: 'missing',
        source: 'account_size',
        evidenceRefs: refsOf([account]),
      };
    }
    // Override não-verificado: vence SOMENTE se não divergir das demais.
    const divergent = others.filter((c) => c.status !== 'missing' && !sameValue(c.value, account.value));
    if (divergent.length > 0) {
      return conflictResult([account, ...divergent]);
    }
    // Valor igual entre fontes — vence a de maior status (especificidade em empate).
    const all = [...contributions];
    all.sort(
      (a, b) =>
        statusRank(b.status) - statusRank(a.status) ||
        specificityRank(b.scope) - specificityRank(a.scope),
    );
    const winner = all[0];
    const supporting = all.filter((c) => sameValue(c.value, winner.value) && c.status !== 'missing');
    return buildWinner(winner, supporting);
  }

  // Sem override de tamanho: regra do programa (coberto) e/ou da firma.
  const withValue = contributions.filter((c) => c.status !== 'missing' && c.value !== null);
  if (withValue.length === 0) {
    // Regra 7: nenhuma fonte aplica ⇒ valor desconhecido.
    return {
      value: null,
      status: 'missing',
      source: 'none',
      evidenceRefs: refsOf(contributions),
    };
  }
  const distinct: unknown[] = [];
  for (const c of withValue) {
    if (!distinct.some((d) => sameValue(d, c.value))) distinct.push(c.value);
  }
  if (distinct.length > 1) {
    // Divergência entre fontes sem override verificado ⇒ conflito explícito.
    return conflictResult(withValue);
  }
  const sorted = [...withValue].sort(
    (a, b) =>
      statusRank(b.status) - statusRank(a.status) ||
      specificityRank(b.scope) - specificityRank(a.scope),
  );
  return buildWinner(sorted[0], withValue);
}

// ---------------------------------------------------------------------------
// Resolver
// ---------------------------------------------------------------------------

export interface ResolveInput {
  firm: FirmScopeRules;
  program: PropFirmProgram | null;
  account: AccountSizeContractRecord;
}

/**
 * Determina se o programa participa da resolução deste tamanho:
 * mesma firma, mesma versão contratual e tamanho explicitamente coberto.
 * Programa de OUTRA firma (cross-firm) ou de versão divergente não aplica.
 */
export function programAppliesTo(
  program: PropFirmProgram | null,
  firmId: string,
  contractVersion: string,
  accountSize: number,
): boolean {
  return (
    program !== null &&
    program.firmId === firmId &&
    program.contractVersion === contractVersion &&
    program.coveredAccountSizes.includes(accountSize)
  );
}

/**
 * Resolver puro: materializa as 8 facetas compartilhadas para UM registro
 * de tamanho. NUNCA muta `firm`/`program`/`account`.
 */
export function resolveContractualRecord(input: ResolveInput): ResolvedContractualRecord {
  const { firm, program, account } = input;
  const key = account.key;
  const programOk = programAppliesTo(program, firm.firmId, key.contractVersion, key.accountSize);
  const firmOk = firm.firmId === key.firmId;

  /**
   * Resolve as 8 facetas com as camadas: fase do tamanho > tamanho (ambas as
   * fases) > fase do programa > programa > firma. Camadas de fase vazias
   * reproduzem exatamente a resolução base do Stage B.
   */
  const resolveLayer = (
    accountPhase: Partial<SharedContractualRules> | undefined,
    programPhase: SharedContractualRules | undefined,
  ): ResolvedSharedRules => {
    const entries = SHARED_RULE_FACETS.map((facet) => {
      const contributions: Contribution[] = [];
      const override = accountPhase?.[facet] ?? account.sharedRuleOverrides?.[facet];
      if (override) {
        contributions.push(
          toContribution('account_size', contractualRecordKeyString(key), override),
        );
      }
      if (programOk && program) {
        const rule = programPhase?.[facet] ?? program.sharedRules[facet];
        if (rule) {
          contributions.push(toContribution('program', programVersionKeyString(program), rule));
        }
      }
      if (firmOk) {
        const rule = firm.sharedRules[facet];
        // Firma só participa quando universalidade é ESTABELECIDA (verified).
        if (rule && rule.status === 'verified') {
          contributions.push(toContribution('firm', firm.firmId, rule));
        }
      }
      return [facet, resolveFacet(contributions)] as const;
    });
    return Object.fromEntries(entries) as ResolvedSharedRules;
  };

  const sharedRules = resolveLayer(undefined, undefined);
  const phases: ResolvedContractualRecord['phases'] = {
    evaluation: resolveLayer(
      account.phaseSharedRuleOverrides?.evaluation,
      program?.sharedRulesByPhase?.evaluation,
    ),
    funded: resolveLayer(
      account.phaseSharedRuleOverrides?.funded,
      program?.sharedRulesByPhase?.funded,
    ),
  };

  return {
    key: { ...key },
    programRef: programOk && program
      ? {
          firmId: program.firmId,
          programId: program.programId,
          contractVersion: program.contractVersion,
        }
      : null,
    sharedRules,
    phases,
  };
}

// ---------------------------------------------------------------------------
// Materializador
// ---------------------------------------------------------------------------

export interface MaterializeInput {
  /** Saída do resolver para ESTE registro (ou null — o resolver é chamado aqui). */
  resolved: ResolvedContractualRecord;
  account: AccountSizeContractRecord;
  program: PropFirmProgram | null;
  firm: FirmScopeRules;
}

export type MaterializeResult = StrictPresetBuildResult;

/** Converte ScopedRuleValue → ContractualValue (evidência por referência). */
function toContractualValue<T>(
  scoped: { value: T | null; status: VerificationStatus; evidenceRefs: string[]; collectedAt: string; effectiveDate?: string },
): ContractualValue<T> {
  const effectiveDate = scoped.effectiveDate ?? scoped.collectedAt;
  return {
    value: scoped.value,
    status: scoped.status,
    effectiveDate,
    lastVerifiedDate: scoped.status === 'verified' ? effectiveDate : undefined,
    evidenceRefs: [...scoped.evidenceRefs],
  };
}

function unionEvidenceUrls(
  account: AccountSizeContractRecord,
  program: PropFirmProgram | null,
  firm: FirmScopeRules,
  programOk: boolean,
): string[] {
  const urls: string[] = [];
  const add = (u: string): void => {
    if (u && !urls.includes(u)) urls.push(u);
  };
  for (const ev of account.evidence) add(ev.sourceUrl);
  if (programOk && program) for (const ev of program.evidence) add(ev.sourceUrl);
  for (const ev of firm.evidence) add(ev.sourceUrl);
  return urls;
}

/**
 * Materializa um `PropFirmPreset` de tamanho novo A partir de resolved+account.
 *
 * Invariante (decisão obrigatória 3): a checagem `buildStrictFirmPreset`
 * falha visivelmente quando qualquer valor crítico está ausente — nenhum
 * `?? 0`/`?? 80` escapa para o registro materializado. Incompletude NUNCA é
 * convertida em valor default.
 *
 * Invariante (decisão obrigatória 1): o relógio de reset vem do registro do
 * tamanho com `resetClockStatus` sempre declarado.
 *
 * Viabilidade/arquitetura de apresentação NUNCA é herdada (§3.9).
 */
export function materializePreset(input: MaterializeInput): MaterializeResult {
  const { resolved, account, program, firm } = input;
  const key = account.key;

  if (
    resolved.key.firmId !== key.firmId ||
    resolved.key.programId !== key.programId ||
    resolved.key.accountSize !== key.accountSize ||
    resolved.key.contractVersion !== key.contractVersion
  ) {
    return { ok: false, issues: ['resolved.key não corresponde ao registro materializado'] };
  }

  const issues: string[] = [];
  // Stage C: avaliação e funded resolvem POR FASE (camada `phases`).
  const rEval = resolved.phases.evaluation;
  const rFunded = resolved.phases.funded;

  const req = <T>(rule: ResolvedRule<T>, label: string): T => {
    if (rule.status === 'conflict') {
      issues.push(`${label}: regra em conflito entre fontes`);
      return null as unknown as T;
    }
    if (rule.value === null || rule.value === undefined) {
      issues.push(`${label}: sem valor resolvido (incompleto — nunca defaultado)`);
      return null as unknown as T;
    }
    return rule.value;
  };

  const drawdownMethodologyEval = req(rEval.drawdownMethodology, 'Metodologia de drawdown (avaliação)') as DrawdownMethodology | null;
  const drawdownMethodologyFunded = req(rFunded.drawdownMethodology, 'Metodologia de drawdown (funded)') as DrawdownMethodology | null;
  const drawdownBasisEval = req(rEval.drawdownBasis, 'Basis do drawdown (avaliação)') as 'balance' | 'equity' | null;
  const drawdownBasisFunded = req(rFunded.drawdownBasis, 'Basis do drawdown (funded)') as 'balance' | 'equity' | null;
  const dailyLossMethodologyEval = req(rEval.dailyLossMethodology, 'Metodologia de daily loss (avaliação)') as
    | DailyLossMethodology
    | null;
  const dailyLossMethodologyFunded = req(rFunded.dailyLossMethodology, 'Metodologia de daily loss (funded)') as
    | DailyLossMethodology
    | null;
  const consistencyMethodologyEval = rEval.consistencyMethodology.value as ConsistencyMethodology | null;
  const consistencyMethodologyFunded = rFunded.consistencyMethodology.value as ConsistencyMethodology | null;
  const breachModeEval = rEval.breachMode.value as 'hard' | 'soft' | null;
  const breachModeFunded = rFunded.breachMode.value as 'hard' | 'soft' | null;

  if (issues.length > 0) return { ok: false, issues };

  if (dailyLossMethodologyEval === null || dailyLossMethodologyFunded === null) {
    return { ok: false, issues: ['Metodologia de daily loss sem valor resolvido'] };
  }

  // Consistência interna por fase (espelho do §8 de audit-data).
  for (const [phase, pctScoped, method] of [
    ['Avaliação', account.evaluation.consistencyPct, consistencyMethodologyEval],
    ['Funded', account.funded.consistencyPct, consistencyMethodologyFunded],
  ] as const) {
    if (method === 'none' && pctScoped.value !== null) {
      issues.push(`Consistência na ${phase}: methodology none exige pct null`);
    }
    if (method !== 'unknown' && method !== 'none' && pctScoped.value === null) {
      issues.push(`Consistência na ${phase}: methodology ${method} exige pct`);
    }
  }

  if (breachModeEval === 'soft' && !account.dailyLossSoftBreach) {
    issues.push('breachMode soft (avaliação) sem parâmetros declarados no registro do tamanho');
  }
  if (breachModeFunded === 'soft' && !account.dailyLossSoftBreach) {
    issues.push('breachMode soft (funded) sem parâmetros declarados no registro do tamanho');
  }

  if (issues.length > 0) return { ok: false, issues };

  const clock = account.dailyLossResetClock;
  const drawdownLock = account.evaluation.drawdownLockOffsetUsd ?? null;
  const drawdownLockFunded = account.funded.drawdownLockOffsetUsd ?? null;
  if (String(drawdownMethodologyEval).endsWith('_locked') && (drawdownLock?.value ?? null) === null) {
    issues.push('metodologia de drawdown locked sem lockOffsetUsd declarado');
  }
  if (String(drawdownMethodologyFunded).endsWith('_locked') && (drawdownLockFunded?.value ?? null) === null) {
    issues.push('metodologia de drawdown funded locked sem lockOffsetUsd declarado');
  }
  // Regra de ciclo declarada sem valor confirmado bloqueia: ignorá-la liberaria
  // saques que o contrato não permite.
  for (const [label, rule] of [
    ['lockAfterFirstPayout', account.funded.lockAfterFirstPayout],
    ['requireCycleNetProfit', account.funded.requireCycleNetProfit],
    ['cycleProfitGoalUsd.first', account.funded.cycleProfitGoalUsd?.first],
    ['cycleProfitGoalUsd.subsequent', account.funded.cycleProfitGoalUsd?.subsequent],
    ['maxPayoutCount', account.funded.maxPayoutCount],
    ['dailyLossScaling', account.funded.dailyLossScaling],
    ...(account.funded.payoutCapSchedule ?? []).map(
      (tier) => [`payoutCapSchedule[${tier.fromPayout}]`, tier.capUsd] as const,
    ),
  ] as const) {
    if (rule && (rule.value === null || rule.status !== 'verified')) {
      issues.push(`${label} declarado sem valor verificado (${rule.status})`);
    }
  }
  if (issues.length > 0) return { ok: false, issues };

  const basisStatusOf = (
    rule: ResolvedRule<'balance' | 'equity'>,
  ): 'evidenced' | 'unevidenced' | 'conflict' =>
    rule.status === 'conflict'
      ? 'conflict'
      : rule.status === 'verified' && rule.evidenceRefs.length > 0
      ? 'evidenced'
      : 'unevidenced';
  const basisStatusEval = basisStatusOf(rEval.drawdownBasis);
  const basisStatusFunded = basisStatusOf(rFunded.drawdownBasis);

  const clockStatus = clock.clockStatus;
  const softBreachParams = account.dailyLossSoftBreach;
  const softBreachSpec =
    breachModeEval === 'soft' || breachModeFunded === 'soft'
      ? {
          softBreach: {
            maxOccurrences: softBreachParams?.maxOccurrences ?? null,
            windowDays: softBreachParams?.windowDays ?? null,
          },
        }
      : {};

  const dailyLossEval: DailyLossRule = {
    amountUsd: toContractualValue(account.evaluation.dailyLossAmountUsd),
    methodology: dailyLossMethodologyEval,
    resetTime: clock.time,
    timezone: clock.timezone,
    resetClockStatus: clockStatus,
    breachMode: breachModeEval ?? 'hard',
    ...(breachModeEval === 'soft' ? softBreachSpec : {}),
  };
  const dailyLossFunded: DailyLossRule = {
    amountUsd: toContractualValue(account.funded.dailyLossAmountUsd),
    methodology: dailyLossMethodologyFunded,
    resetTime: clock.time,
    timezone: clock.timezone,
    resetClockStatus: clockStatus,
    breachMode: breachModeFunded ?? 'hard',
    ...(breachModeFunded === 'soft' ? softBreachSpec : {}),
    ...(account.funded.dailyLossScaling?.value ? { scaling: account.funded.dailyLossScaling.value } : {}),
  };

  const drawdownEval: DrawdownRule = {
    amountUsd: toContractualValue(account.evaluation.drawdownAmountUsd),
    methodology: drawdownMethodologyEval as DrawdownMethodology,
    basis: drawdownBasisEval as 'balance' | 'equity',
    lockOffsetUsd: drawdownLock?.value ?? null,
    basisStatus: basisStatusEval,
  };
  const drawdownFunded: DrawdownRule = {
    amountUsd: toContractualValue(account.funded.drawdownAmountUsd),
    methodology: drawdownMethodologyFunded as DrawdownMethodology,
    basis: drawdownBasisFunded as 'balance' | 'equity',
    lockOffsetUsd: drawdownLockFunded?.value ?? null,
    basisStatus: basisStatusFunded,
    ...(account.funded.lockAfterFirstPayout?.value ? { lockAfterFirstPayout: true } : {}),
  };

  const consistencyEval: ConsistencyRule = {
    pct: toContractualValue(account.evaluation.consistencyPct),
    methodology: consistencyMethodologyEval ?? 'unknown',
  };
  const consistencyFunded: ConsistencyRule = {
    pct: toContractualValue(account.funded.consistencyPct),
    methodology: consistencyMethodologyFunded ?? 'unknown',
  };

  const spec: FirmSeedSpec = {
    // planId legado recebe a id ANTICOLISÃO (`{firmId}-{programId}-{size}`):
    // o storage v1 usa planId como chave. A identidade de PROGRAMA continua
    // `firmId + programId + contractVersion` (decisão obrigatória 4).
    id: newAccountPresetId(key),
    firmId: key.firmId,
    planId: newAccountPresetId(key),
    accountSize: key.accountSize,
    name: firm.firmName,
    model: account.model,
    contractVersion: key.contractVersion,
    effectiveDate: account.effectiveDate ?? account.collectedAt,
    lastVerificationDate: account.collectedAt,
    sourceUrls: unionEvidenceUrls(
      account,
      program,
      firm,
      programAppliesTo(program, key.firmId, key.contractVersion, key.accountSize),
    ),
    verificationStatus: account.verificationStatus,
    viability: account.viability,
    category: account.category,
    evaluationType: account.evaluationType,
    rulesSummary: account.rulesSummary,
    ...(account.operationalAlert !== undefined
      ? { operationalAlert: account.operationalAlert }
      : {}),
    ...(account.positionLimits !== undefined ? { positionLimits: account.positionLimits } : {}),
    pricing: {
      currency: 'USD',
      evaluationFee: toContractualValue(account.pricing.evaluationFee),
      activationFee: toContractualValue(account.pricing.activationFee),
      resetFee: toContractualValue(account.pricing.resetFee),
      monthlySubscription: toContractualValue(account.pricing.monthlySubscription),
    },
    evaluationRules: {
      phase1TargetUsd: toContractualValue(account.evaluation.phase1TargetUsd),
      phase2TargetUsd: toContractualValue(account.evaluation.phase2TargetUsd),
      minTradingDays: toContractualValue(account.evaluation.minTradingDays),
      maxTradingDays: toContractualValue(account.evaluation.maxTradingDays),
      dailyLossLimit: dailyLossEval,
      maxDrawdown: drawdownEval,
      consistency: consistencyEval,
      permittedStrategies: (rEval.permittedStrategies.value as string[] | null) ?? [],
      newsTradingRestricted: (rEval.newsTradingRestricted.value as boolean | null) ?? null,
      weekendHoldingRestricted: (rEval.weekendHoldingRestricted.value as boolean | null) ?? null,
    },
    fundedRules: {
      profitSplitPct: toContractualValue(account.funded.profitSplitPct),
      dailyLossLimit: dailyLossFunded,
      maxDrawdown: drawdownFunded,
      consistency: consistencyFunded,
      profitBufferUsd: toContractualValue(account.funded.profitBufferUsd),
      minProfitableDays: toContractualValue(account.funded.minProfitableDays),
      minDailyProfitUsd: toContractualValue(account.funded.minDailyProfitUsd),
      minWithdrawalUsd: toContractualValue(account.funded.minWithdrawalUsd),
      maxPayoutUsd: toContractualValue(account.funded.maxPayoutUsd),
      ...(account.funded.maxWithdrawalPctBase
        ? { maxWithdrawalPctBase: toContractualValue(account.funded.maxWithdrawalPctBase) }
        : {}),
      maxWithdrawalPct: toContractualValue(account.funded.maxWithdrawalPct),
      payoutFrequency: account.funded.payoutFrequency,
      payoutCycleDays: toContractualValue(account.funded.payoutCycleDays),
      refundOnFirstPayout: toContractualValue(account.funded.refundOnFirstPayout),
      ...(account.funded.refundOnPayoutNumber !== undefined
        ? { refundOnPayoutNumber: toContractualValue(account.funded.refundOnPayoutNumber) }
        : {}),
      ...(account.funded.requireCycleNetProfit?.value ? { requireCycleNetProfit: true } : {}),
      ...(account.funded.payoutCapSchedule
        ? {
            payoutCapSchedule: account.funded.payoutCapSchedule.map((tier) => ({
              fromPayout: tier.fromPayout,
              capUsd: toContractualValue(tier.capUsd),
            })),
          }
        : {}),
      ...(account.funded.maxPayoutCount
        ? { maxPayoutCount: toContractualValue(account.funded.maxPayoutCount) }
        : {}),
      ...(account.funded.scalingPlan ? { scalingPlan: account.funded.scalingPlan } : {}),
      ...(account.funded.cycleProfitGoalUsd
        ? {
            cycleProfitGoalUsd: {
              first: toContractualValue(account.funded.cycleProfitGoalUsd.first),
              subsequent: toContractualValue(account.funded.cycleProfitGoalUsd.subsequent),
            },
          }
        : {}),
    },
  };

  const result = buildStrictFirmPreset(spec);
  if (!result.ok) return result;

  // `buildStrictFirmPreset` só retorna ok quando
  // `validateFirmContract(...).isCompleteForSimulation === true` — a
  // completude fica na validação (fonte única), como nos presets Stage 0.
  return { ok: true, preset: result.preset };
}

/** Conveniência: resolve + materializa em uma chamada pura. */
export function resolveAndMaterialize(input: ResolveInput): MaterializeResult {
  const resolved = resolveContractualRecord(input);
  return materializePreset({
    resolved,
    account: input.account,
    program: input.program,
    firm: input.firm,
  });
}

/** Re-export tipado para consumidores do resolver. */
export type { ProgramType as PropFirmProgram };
