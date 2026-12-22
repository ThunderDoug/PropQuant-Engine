/**
 * Stage F · Dados de transparência contratual (F3/F5 + base de F1/F2).
 *
 * Fonte única: o registro de incerteza e o coverage em `docs/audit/` (artefatos
 * de auditoria da Stage E) são importados como JSON — a UI NÃO mantém uma
 * cópia paralela dos dados. Tudo aqui é DERIVADO e puro (sem JSX, sem efeitos).
 *
 * Inegociáveis:
 *  - Cenários hipotéticos nunca entram em contagens de presets.
 *  - `capUsd: null` nunca é exibido como zero ou ilimitado.
 *  - Avisos econômicos nunca inventam números — quando não quantificável, a
 *    string oficial "Economic impact not quantified — contractual rule
 *    unresolved." é usada literalmente.
 */
import registerJson from '../../docs/audit/contractual-uncertainty-register.json';
import coverageJson from '../../docs/audit/lucid-stage-c-coverage.json';
import { BASE_CATALOG } from '../data/catalogBase';
import { PROP_FIRM_PROGRAMS } from '../data/propFirmPrograms';
import { LUCID_DIRECT_PAYOUT_TIERS } from '../data/stageC/lucidDirect';
import { CURRENT_CATALOG_VERSION } from './catalogStorage';
import {
  accountSizeLabel,
  mapProgramCoverageStatus,
  presentRegisterStatus,
  type PresentationStatus,
} from './contractualPresentation';

// ---------------------------------------------------------------------------
// Tipos do registro/coverage (espelham os artefatos da Stage E)
// ---------------------------------------------------------------------------

export interface UncertaintyRegisterEntry {
  id: string;
  firm: string;
  program: string;
  accountSize: number | null;
  facet: string;
  field: string;
  currentStatus: string;
  question: string;
  evidenceRefs: string[];
  conflictingEvidenceRefs: string[];
  affectedPresetIds: string[];
  financialImpact: string;
  operationalImpact: string;
  resolutionOptions: { option: string; description: string; status: string }[];
  resolutionDecision: string;
  decisionRationale: string;
  lastVerifiedAt: string;
  nextAction: string;
  ownerStatus: string;
}

export interface SensitivityScenario {
  id: string;
  relatedEntryIds: string[];
  accountSize?: number | null;
  assumption: string;
  contractual: boolean;
  expectedFinancialEffect: string;
  evidenceLimitations: string;
  prohibited: string;
}

export interface UncertaintyRegister {
  registerId: string;
  stage: string;
  statusVocabulary: string[];
  statusVocabularyNotes: string;
  rules: string[];
  entries: UncertaintyRegisterEntry[];
  sensitivityScenarios: SensitivityScenario[];
  notes: string[];
}

interface CoverageProgram {
  programId: string;
  programName: string;
  status: string;
  coveredAccountSizes: number[];
  evidence: { id: string; url: string; scope: string; collectedAt: string }[];
  openQuestions: unknown[];
  sizes: { accountSize: number; coverage: string; preset: string | null }[];
}

interface CoverageDoc {
  baseCatalogSize: number;
  byStatus: Record<string, string[]>;
  programs: CoverageProgram[];
}

export const UNCERTAINTY_REGISTER = registerJson as unknown as UncertaintyRegister;
export const LUCID_COVERAGE = coverageJson as unknown as CoverageDoc;

// ---------------------------------------------------------------------------
// Índices derivados
// ---------------------------------------------------------------------------

const PROGRAM_NAMES: Record<string, string> = Object.fromEntries(
  PROP_FIRM_PROGRAMS.map((p) => [p.programId, p.programName]),
);

/** evidenceId → programa dono (propriedade — nunca herança cross-program). */
const EVIDENCE_OWNERSHIP = new Map<string, string>();
for (const p of PROP_FIRM_PROGRAMS) {
  for (const e of p.evidence) EVIDENCE_OWNERSHIP.set(e.id, p.programId);
}

/** evidenceId → campos (programa.campo) que a citam no registro de incerteza. */
const EVIDENCE_FIELD_CITATIONS = new Map<string, string[]>();
for (const entry of UNCERTAINTY_REGISTER.entries) {
  for (const ref of new Set([...entry.evidenceRefs, ...entry.conflictingEvidenceRefs])) {
    const list = EVIDENCE_FIELD_CITATIONS.get(ref) ?? [];
    list.push(`${entry.program}.${entry.field}`);
    EVIDENCE_FIELD_CITATIONS.set(ref, list);
  }
}

export function evidenceOwner(evidenceId: string): string | null {
  return EVIDENCE_OWNERSHIP.get(evidenceId) ?? null;
}

export function evidenceFieldCitations(evidenceId: string): string[] {
  return EVIDENCE_FIELD_CITATIONS.get(evidenceId) ?? [];
}

export function programEvidence(programId: string) {
  const program = PROP_FIRM_PROGRAMS.find((p) => p.programId === programId);
  if (!program) return [];
  return program.evidence.map((e) => ({
    id: e.id,
    programId,
    programName: program.programName,
    scope: e.scope,
    appliesToAccountSizes: e.appliesToAccountSizes ?? [],
    sourceType: e.sourceType,
    sourceUrl: e.sourceUrl,
    sourceTitle: e.sourceTitle,
    sourceExcerpt: e.sourceExcerpt,
    collectedAt: e.collectedAt,
    contentHash: e.contentHash ?? null,
    fieldCitations: evidenceFieldCitations(e.id),
    isShared: e.scope === 'firm',
  }));
}

export function registerEntriesFor(programId: string): UncertaintyRegisterEntry[] {
  return UNCERTAINTY_REGISTER.entries.filter((e) => e.program === programId);
}

// ---------------------------------------------------------------------------
// F1 · Apresentação de campos a partir das entradas do registro
// ---------------------------------------------------------------------------

export interface FieldSourceRef {
  id: string;
  title: string;
  url: string;
  role: 'supporting' | 'conflicting';
}

export interface ContractualFieldPresentation {
  firm: string;
  program: string;
  programName: string;
  /** 'Todos os tamanhos' quando a entrada cobre todos. */
  accountSize: string;
  field: string;
  facet: string;
  status: PresentationStatus;
  /** Valor verificado — só quando o texto da decisão documenta um valor. */
  verifiedValue: string | null;
  sources: FieldSourceRef[];
  unresolvedIssue: string;
  impactedPresets: string[];
  lastVerifiedAt: string;
  decision: string;
  nextAction: string;
  ownerStatus: string;
}

function findEvidenceMeta(ref: string) {
  for (const program of PROP_FIRM_PROGRAMS) {
    const ev = program.evidence.find((e) => e.id === ref);
    if (ev) return { title: ev.sourceTitle, url: ev.sourceUrl, programName: program.programName };
  }
  return null;
}

export function presentRegisterEntry(entry: UncertaintyRegisterEntry): ContractualFieldPresentation {
  const status = presentRegisterStatus(entry.currentStatus, entry.ownerStatus);
  const sources: FieldSourceRef[] = [];
  for (const ref of entry.evidenceRefs) {
    const meta = findEvidenceMeta(ref);
    sources.push({
      id: ref,
      title: meta?.title ?? ref,
      url: meta?.url ?? '',
      role: entry.conflictingEvidenceRefs.includes(ref) ? 'conflicting' : 'supporting',
    });
  }
  for (const ref of entry.conflictingEvidenceRefs) {
    if (sources.some((s) => s.id === ref)) continue;
    const meta = findEvidenceMeta(ref);
    sources.push({ id: ref, title: meta?.title ?? ref, url: meta?.url ?? '', role: 'conflicting' });
  }
  // Valor verificado: só quando a decisão documenta explicitamente um valor $
  // (ex.: resolução Direct25K $1.000). Nunca inferido de outros campos.
  const valueMatch = status === 'verified' ? entry.resolutionDecision.match(/\$[\d.,]+/) : null;
  return {
    firm: entry.firm,
    program: entry.program,
    programName: lucidProgramName(entry.program),
    accountSize: entry.accountSize === null ? 'Todos os tamanhos' : accountSizeLabel(entry.accountSize),
    field: entry.field,
    facet: entry.facet,
    status,
    verifiedValue: valueMatch ? valueMatch[0] : null,
    sources,
    unresolvedIssue: entry.question,
    impactedPresets: entry.affectedPresetIds,
    lastVerifiedAt: entry.lastVerifiedAt,
    decision: entry.resolutionDecision,
    nextAction: entry.nextAction,
    ownerStatus: entry.ownerStatus,
  };
}

// ---------------------------------------------------------------------------
// F3 · Resumo de transparência do portfólio (presets ≠ programas ≠ cenários)
// ---------------------------------------------------------------------------

export interface TransparencySummary {
  /** Total de presets no catálogo contratual (invariante Stage F:60). */
  totalCatalogPresets: number;
  /** Presets com verificationStatus 'verified'. */
  verifiedPresets: number;
  /** Programas com cobertura 'partial' (escopo: registro Lucid —4 programas). */
  partiallyVerifiedPrograms: number;
  /** Programas com cobertura 'conflict' que bloqueiam presets (Daily). */
  conflictPrograms: number;
  /** Programas com regra de payout NÃO resolvida no registro (Direct6+). */
  unresolvedPayoutPrograms: number;
  /** Cenários hipotéticos do registro (NUNCA presets). */
  hypotheticalScenarios: number;
  /** Cenários documentados com aritmética auditada (contractual=true). */
  documentedScenarios: number;
  /** Tamanhos cobertos sem preset por config contratual incompleta (Pro25K + Daily4). */
  excludedPresets: number;
}

export function buildTransparencySummary(): TransparencySummary {
  const verifiedPresets = BASE_CATALOG.filter((p) => p.verificationStatus === 'verified').length;
  let partiallyVerifiedPrograms = 0;
  let conflictPrograms = 0;
  let excludedPresets = 0;
  for (const prog of LUCID_COVERAGE.programs) {
    const status = mapProgramCoverageStatus(prog.status);
    if (status === 'partially_verified') partiallyVerifiedPrograms += 1;
    if (status === 'conflict') conflictPrograms += 1;
    for (const size of prog.sizes) if (size.preset === null) excludedPresets += 1;
  }
  const unresolvedPayoutPrograms = new Set(
    UNCERTAINTY_REGISTER.entries
      .filter(
        (e) =>
          (e.facet === 'payouts' || e.facet === 'maxPayoutUsd') &&
          presentRegisterStatus(e.currentStatus, e.ownerStatus) === 'unresolved',
      )
      .map((e) => e.program),
  ).size;
  const hypotheticalScenarios = UNCERTAINTY_REGISTER.sensitivityScenarios.filter(
    (s) => !s.contractual,
  ).length;
  const documentedScenarios = UNCERTAINTY_REGISTER.sensitivityScenarios.filter(
    (s) => s.contractual,
  ).length;
  return {
    totalCatalogPresets: BASE_CATALOG.length,
    verifiedPresets,
    partiallyVerifiedPrograms,
    conflictPrograms,
    unresolvedPayoutPrograms,
    hypotheticalScenarios,
    documentedScenarios,
    excludedPresets,
  };
}

// ---------------------------------------------------------------------------
// F3 · Cards de status por programa Lucid (Pro/Flex/Daily/Direct)
// ---------------------------------------------------------------------------

export interface RefundAuthorizationNote {
  programId: string;
  programName: string;
  entryId: string;
  status: PresentationStatus;
  note: string;
}

export interface LucidProgramCard {
  programId: string;
  programName: string;
  status: PresentationStatus;
  statusReason: string;
  presetCount: number;
  coveredAccountSizes: number[];
  /** Daily: por que zero presets. Demais programas: null. */
  zeroPresetReason: string | null;
  /** Evidências de conflito do Daily (fontes oficiais em disputa). */
  conflictSources: { id: string; title: string; url: string }[];
  /** Direct: faixas de payout. Demais: null. */
  directTiers: DirectTierCard[] | null;
  /** Flex: distinção entre config verificada e alternativa DLL ON. */
  flexAlternative: { label: string; registeredAsPreset: boolean; status: PresentationStatus; note: string } | null;
  /** Notas de reembolso que exigem autorização (Pro/Flex). */
  refundAuthorization: RefundAuthorizationNote | null;
  /** Aberturas (open questions) resumidas da cobertura. */
  openQuestions: string[];
}

export interface DirectTierCard {
  band: string;
  status: PresentationStatus;
  /** Caps por tamanho para a faixa (só verified). */
  capsBySize: { accountSize: number; capUsd: number | null }[];
  /** Texto exibido — para [6+] NUNCA zero/ilimitado. */
  capDisplay: string;
  note: string;
  /** Proibições de renderização (falsas no modelo, válidas como aviso). */
  prohibitedRenderings: string[];
}

function directTierCards(): DirectTierCard[] {
  const bands: { band: string; from: number; to: number | null }[] = [
    { band: 'Payouts 1–3', from: 1, to: 3 },
    { band: 'Payouts 4–5', from: 4, to: 5 },
    { band: 'Payout6+ (solicitações ≥6)', from: 6, to: null },
  ];
  return bands.map((b) => {
    const rows = LUCID_DIRECT_PAYOUT_TIERS.filter((t) => t.fromRequest === b.from);
    const allVerified = rows.every((r) => r.status === 'verified');
    const capsBySize = rows.map((r) => ({ accountSize: r.accountSize, capUsd: r.capUsd }));
    if (b.to === null) {
      return {
        band: b.band,
        status: 'unresolved' as PresentationStatus,
        capsBySize,
        capDisplay: 'Não publicado — limite contratual desconhecido (NÃO é zero, NÃO é ilimitado)',
        note:
          'Estrutura atual: Payout5 é o máximo ("maximum payout level") → move-to-live; a6ª solicitação não existe. Estrutura legada: "sixth and final" com teto não publicado. capUsd: null = desconhecido.',
        prohibitedRenderings: ['Ilimitado', 'Sem teto de payout', 'Payout infinito', 'Continuação garantida'],
      };
    }
    return {
      band: b.band,
      status: allVerified ? ('verified' as PresentationStatus) : ('unresolved' as PresentationStatus),
      capsBySize,
      capDisplay: capsBySize
        .map((c) => `${(c.accountSize / 1000).toLocaleString('en-US')}K: $${(c.capUsd ?? 0).toLocaleString('en-US')}`)
        .join(' · '),
      note: 'Teto oficial por solicitação (tabela "Payouts1-3"/"4-5"); reset por ciclo de payout.',
      prohibitedRenderings: [],
    };
  });
}

export function buildLucidProgramCards(): LucidProgramCard[] {
  const summaryByProgram = new Map(LUCID_COVERAGE.programs.map((p) => [p.programId, p]));
  const cards: LucidProgramCard[] = [];
  // Faceta EXCLUSIVAMENTE Lucid (coverage JSON): programas sem coverage (Funding
  // Pips) não geram card — suas incertezas aparecem nos painéis de REGISTRO e
  // nos contadores do resumo (ex.: unresolvedPayoutPrograms).
  for (const program of PROP_FIRM_PROGRAMS.filter((p) => summaryByProgram.has(p.programId))) {
    const coverage = summaryByProgram.get(program.programId);
    const entries = registerEntriesFor(program.programId);
    // Contagem autoritativa vem do coverage (sizes[].preset) — identidade não é
    // inferida por substring do id.
    const presetCount = coverage?.sizes.filter((size) => size.preset !== null).length ?? 0;
    const status = coverage ? mapProgramCoverageStatus(coverage.status) : 'unknown';
    const openQuestions = (coverage?.openQuestions ?? []).map((q) =>
      typeof q === 'string' ? q : JSON.stringify(q),
    );

    let zeroPresetReason: string | null = null;
    let conflictSources: LucidProgramCard['conflictSources'] = [];
    if (program.programId === 'luciddaily') {
      const conflictEntry = entries.find((e) => e.currentStatus === 'conflict');
      zeroPresetReason = conflictEntry
        ? `Não avaliado — conflito de consistência contratual não resolvido (${conflictEntry.field}:50% vs40% — arbitragem pendente; nenhum valor selecionado).`
        : null;
      conflictSources = (conflictEntry?.evidenceRefs ?? []).map((ref) => {
        const ev = PROP_FIRM_PROGRAMS.flatMap((p) => p.evidence).find((e) => e.id === ref);
        return { id: ref, title: ev?.sourceTitle ?? ref, url: ev?.sourceUrl ?? '' };
      });
    }

    let directTiers: DirectTierCard[] | null = null;
    if (program.programId === 'luciddirect') directTiers = directTierCards();

    let flexAlternative: LucidProgramCard['flexAlternative'] = null;
    if (program.programId === 'lucidflex') {
      const dllOn = entries.find((e) => e.id === 'unc-lucidflex-dll-on-amounts');
      flexAlternative = {
        label: 'DLL ON (aditivo de configuração)',
        registeredAsPreset: false,
        status: dllOn ? presentRegisterStatus(dllOn.currentStatus, dllOn.ownerStatus) : 'missing',
        note: dllOn
          ? `${dllOn.question} Os presets Flex registrados usam a configuração padrão (DLL base verificada); a alternativa NÃO é um preset contratual registrado.`
          : 'Valores da alternativa não publicados.',
      };
    }

    let refundAuthorization: RefundAuthorizationNote | null = null;
    const refundEntry = entries.find((e) => e.ownerStatus === 'needs_user_authorization');
    if (refundEntry) {
      refundAuthorization = {
        programId: program.programId,
        programName: program.programName,
        entryId: refundEntry.id,
        status: presentRegisterStatus(refundEntry.currentStatus, refundEntry.ownerStatus),
        note: `Reembolso na primeira retirada: ${refundEntry.question} Requer autorização explícita do usuário — NUNCA tratado como garantido.`,
      };
    }

    const reasonByStatus: Record<string, string> = {
      verified: 'Programa coberto com presets registrados; ver openQuestions para lacunas restantes.',
      partially_verified: 'Alguns campos verificados; lacunas e pendências listadas abaixo (não bloqueiam os presets existentes).',
      conflict: 'Conflito entre fontes oficiais sem arbitragem — presets bloqueados até decisão/fonte nova.',
    };

    cards.push({
      programId: program.programId,
      programName: program.programName,
      status,
      statusReason: reasonByStatus[status] ?? 'Status não classificado (fail-safe).',
      presetCount,
      coveredAccountSizes: coverage?.coveredAccountSizes ?? [],
      zeroPresetReason,
      conflictSources,
      directTiers,
      flexAlternative,
      refundAuthorization,
      openQuestions,
    });
  }
  return cards;
}

// ---------------------------------------------------------------------------
// F5 · Avisos de incerteza econômica (nunca inventam números)
// ---------------------------------------------------------------------------

/** String oficial obrigatória quando o impacto não é quantificável. */
export const ECONOMIC_IMPACT_NOT_QUANTIFIED =
  'Economic impact not quantified — contractual rule unresolved.';

export interface EconomicUncertaintyNotice {
  entryId: string;
  affectedRule: string;
  outputAffected: string;
  knownValues: string;
  assumptions: string;
  quantified: boolean;
  disclaimer: string;
  authorizationRequired: boolean;
  technicalDefault: boolean;
}

interface NoticeRule {
  entryId: string;
  outputAffected: string;
  knownValues: string;
  assumptions: string;
  authorizationRequired?: boolean;
  technicalDefault?: boolean;
}

/**
 * Regras curadas ligadas a entradas REAIS do registro (a validação de teste
 * garante que todo entryId existe). Nenhum número é inventado aqui.
 */
const NOTICE_RULES: NoticeRule[] = [
  {
    entryId: 'unc-luciddaily-eval-consistency',
    outputAffected: 'Elegibilidade de payout e risco de breach (fase de avaliação do LucidDaily).',
    knownValues: 'Nenhum percentual contratual estabelecido — fontes oficiais em conflito (50% vs40%) e arbitragem pendente.',
    assumptions: 'Nenhuma hipótese substituta é aplicada: os presets do Daily permanecem indisponíveis (0 no catálogo).',
  },
  {
    entryId: 'unc-luciddirect-payout-tier-6plus',
    outputAffected: 'Fluxo de caixa estimado de saques após a5ª solicitação (estrutura atual não possui6ª).',
    knownValues: 'Tiers1–3 e4–5 verified com caps oficiais; acumulado documentado3×tier1+2×tier2 = $5.000/$11.000/$13.500/$16.000 (aritmética de tabela, não garantia futura).',
    assumptions: 'Nenhum cap é assumido para solicitações ≥6 (capUsd: null = desconhecido; nunca ilimitado).',
  },
  {
    entryId: 'unc-luciddirect-trading-days-listing',
    outputAffected: 'Timing/cadência de saques nas estimativas de caixa do Direct.',
    knownValues: 'Artigos oficiais de payout não exigem dias mínimos; min500 e split90 publicados.',
    assumptions: 'A origem do "Trading Days:8/10" do listing não é publicada — o requisito NÃO é aplicado aos presets nem às estimativas.',
  },
  {
    entryId: 'unc-luciddaily-reset-clock',
    outputAffected: 'Janela de perda diária usada em premissas de breach (Daily).',
    knownValues: 'Nenhum horário de reset oficial publicado para o Daily (artigo de horários exclui o programa).',
    assumptions: 'O horário operacional é um PADRÃO TÉCNICO (não contratual) — exibido como tal, nunca como regra oficial.',
    technicalDefault: true,
  },
  {
    entryId: 'unc-luciddaily-weekend-holding',
    outputAffected: 'Exposição de fim de semana/overnight nas estimativas de risco (Daily).',
    knownValues: 'Regra de weekend/overnight do Daily não publicada.',
    assumptions: 'Nenhuma regra de outro programa é inferida; a exposição permanece não modelada.',
  },
  {
    entryId: 'unc-lucidflex-dll-on-amounts',
    outputAffected: 'Pior caso de perda diária com o aditivo DLL ON (Flex).',
    knownValues: 'Configurações DLL ON/OUT publicadas por tamanho; valores da DLL ON por fase NÃO publicados.',
    assumptions: 'Nenhum valor de DLL ON é aplicado — os presets Flex usam apenas a DLL base verificada.',
  },
  {
    entryId: 'unc-lucidpro-refund',
    outputAffected: 'Custo líquido de conta (efeito do reembolso no retorno neto) — Pro.',
    knownValues: 'Política firm-wide de reembolso documentada em escopos Direct/Daily (artigo11-nov-2026).',
    assumptions: 'Reembolso NÃO é assumido como garantido para o Pro — o campo permanece não aplicado até autorização explícita do usuário.',
    authorizationRequired: true,
  },
  {
    entryId: 'unc-lucidflex-refund',
    outputAffected: 'Custo líquido de conta (efeito do reembolso no retorno neto) — Flex.',
    knownValues: 'Política firm-wide de reembolso documentada em escopos Direct/Daily (artigo11-nov-2026).',
    assumptions: 'Reembolso NÃO é assumido como garantido para o Flex — requer autorização explícita do usuário.',
    authorizationRequired: true,
  },
];

export function buildEconomicUncertaintyNotices(): EconomicUncertaintyNotice[] {
  const byId = new Map(UNCERTAINTY_REGISTER.entries.map((e) => [e.id, e]));
  const notices: EconomicUncertaintyNotice[] = [];
  for (const rule of NOTICE_RULES) {
    const entry = byId.get(rule.entryId);
    if (!entry) continue; // nunca fabricar uma entrada inexistente
    notices.push({
      entryId: entry.id,
      affectedRule: `${entry.program}.${entry.field}`,
      outputAffected: rule.outputAffected,
      knownValues: rule.knownValues,
      assumptions: rule.assumptions,
      quantified: false,
      disclaimer: ECONOMIC_IMPACT_NOT_QUANTIFIED,
      authorizationRequired: rule.authorizationRequired ?? false,
      technicalDefault: rule.technicalDefault ?? false,
    });
  }
  return notices;
}

// ---------------------------------------------------------------------------
// F4 · Cenários (classificação — isolamento de presets)
// ---------------------------------------------------------------------------

export function getHypotheticalScenarios(): SensitivityScenario[] {
  return UNCERTAINTY_REGISTER.sensitivityScenarios.filter((s) => !s.contractual);
}

export function getDocumentedScenarios(): SensitivityScenario[] {
  return UNCERTAINTY_REGISTER.sensitivityScenarios.filter((s) => s.contractual);
}

export function isScenarioContractual(scenarioId: string): boolean {
  return (
    UNCERTAINTY_REGISTER.sensitivityScenarios.find((s) => s.id === scenarioId)?.contractual ?? false
  );
}

/** Classificação canônica para exportação/rotulagem. */
/** Rótulo canônico da classificação de simulações de usuário (exports). */
export const SIMULATION_DATA_CLASSIFICATION_LABELS =
  'Simulações de usuário são classificadas como simulacao_usuario_nao_contratual.';

export type ScenarioClassification =
  | 'hypothetical_non_contractual'
  | 'documented_arithmetic'
  | 'contractual_preset'
  | 'user_simulation';

export function classifyScenario(scenarioId: string): ScenarioClassification {
  const s = UNCERTAINTY_REGISTER.sensitivityScenarios.find((x) => x.id === scenarioId);
  if (!s) return 'contractual_preset'; // só presets reais do catálogo chegam aqui
  return s.contractual ? 'documented_arithmetic' : 'hypothetical_non_contractual';
}

export function classifyPreset(presetId: string): ScenarioClassification | null {
  return BASE_CATALOG.some((p) => p.id === presetId) ? 'contractual_preset' : null;
}

/** Informações de programa usadas pela UI (nomes canônicos). */
export function lucidProgramName(programId: string): string {
  return PROGRAM_NAMES[programId] ?? programId;
}

/** Versão do catálogo — exibida junto ao registro (nunca alterada pela Stage F). */
export function transparencyCatalogVersion(): string {
  return CURRENT_CATALOG_VERSION;
}
