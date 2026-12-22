/**
 * Stage B · Arquitetura de dados contratuais por escopo (Firm / Program /
 * Account size). Complementa — sem substituir — `types/quant.ts`:
 *
 * - `PropFirmPreset` (quant.ts) continua sendo o registro RUNTIME materializado
 *   que os engines consomem. Os tipos daqui descrevem a camada NORMALIZADA:
 *   regras compartilhadas por programa, valores específicos de tamanho,
 *   evidência estruturada, cobertura e histórico append-only.
 * - Nenhum registro dos 49 presets existentes é modificado por estes tipos.
 * - Identidade explícita (decisão obrigatória 4): NUNCA usar `planId` como
 *   identidade de programa — a chave é `firmId + programId + accountSize +
 *   contractVersion` (com proteção contra colisão cross-firm garantida pela
 *   presença de `firmId` em todos os níveis).
 */
import type {
  ArbitrageViability,
  ConsistencyMethodology,
  DailyLossMethodology,
  DrawdownMethodology,
  EvaluationType,
  FacetEvidenceStatus,
  PropFirmCategory,
  PropFirmPreset,
  ScalingPlan,
  VerificationStatus,
  WithdrawalPctBase,
} from './quant';

// ---------------------------------------------------------------------------
// Escopos (§3.1)
// ---------------------------------------------------------------------------

/** Escopo contratual em que uma regra é estabelecida. */
export type ContractualScope = 'firm' | 'program' | 'account_size';

// ---------------------------------------------------------------------------
// Identidade (decisão obrigatória 4)
// ---------------------------------------------------------------------------

/**
 * Chave de um registro contratual por tamanho de conta.
 * `planId` NÃO participa — é identificador legado por-preset, não programa
 * (colisão conhecida: '1step-50k-cfd' em ftmo E onefunded).
 */
export interface ContractualRecordKey {
  firmId: string;
  programId: string;
  accountSize: number;
  contractVersion: string;
}

/** Versão de programa: `firmId + programId + contractVersion` (§3.2). */
export interface ProgramVersionKey {
  firmId: string;
  programId: string;
  contractVersion: string;
}

// ---------------------------------------------------------------------------
// Evidência estruturada (§3.5)
// ---------------------------------------------------------------------------

export type ContractualEvidenceSourceType =
  | 'official_program_page'
  | 'official_help_center'
  | 'official_faq'
  | 'official_terms'
  | 'official_payout_policy'
  | 'official_rulebook'
  | 'official_legal_document'
  /** Lead de pesquisa — NUNCA estabelece regra sozinho (só direciona). */
  | 'third_party_lead';

/**
 * Evidência de uma fonte oficial. Regras:
 * - `collectedAt` (quando coletado) ≠ `effectiveDate` (quando passou a valer);
 * - `sourceUrl` deve apontar à PÁGINA/documento exato (audit Stage D);
 * - campos ausentes (archiveUrl, excerpt, effectiveDate) NUNCA são fabricados;
 * - `contentHash` (SHA-256) é calculado apenas por `makeEvidence` a partir do
 *   conteúdo canônico `sourceUrl + '\n' + excerpt.trim()` — reproduzível.
 */
export interface ContractualEvidence {
  /** Identificador estável — alvo de `evidenceRefs` das regras. */
  id: string;
  scope: ContractualScope;
  sourceType: ContractualEvidenceSourceType;
  sourceUrl: string;
  sourceTitle?: string;
  sourceExcerpt?: string;
  /** ISO YYYY-MM-DD — quando a informação foi coletada. */
  collectedAt: string;
  /** ISO YYYY-MM-DD — vigência da condição (opcional; ≠ coleta). */
  effectiveDate?: string;
  /** Tamanhos cobertos por ESTA evidência (program/firm). Ausente = não declarado. */
  appliesToAccountSizes?: number[];
  archiveUrl?: string;
  contentHash?: string;
  verificationNotes?: string;
}

// ---------------------------------------------------------------------------
// Valores com escopo (§3.4/§3.5)
// ---------------------------------------------------------------------------

/**
 * Valor contratual escopado: status + relações de evidência (refs — os
 * objetos de evidência NUNCA são copiados entre escopos).
 */
export interface ScopedRuleValue<T> {
  value: T | null;
  status: VerificationStatus;
  /** Ids de `ContractualEvidence` que sustentam ESTE valor. */
  evidenceRefs: string[];
  /** ISO YYYY-MM-DD — coleta deste valor. */
  collectedAt: string;
  effectiveDate?: string;
}

/**
 * Regras genuinamente compartilhadas (programa/firma). Um preset materializado
 * recebe estas regras POR HERANÇA quando coberto — sem duplicar a evidência.
 */
export interface SharedContractualRules {
  drawdownMethodology?: ScopedRuleValue<DrawdownMethodology>;
  drawdownBasis?: ScopedRuleValue<'balance' | 'equity'>;
  dailyLossMethodology?: ScopedRuleValue<DailyLossMethodology>;
  consistencyMethodology?: ScopedRuleValue<ConsistencyMethodology>;
  breachMode?: ScopedRuleValue<'hard' | 'soft'>;
  newsTradingRestricted?: ScopedRuleValue<boolean | null>;
  weekendHoldingRestricted?: ScopedRuleValue<boolean | null>;
  permittedStrategies?: ScopedRuleValue<string[]>;
}

/** Facetas que o resolver trata (lista fechada e tipada). */
export type SharedRuleFacet = keyof SharedContractualRules;

// ---------------------------------------------------------------------------
// Registro de escopo FIRM (§3.1)
// ---------------------------------------------------------------------------

export interface FirmScopeRules {
  firmId: string;
  firmName: string;
  collectedAt: string;
  /**
   * Regras universais da firma. Aplicam-se na resolução APENAS quando
   * `status === 'verified'` (universalidade estabelecida por evidência).
   */
  sharedRules: SharedContractualRules;
  evidence: ContractualEvidence[];
}

// ---------------------------------------------------------------------------
// Registro de escopo PROGRAM (§3.2)
// ---------------------------------------------------------------------------

/** Fase contratual — regras podem diferir entre avaliação e funded (Stage C). */
export type ContractualPhase = 'evaluation' | 'funded';

/**
 * Registro normalizado de programa. Identificado por
 * `firmId + programId + contractVersion`. É a fonte CANÔNICA das regras
 * compartilhadas genuínas (ex.: EOD) para os tamanhos EXPLICITAMENTE cobertos.
 */
export interface PropFirmProgram {
  firmId: string;
  programId: string;
  programName: string;
  contractVersion: string;
  effectiveDate?: string;
  collectedAt: string;
  /** Cobertura explícita — sem ela NENHUM tamanho herda regras do programa. */
  coveredAccountSizes: number[];
  /** Regras compartilhadas iguais NAS DUAS fases (ex.: metodologia EOD). */
  sharedRules: SharedContractualRules;
  /**
   * Stage C · descoberto com LucidPro: algumas regras compartilhadas entre
   * tamanhos variam POR FASE (ex.: consistência = ausente na avaliação,
   * 40% na funded). Camada opcional com a MESMA precedência de `sharedRules`
   * (mais específica que ela, menos que um override de tamanho).
   */
  sharedRulesByPhase?: {
    evaluation?: SharedContractualRules;
    funded?: SharedContractualRules;
  };
  evidence: ContractualEvidence[];
  verificationStatus: VerificationStatus;
  /** Append-only: entradas nunca são reescritas (§3.10). */
  history: ContractualHistoryEntry[];
}

// ---------------------------------------------------------------------------
// Registro por TAMANHO de conta (§3.3)
// ---------------------------------------------------------------------------

type CV<T> = ScopedRuleValue<T>;

/** Valores específicos do tamanho na fase de avaliação. */
export interface AccountEvaluationScope {
  phase1TargetUsd: CV<number>;
  phase2TargetUsd: CV<number>;
  minTradingDays: CV<number>;
  maxTradingDays: CV<number>;
  drawdownAmountUsd: CV<number>;
  /** Offset do drawdown locked (obrigatório quando metodologia `*_locked`). */
  drawdownLockOffsetUsd?: CV<number | null>;
  dailyLossAmountUsd: CV<number>;
  consistencyPct: CV<number>;
}

/** Valores específicos do tamanho na fase funded. */
export interface AccountFundedScope {
  drawdownAmountUsd: CV<number>;
  /** Offset do drawdown locked (obrigatório quando metodologia `*_locked`). */
  drawdownLockOffsetUsd?: CV<number | null>;
  dailyLossAmountUsd: CV<number>;
  consistencyPct: CV<number>;
  profitBufferUsd: CV<number>;
  minProfitableDays: CV<number>;
  minDailyProfitUsd: CV<number>;
  minWithdrawalUsd: CV<number>;
  maxPayoutUsd: CV<number>;
  maxWithdrawalPct: CV<number>;
  maxWithdrawalPctBase?: CV<WithdrawalPctBase>;
  payoutFrequency: string;
  payoutCycleDays: CV<number>;
  profitSplitPct: CV<number>;
  refundOnFirstPayout: CV<boolean>;
  refundOnPayoutNumber?: CV<number>;
  /** Regras de ciclo e pós-saque. Declaradas por programa a partir da PRÓPRIA
   *  evidência; ausentes = não aplicadas (nunca herdadas de outro programa). */
  lockAfterFirstPayout?: CV<boolean>;
  requireCycleNetProfit?: CV<boolean>;
  cycleProfitGoalUsd?: { first: CV<number>; subsequent: CV<number> };
  payoutCapSchedule?: { fromPayout: number; capUsd: CV<number> }[];
  maxPayoutCount?: CV<number>;
  /** Daily loss que cresce com o lucro de pico (LucidScale). */
  dailyLossScaling?: CV<{ pctOfPeakProfit: number; activationProfitUsd: number }>;
  scalingPlan?: ScalingPlan;
}

/**
 * Relógio de reset do daily loss DESTE registro. Obrigatório no escopo novo:
 * a provenância (`clockStatus`) é sempre declarada — fallback técnico nunca
 * se passa por informação contratual (decisão obrigatória 1).
 */
export interface ResetClockSpec {
  time: string;
  timezone: string;
  clockStatus: FacetEvidenceStatus;
}

/**
 * Registro contratuais por tamanho de conta — CANÔNICO para valores
 * específicos do tamanho (taxas, metas, montantes, payouts). Identidade:
 * `firmId + programId + accountSize + contractVersion`.
 *
 * Regras compartilhadas NÃO são redeclaradas aqui (exceto overrides
 * explícitos em `sharedRuleOverrides`) — herdam do programa coberto.
 */
export interface AccountSizeContractRecord {
  key: ContractualRecordKey;
  collectedAt: string;
  effectiveDate?: string;
  verificationStatus: VerificationStatus;
  /** Evidência PRÓPRIA deste tamanho (specific values). */
  evidence: ContractualEvidence[];

  // ── apresentação (curada por tamanho; viabilidade NUNCA é herdada §3.9) ──
  model: string;
  category: PropFirmCategory;
  evaluationType: EvaluationType;
  viability: ArbitrageViability;
  rulesSummary: string;
  operationalAlert?: string;
  positionLimits?: PropFirmPreset['positionLimits'];

  // ── valores específicos do tamanho ──
  pricing: {
    evaluationFee: CV<number>;
    activationFee: CV<number>;
    resetFee: CV<number>;
    monthlySubscription: CV<number>;
  };
  evaluation: AccountEvaluationScope;
  funded: AccountFundedScope;
  /** Relógio de reset obrigatório e com provenância declarada. */
  dailyLossResetClock: ResetClockSpec;
  /** Parâmetros do breach soft — exigidos quando o programa declara soft. */
  dailyLossSoftBreach?: {
    maxOccurrences?: number | null;
    windowDays?: number | null;
  };

  /**
   * Overrides DESTE tamanho sobre regras compartilhadas do programa.
   * Um override `verified` vence o programa (§3.4 r1); um override não
   * verificado que diverge gera `conflict` — nunca seleção silenciosa.
   */
  sharedRuleOverrides?: Partial<SharedContractualRules>;
  /**
   * Stage C · overrides DESTE tamanho POR FASE (ex.: LucidPro 25K —
   * daily loss ausente na avaliação mas conflitante na funded).
   * Precedência por faceta: fase do tamanho > tamanho (ambas as fases) >
   * fase do programa > programa > firma.
   */
  phaseSharedRuleOverrides?: {
    evaluation?: Partial<SharedContractualRules>;
    funded?: Partial<SharedContractualRules>;
  };
}

// ---------------------------------------------------------------------------
// Resolução (§3.4)
// ---------------------------------------------------------------------------

/** De onde veio o valor materializado. */
export type ResolvedRuleSource = ContractualScope | 'none';

/** Fonte aplicável que participou da resolução (para conflitos auditáveis). */
export interface RuleSourceContribution {
  scope: ContractualScope;
  /** `firmId`, `programId` ou `keyString` conforme o escopo. */
  ref: string;
  value: unknown;
  status: VerificationStatus;
  evidenceRefs: string[];
}

/**
 * Valor resolvido com procedência preservada:
 * - `source`: escopo vencedor;
 * - `inheritedFrom`: presente quando o valor veio de firm/program;
 * - `evidenceRefs`: refs de TODAS as fontes cujo valor sustenta o resultado
 *   (evidência é referenciada, nunca duplicada);
 * - `conflictSources`: preenchido apenas em `status === 'conflict'`.
 */
export interface ResolvedRule<T> {
  value: T | null;
  status: VerificationStatus;
  source: ResolvedRuleSource;
  inheritedFrom?: { scope: 'firm' | 'program'; ref: string };
  evidenceRefs: string[];
  conflictSources?: RuleSourceContribution[];
}

/** Todas as facetas compartilhadas resolvidas (ausente → status 'missing'). */
export type ResolvedSharedRules = {
  [F in SharedRuleFacet]: NonNullable<SharedContractualRules[F]> extends ScopedRuleValue<infer T>
    ? ResolvedRule<T>
    : never;
};

/** Resultado puro do resolver para um registro de tamanho. */
export interface ResolvedContractualRecord {
  key: ContractualRecordKey;
  /** Programa considerado (null quando não registrado/não coberto). */
  programRef: { firmId: string; programId: string; contractVersion: string } | null;
  /**
   * Base sem camada de fase (tamanho > programa > firma) — comportamento
   * original do Stage B, preservado para compatibilidade.
   */
  sharedRules: ResolvedSharedRules;
  /**
   * Resolução COM a camada de fase (Stage C): cada fase já incorpora
   * `phaseSharedRuleOverrides`/`sharedRulesByPhase`. É o que o materializador
   * consome — avaliação e funded podem divergir legitimamente.
   */
  phases: Record<'evaluation' | 'funded', ResolvedSharedRules>;
}

// ---------------------------------------------------------------------------
// Cobertura (§3.10)
// ---------------------------------------------------------------------------

export type CoverageStatus =
  | 'not_investigated'
  | 'partial'
  | 'complete'
  | 'conflict'
  | 'blocked';

/**
 * Entrada de cobertura por nível firm/program/account-size. A identidade do
 * nível account-size usa a MESMA chave do registro (proteção cross-firm).
 */
export interface CoverageEntry {
  scope: 'firm' | 'program' | 'account_size';
  firmId: string;
  programId?: string;
  accountSize?: number;
  contractVersion?: string;
  status: CoverageStatus;
  /** ISO YYYY-MM-DD — última checagem. */
  checkedAt: string;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Histórico append-only (§3.10)
// ---------------------------------------------------------------------------

/**
 * Entrada de histórico contratual. `id` é único e NUNCA reutilizado;
 * versões antigas nunca são sobrescritas — versão nova = nova entrada.
 */
export interface ContractualHistoryEntry {
  /** Id único (nunca reutilizado). */
  id: string;
  /** Chave do registro/versionamento ao qual a entrada pertence. */
  subject:
    | { kind: 'program'; key: ProgramVersionKey }
    | { kind: 'account_size'; key: ContractualRecordKey };
  contractVersion: string;
  /** ISO YYYY-MM-DD — quando registrada. */
  recordedAt: string;
  /** O que mudou materialmente (contrato novo vs. anterior). */
  changeSummary: string;
  /** Id da entrada que substitui esta (encadeamento; nunca reescrita). */
  supersededBy?: string;
}
