/**
 * Stage H · G1 — Canonical integration lifecycle (state machine).
 *
 * Fonte única do ciclo de vida de integração de uma firma ao
 * PropQuant-Engine. Cada estágio declara entradas, saídas, pré-condições,
 * regras de validação, condições de falha, critérios de conclusão e
 * artefatos rastreáveis. O ciclo aceita conclusão PARCIAL: um programa
 * pode ficar `blocked` em um estágio sem que os demais deixem de progredir
 * (nunca fingindo que um programa incompleto está verificado).
 *
 * O módulo é puro (sem I/O, sem datas reais): o chamador fornece runId e
 * timestamps. Nada aqui altera dados contratuais.
 */

export const INTEGRATION_LIFECYCLE_VERSION = 'stage-h-v1';

export type IntegrationStageId =
  | 'firm_discovery'
  | 'program_discovery'
  | 'account_size_discovery'
  | 'official_source_collection'
  | 'contractual_rule_extraction'
  | 'evidence_classification'
  | 'conflict_uncertainty_identification'
  | 'contract_schema_construction'
  | 'economic_compatibility_assessment'
  | 'account_preset_generation'
  | 'ui_integration'
  | 'simulation_integration'
  | 'portfolio_integration'
  | 'regression_testing'
  | 'independent_audit'
  | 'documentation'
  | 'git_ci_validation'
  | 'final_approval_checkpoint';

export type IntegrationStageState = 'pending' | 'in_progress' | 'blocked' | 'complete';

export interface IntegrationStageSpec {
  id: IntegrationStageId;
  /** Posição canônica na sequência (1..18). */
  order: number;
  title: string;
  /** Entradas necessárias (dados/insumos, não outros estágios). */
  inputs: string[];
  /** Saídas esperadas (o que o estágio produz). */
  outputs: string[];
  /** Estágios que DEVEM estar `complete` antes de avançar (pré-condição). */
  requiredPrior: IntegrationStageId[];
  validationRules: string[];
  failureConditions: string[];
  completionCriteria: string;
  /** Kinds de artefato aceitos na conclusão (rastreabilidade). */
  artifactKinds: string[];
}

export const INTEGRATION_STAGES: readonly IntegrationStageSpec[] = [
  {
    id: 'firm_discovery',
    order: 1,
    title: 'Firm discovery',
    inputs: ['official site / help center seeds'],
    outputs: ['firm identity candidate (firmId, official name, website)'],
    requiredPrior: [],
    validationRules: [
      'firmId é slug estável e único frente ao catálogo existente',
      'nome oficial vem de fonte oficial (nunca de agregador)',
    ],
    failureConditions: ['fonte oficial inacessível', 'identidade ambígua entre firmas homônimas'],
    completionCriteria: 'identidade firm candidata registrada com fonte oficial',
    artifactKinds: ['discovery_notes', 'official_url'],
  },
  {
    id: 'program_discovery',
    order: 2,
    title: 'Program discovery',
    inputs: ['firm identity'],
    outputs: ['program list (programId, programName, contractVersion)'],
    requiredPrior: ['firm_discovery'],
    validationRules: [
      'programId escopado ao firmId (sem herança cross-firm)',
      'contractVersion declarado por programa',
    ],
    failureConditions: ['programas indistinguíveis sem evidência'],
    completionCriteria: 'lista de programas candidatos com versão declarada',
    artifactKinds: ['discovery_notes', 'program_pages'],
  },
  {
    id: 'account_size_discovery',
    order: 3,
    title: 'Account-size discovery',
    inputs: ['program identity'],
    outputs: ['account sizes candidatos + estrutura (eval/instant)'],
    requiredPrior: ['program_discovery'],
    validationRules: ['tamanhos vêm de tabela oficial (store/FAQ/help center)'],
    failureConditions: ['tamanhos só de terceiro'],
    completionCriteria: 'tamanhos candidatos listados com fonte',
    artifactKinds: ['discovery_notes', 'pricing_page'],
  },
  {
    id: 'official_source_collection',
    order: 4,
    title: 'Official-source collection',
    inputs: ['firm/program/size candidates'],
    outputs: ['ContractualEvidence records (hash, collectedAt, sourceType)'],
    requiredPrior: ['account_size_discovery'],
    validationRules: [
      'sourceType ∈ ContractualEvidenceSourceType (third_party_lead nunca estabelece regra)',
      'contentHash calculado por evidenceContentHash (reprodutível)',
      'excerpt quando disponível; sem campos fabricados',
    ],
    failureConditions: ['URL não oficial para regra contratual'],
    completionCriteria: 'evidências registradas e indexadas (buildEvidenceIndex)',
    artifactKinds: ['evidence_records', 'source_urls'],
  },
  {
    id: 'contractual_rule_extraction',
    order: 5,
    title: 'Contractual rule extraction',
    inputs: ['evidence records'],
    outputs: ['ScopedRuleValue por faceta (valor + status + evidenceRefs)'],
    requiredPrior: ['official_source_collection'],
    validationRules: [
      'cada valor carrega evidenceRefs (nunca cópia do objeto de evidência)',
      'status reflete a fonte (verified só com fonte oficial aplicável)',
      'ausência de regra em página ≠ regra desconhecida resolvida',
    ],
    failureConditions: ['valor sem suporte de evidência'],
    completionCriteria: 'regras extraídas por escopo (firm/program/account)',
    artifactKinds: ['rule_extraction_notes'],
  },
  {
    id: 'evidence_classification',
    order: 6,
    title: 'Evidence classification',
    inputs: ['extracted rules'],
    outputs: ['classificação verified / partially / conflict / unresolved / n-a / technical_default'],
    requiredPrior: ['contractual_rule_extraction'],
    validationRules: [
      'technical_default só para valores de convenção (ex.: relógio 17:00 sem evidência)',
      'not_applicable exige justificativa explícita',
      'nunca promover unresolved → verified sem fonte nova',
    ],
    failureConditions: ['classificação sem justificativa'],
    completionCriteria: 'todas as facetas classificadas com vocabulário do registro',
    artifactKinds: ['classification_table'],
  },
  {
    id: 'conflict_uncertainty_identification',
    order: 7,
    title: 'Conflict & uncertainty identification',
    inputs: ['classified rules'],
    outputs: ['conflictSources / missing / uncertainty entries candidatas'],
    requiredPrior: ['evidence_classification'],
    validationRules: [
      'conflito permanece conflito até evidência resolutiva (sem votação/cronologia)',
      'missing explícito preservado (regra 7 do resolver)',
    ],
    failureConditions: ['tentativa de arbitragem automática do conflito'],
    completionCriteria: 'incertezas candidatas registradas com fontes conflitantes',
    artifactKinds: ['uncertainty_drafts', 'conflict_matrix'],
  },
  {
    id: 'contract_schema_construction',
    order: 8,
    title: 'Contract-schema construction',
    inputs: ['rules + conflicts'],
    outputs: ['FirmScopeRules / PropFirmProgram / AccountSizeContractRecord'],
    requiredPrior: ['conflict_uncertainty_identification'],
    validationRules: [
      'registro por chave firmId+programId+accountSize+contractVersion (sem planId)',
      'conflito/missing entram como status, nunca como valor defaultado',
      'cobertura declarada (coveredAccountSizes) — tamanho não coberto não herda',
    ],
    failureConditions: ['campos críticos sem valor para materialização'],
    completionCriteria: 'records construídos e resolvíveis (resolveContractualRecord)',
    artifactKinds: ['contract_records'],
  },
  {
    id: 'economic_compatibility_assessment',
    order: 9,
    title: 'Economic compatibility assessment',
    inputs: ['contract records / preset candidato'],
    outputs: ['EconomicCompatibilityReport (supported / limitations / not_implemented / blocked)'],
    requiredPrior: ['contract_schema_construction'],
    validationRules: [
      'material gap impede overall simulation_compatible',
      'regra material não implementada nunca é tratada como suportada',
      'blocked_contractual_input alinha com validateFirmContract',
    ],
    failureConditions: ['regra material sem capacidade declarada'],
    completionCriteria: 'relatório de compatibilidade emitido com lacunas materiais listadas',
    artifactKinds: ['compatibility_report'],
  },
  {
    id: 'account_preset_generation',
    order: 10,
    title: 'Account preset generation',
    inputs: ['resolved records + compatibility report'],
    outputs: ['PropFirmPreset validado OU falha explícita (zero presets)'],
    requiredPrior: ['economic_compatibility_assessment'],
    validationRules: [
      'buildStrictFirmPreset: nenhum default silencioso',
      'geração determinística (mesmo input → mesmo output)',
      'sem colisão de identidade com o catálogo de produção',
    ],
    failureConditions: ['valor crítico ausente', 'conflito em campo material', 'colisão de id'],
    completionCriteria: 'preset(s) gerados e validados, ou falha documentada com issues',
    artifactKinds: ['generated_presets', 'generation_issues'],
  },
  {
    id: 'ui_integration',
    order: 11,
    title: 'UI integration',
    inputs: ['generated presets + uncertainty + compatibility'],
    outputs: ['badges/estatus visíveis, aviso de incerteza, compatibilidade exibida'],
    requiredPrior: ['account_preset_generation'],
    validationRules: [
      'status de apresentação vem de PRESENTATION_STATUS_META (fonte única)',
      'incerteza e incompatibilidade visíveis; hipóteses nunca como contrato',
    ],
    failureConditions: ['preset incompleto aparece como completo'],
    completionCriteria: 'presets representados na UI com status/limitações',
    artifactKinds: ['ui_tests', 'screenshots_or_markup'],
  },
  {
    id: 'simulation_integration',
    order: 12,
    title: 'Simulation integration',
    inputs: ['validated presets'],
    outputs: ['elegibilidade de simulação verificada (daily + MC)'],
    requiredPrior: ['ui_integration'],
    validationRules: [
      'contrato incompleto → ContractIncompleteError (fail-closed)',
      'piso/DLL/payout com semântica Stage G',
    ],
    failureConditions: ['simulação roda com campo material ausente'],
    completionCriteria: 'simulações determinística e MC executam (ou bloqueiam) conforme contrato',
    artifactKinds: ['simulation_runs'],
  },
  {
    id: 'portfolio_integration',
    order: 13,
    title: 'Portfolio integration',
    inputs: ['simulation-eligible presets'],
    outputs: ['presets elegíveis no cálculo de portfólio com avisos de incerteza'],
    requiredPrior: ['simulation_integration'],
    validationRules: [
      'cenários JOINT (nunca produto de marginais sem independência declarada)',
      'contas incompletas não desaparecem silenciosamente do portfólio',
    ],
    failureConditions: ['exclusão silenciosa de conta bloqueada'],
    completionCriteria: 'presets presentes/rotulados no portfólio conforme elegibilidade',
    artifactKinds: ['portfolio_checks'],
  },
  {
    id: 'regression_testing',
    order: 14,
    title: 'Regression testing',
    inputs: ['pipeline + catálogo existente'],
    outputs: ['suíte verde (unit/integração/econômica) sem enfraquecer asserts'],
    requiredPrior: ['portfolio_integration'],
    validationRules: [
      '60 presets, golden49, hashes e v4 inalterados',
      'nenhum teste existente removido ou enfraquecido',
    ],
    failureConditions: ['regressão não explicada'],
    completionCriteria: 'suite completa em verde com diferenças explicadas',
    artifactKinds: ['test_reports'],
  },
  {
    id: 'independent_audit',
    order: 15,
    title: 'Independent audit',
    inputs: ['test reports + data audits'],
    outputs: ['audits (data/provenance/viability/inventory/pipeline) exit 0'],
    requiredPrior: ['regression_testing'],
    validationRules: ['audits de dados e do pipeline em exit 0'],
    failureConditions: ['audit falha sem diagnóstico'],
    completionCriteria: 'todos os audits aprovados',
    artifactKinds: ['audit_outputs'],
  },
  {
    id: 'documentation',
    order: 16,
    title: 'Documentation',
    inputs: ['implementation + audit results'],
    outputs: ['docs/architecture + docs/audit do estágio'],
    requiredPrior: ['independent_audit'],
    validationRules: ['limitações e bloqueios declarados explicitamente'],
    failureConditions: ['documentação esconde implementação incompleta'],
    completionCriteria: 'docs entregues com limitações conhecidas',
    artifactKinds: ['architecture_doc', 'validation_doc'],
  },
  {
    id: 'git_ci_validation',
    order: 17,
    title: 'Git & CI validation',
    inputs: ['docs + código + testes'],
    outputs: ['commit na branch autorizada + CI verde + tree limpa'],
    requiredPrior: ['documentation'],
    validationRules: [
      'push apenas na branch de trabalho',
      'sem merge/tag/release/deploy',
      'diff sem mudanças contratuais de produção',
    ],
    failureConditions: ['CI vermelho', 'mudança contratual não autorizada no diff'],
    completionCriteria: 'CI verde e working tree limpa',
    artifactKinds: ['commit_sha', 'ci_run'],
  },
  {
    id: 'final_approval_checkpoint',
    order: 18,
    title: 'Final approval checkpoint',
    inputs: ['CI verde + documentação'],
    outputs: ['relatório A–Q aguardando aprovação explícita do usuário'],
    requiredPrior: ['git_ci_validation'],
    validationRules: ['nenhum merge/release sem aprovação explícita'],
    failureConditions: ['checkpoint sem relatório completo'],
    completionCriteria: 'relatório entregue; aprovação pendente registrada',
    artifactKinds: ['checkpoint_report'],
  },
] as const;

const STAGE_BY_ID = new Map<IntegrationStageId, IntegrationStageSpec>(
  INTEGRATION_STAGES.map((s) => [s.id, s]),
);

export type IntegrationRunScope = 'production' | 'synthetic_demo';

export interface IntegrationStageProgress {
  state: IntegrationStageState;
  /** Artefatos rastreáveis entregues (kinds ou refs livres). */
  artifacts: string[];
  /** Motivo quando bloqueado; nota opcional em outros estados. */
  note?: string;
}

export interface IntegrationRun {
  lifecycleVersion: string;
  runId: string;
  firmId: string;
  /**
   * 'production' = integração real (catálogo intocado nesta stage);
   * 'synthetic_demo' = demonstração com dados fictícios — nunca entra no
   * catálogo nem no registro de evidências oficial.
   */
  scope: IntegrationRunScope;
  stages: Record<IntegrationStageId, IntegrationStageProgress>;
}

export interface StageAdvanceInput {
  /** Artefatos entregues (obrigatório ≥1 ao concluir). */
  artifacts?: string[];
  /** Nota/justificativa (obrigatória ao bloquear). */
  note?: string;
}

export interface StageAdvanceResult {
  ok: boolean;
  run: IntegrationRun;
  issues: string[];
}

function cloneRun(run: IntegrationRun): IntegrationRun {
  return {
    ...run,
    stages: Object.fromEntries(
      Object.entries(run.stages).map(([k, v]) => [k, { ...v, artifacts: [...v.artifacts] }]),
    ) as Record<IntegrationStageId, IntegrationStageProgress>,
  };
}

/** Cria uma run com todos os estágios `pending`. */
export function createIntegrationRun(input: {
  runId: string;
  firmId: string;
  scope: IntegrationRunScope;
}): IntegrationRun {
  const stages = {} as Record<IntegrationStageId, IntegrationStageProgress>;
  for (const spec of INTEGRATION_STAGES) {
    stages[spec.id] = { state: 'pending', artifacts: [] };
  }
  return {
    lifecycleVersion: INTEGRATION_LIFECYCLE_VERSION,
    runId: input.runId,
    firmId: input.firmId,
    scope: input.scope,
    stages,
  };
}

const ALLOWED_TRANSITIONS: Record<IntegrationStageState, IntegrationStageState[]> = {
  pending: ['in_progress'],
  in_progress: ['complete', 'blocked'],
  blocked: ['in_progress', 'complete'],
  complete: [],
};

/**
 * Avança um estágio. Puro: retorna a run imutada em caso de falha com as
 * razões em `issues` (nunca lança — o chamador decide).
 */
export function advanceIntegrationStage(
  run: IntegrationRun,
  stageId: IntegrationStageId,
  toState: Exclude<IntegrationStageState, 'pending'>,
  input: StageAdvanceInput = {},
): StageAdvanceResult {
  const issues: string[] = [];
  const spec = STAGE_BY_ID.get(stageId);
  if (!spec) {
    return { ok: false, run, issues: [`estágio desconhecido: ${String(stageId)}`] };
  }
  if (run.lifecycleVersion !== INTEGRATION_LIFECYCLE_VERSION) {
    issues.push('versão do lifecycle divergente');
  }
  const current = run.stages[stageId];
  if (!ALLOWED_TRANSITIONS[current.state].includes(toState)) {
    issues.push(`transição inválida ${current.state} → ${toState} em ${stageId}`);
  }
  // Pré-condição: todos os requiredPrior completos.
  for (const prior of spec.requiredPrior) {
    if (run.stages[prior].state !== 'complete') {
      issues.push(`pré-condição não satisfeita: ${prior} precisa estar complete para ${stageId}`);
    }
  }
  if (toState === 'complete') {
    const artifacts = input.artifacts ?? [];
    if (artifacts.length === 0) {
      issues.push(`${stageId}: conclusão exige ≥1 artefato rastreável (${spec.artifactKinds.join('|')})`);
    }
  }
  if (toState === 'blocked' && !(input.note ?? '').trim()) {
    issues.push(`${stageId}: bloqueio exige nota (motivo documentado)`);
  }
  if (issues.length > 0) return { ok: false, run, issues };

  const next = cloneRun(run);
  next.stages[stageId] = {
    state: toState,
    artifacts:
      toState === 'complete' ? [...current.artifacts, ...(input.artifacts ?? [])] : current.artifacts,
    note: input.note ?? current.note,
  };
  return { ok: true, run: next, issues: [] };
}

/** Valida a integridade global de uma run (estados/ordem/artefatos). */
export function validateIntegrationRun(run: IntegrationRun): string[] {
  const issues: string[] = [];
  if (run.lifecycleVersion !== INTEGRATION_LIFECYCLE_VERSION) {
    issues.push('lifecycleVersion desconhecida');
  }
  const known = new Set(INTEGRATION_STAGES.map((s) => s.id));
  for (const id of Object.keys(run.stages) as IntegrationStageId[]) {
    if (!known.has(id)) issues.push(`estágio não canônico na run: ${id}`);
  }
  for (const spec of INTEGRATION_STAGES) {
    const progress = run.stages[spec.id];
    if (!progress) {
      issues.push(`estágio ausente: ${spec.id}`);
      continue;
    }
    if (progress.state === 'complete' && progress.artifacts.length === 0) {
      issues.push(`${spec.id}: complete sem artefatos`);
    }
    if (progress.state === 'blocked' && !(progress.note ?? '').trim()) {
      issues.push(`${spec.id}: blocked sem nota`);
    }
    // Ordem: nenhum estágio completo se um anterior obrigatório não está.
    for (const prior of spec.requiredPrior) {
      if (progress.state !== 'pending' && run.stages[prior].state !== 'complete') {
        issues.push(`${spec.id} avançou com ${prior} não-complete`);
      }
    }
  }
  return issues;
}

export type IntegrationRunStatus =
  | 'not_started'
  | 'in_progress'
  | 'blocked'
  | 'partial'
  | 'complete';

/** Status agregado — suporta conclusão parcial sem fingir completude. */
export function integrationRunStatus(run: IntegrationRun): IntegrationRunStatus {
  const states = INTEGRATION_STAGES.map((s) => run.stages[s.id].state);
  const complete = states.filter((s) => s === 'complete').length;
  const blocked = states.filter((s) => s === 'blocked').length;
  const touched = states.filter((s) => s !== 'pending').length;
  if (complete === INTEGRATION_STAGES.length) return 'complete';
  if (blocked > 0 && complete === 0) return 'blocked';
  if (blocked > 0) return 'partial';
  if (touched === 0) return 'not_started';
  return 'in_progress';
}

/** Pronto p/ checkpoint final:18/18 completos e run válida. */
export function isReadyForFinalApproval(run: IntegrationRun): boolean {
  return validateIntegrationRun(run).length === 0 && integrationRunStatus(run) === 'complete';
}

/** Progresso legível p/ UI/relatório. */
export function integrationRunProgress(run: IntegrationRun): {
  complete: number;
  blocked: number;
  total: number;
  pending: number;
} {
  const states = INTEGRATION_STAGES.map((s) => run.stages[s.id].state);
  return {
    complete: states.filter((s) => s === 'complete').length,
    blocked: states.filter((s) => s === 'blocked').length,
    pending: states.filter((s) => s === 'pending').length,
    total: INTEGRATION_STAGES.length,
  };
}
