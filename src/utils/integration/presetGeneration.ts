/**
 * Stage H · G7 — Deterministic preset-generation pipeline (consolidação).
 *
 * O catálogo NÃO é gerado por este módulo (production fica intocado). A
 * função compõe as peças já existentes — `resolveAndMaterialize` (resolver
 * puro + builder estrito), `buildEvidenceIndex`/`resolveEvidenceRefs`
 * (evidência por referência), o registro Stage E (incerteza) e o contrato
 * de compatibilidade Stage H — em UM artefato rastreável por geração:
 *
 *   preset validado (ou falha explícita) + evidence mapping +
 *   verification status + uncertainty mapping + compatibility report.
 *
 * Invariantes: determinístico, sem defaults silenciosos, sem colisão de
 * identidade, capaz de representar ZERO presets para um programa.
 */
import type {
  AccountSizeContractRecord,
  ContractualEvidence,
  FirmScopeRules,
  PropFirmProgram,
} from '../../types/contractualCatalog';
import type { PropFirmPreset, VerificationStatus } from '../../types/quant';
import {
  buildEvidenceIndex,
  resolveEvidenceRefs,
} from '../contractualCatalog';
import { resolveAndMaterialize } from '../contractualResolver';
import {
  assessEconomicCompatibility,
  type CompatibilityContext,
  type EconomicCompatibilityReport,
} from './compatibility';
import { UNCERTAINTY_REGISTER, type UncertaintyRegisterEntry } from '../contractualTransparencyData';
import { BASE_CATALOG } from '../../data/catalogBase';
import { DEFAULT_PROP_FIRMS_2026 } from '../../data/propFirms2026';

export type GenerationScope = 'production' | 'synthetic_demo';

export interface EvidenceMappingEntry {
  evidenceId: string;
  sourceUrl: string;
  sourceType: ContractualEvidence['sourceType'];
  collectedAt: string;
  contentHash?: string;
  /** Campos (refs) do registro materializado que citam esta evidência. */
  citedBy: string[];
}

export interface PresetGenerationArtifact {
  ok: boolean;
  issues: string[];
  scope: GenerationScope;
  /** Preset validado quando ok. */
  preset?: PropFirmPreset;
  verificationStatus?: VerificationStatus;
  evidenceMapping: EvidenceMappingEntry[];
  uncertaintyEntries: UncertaintyRegisterEntry[];
  compatibility?: EconomicCompatibilityReport;
  /** true ⟹ id colide com o catálogo de produção (geração inválida). */
  productionCollision: boolean;
  /** refs citadas no preset que não resolvem no pool de evidência. */
  unresolvedEvidenceRefs: string[];
}

function collectEvidence(
  firm: FirmScopeRules,
  program: PropFirmProgram | null,
  account: AccountSizeContractRecord,
): ContractualEvidence[] {
  const all: ContractualEvidence[] = [
    ...firm.evidence,
    ...(program ? program.evidence : []),
    ...account.evidence,
  ];
  const seen = new Set<string>();
  return all.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/** Gera o preset de UM tamanho a partir dos registros contratuais. */
export function generatePresetFromContract(input: {
  firm: FirmScopeRules;
  program: PropFirmProgram | null;
  account: AccountSizeContractRecord;
  scope?: GenerationScope;
  compatibilityContext?: CompatibilityContext;
}): PresetGenerationArtifact {
  const scope = input.scope ?? 'production';
  const result = resolveAndMaterialize({
    firm: input.firm,
    program: input.program,
    account: input.account,
  });

  const evidencePool = collectEvidence(input.firm, input.program, input.account);
  const index = buildEvidenceIndex(
    input.firm.evidence,
    input.program ? input.program.evidence : [],
    input.account.evidence,
  );

  if (!result.ok) {
    return {
      ok: false,
      issues: result.issues,
      scope,
      evidenceMapping: evidencePool.map((e) => ({
        evidenceId: e.id,
        sourceUrl: e.sourceUrl,
        sourceType: e.sourceType,
        collectedAt: e.collectedAt,
        contentHash: e.contentHash,
        citedBy: [],
      })),
      uncertaintyEntries: [],
      productionCollision: false,
      unresolvedEvidenceRefs: [],
    };
  }

  const preset = result.preset;

  // Evidence mapping: refs citadas no preset (sourceUrls + evidenceRefs de
  // cada ContractualValue) resolvem para os MESMOS objetos do pool.
  const citedRefs = new Set<string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.evidenceRefs)) {
      for (const ref of record.evidenceRefs) {
        if (typeof ref === 'string') citedRefs.add(ref);
      }
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(preset);

  const resolved = resolveEvidenceRefs([...citedRefs], index);
  const citedBy = new Map<string, string[]>();
  // Reconstroi quais refs pertencem a quais campos (caminho no preset).
  const walkField = (node: unknown, path: string): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => walkField(item, `${path}[${i}]`));
      return;
    }
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.evidenceRefs)) {
      for (const ref of record.evidenceRefs) {
        if (typeof ref !== 'string') continue;
        const list = citedBy.get(ref) ?? [];
        if (!list.includes(path)) list.push(path);
        citedBy.set(ref, list);
      }
    }
    for (const [key, value] of Object.entries(record)) {
      walkField(value, path ? `${path}.${key}` : key);
    }
  };
  walkField(preset, '');

  // Mapeamento = pool COMPLETO da geração (firm+program+account) com os
  // campos do preset que citam cada evidência; URLs herdadas em
  // `preset.sourceUrls` contam como citação de proveniência.
  const evidenceMapping: EvidenceMappingEntry[] = evidencePool.map((e) => ({
    evidenceId: e.id,
    sourceUrl: e.sourceUrl,
    sourceType: e.sourceType,
    collectedAt: e.collectedAt,
    contentHash: e.contentHash,
    citedBy:
      citedBy.get(e.id) ??
      (preset.sourceUrls.includes(e.sourceUrl) ? ['preset.sourceUrls'] : []),
  }));

  const uncertaintyEntries = UNCERTAINTY_REGISTER.entries.filter(
    (entry) => entry.affectedPresetIds.includes(preset.id),
  );

  const compatibility = assessEconomicCompatibility(preset, input.compatibilityContext ?? {});

  const productionIds = new Set<string>([
    ...BASE_CATALOG.map((p) => p.id),
    ...DEFAULT_PROP_FIRMS_2026.map((p) => p.id),
  ]);
  const productionCollision = productionIds.has(preset.id);
  const resolvedIds = new Set(resolved.map((e) => e.id));
  const unresolvedEvidenceRefs = [...citedRefs].filter((id) => !resolvedIds.has(id));

  return {
    ok: true,
    issues: [],
    scope,
    preset,
    verificationStatus: preset.verificationStatus,
    evidenceMapping,
    uncertaintyEntries,
    compatibility,
    productionCollision,
    unresolvedEvidenceRefs,
  };
}

/**
 * Guarda de isolamento: geração sintética nunca pode colidir com produção.
 * Retorna as violações (vazio = ok).
 */
export function generationIsolationIssues(artifact: PresetGenerationArtifact): string[] {
  const issues: string[] = [];
  if (artifact.scope === 'synthetic_demo' && artifact.productionCollision) {
    issues.push(`preset sintético colide com catálogo de produção: ${artifact.preset?.id}`);
  }
  if (artifact.scope === 'synthetic_demo' && artifact.ok && !artifact.preset) {
    issues.push('geração sintética ok sem preset');
  }
  return issues;
}
