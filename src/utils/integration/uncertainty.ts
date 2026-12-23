/**
 * Stage H · G4 — Unified uncertainty propagation.
 *
 * FONTES ÚNICAS (nada é duplicado aqui):
 * - `UNCERTAINTY_REGISTER` (docs/audit/contractual-uncertainty-register.json)
 *   é a única verdade sobre incerteza contratual aberta;
 * - `buildEconomicUncertaintyNotices()` (Stage F) é o único conjunto de
 *   avisos econômicos;
 * - `validateFirmContract` é o único gate fail-closed de simulação;
 * - `assessEconomicCompatibility` (Stage H) é a única avaliação de
 *   capacidade do motor.
 *
 * Este módulo só PROPAGA: preset → incertezas, compatibilidade → avisos,
 * garantindo que toda incerteza material apareça nos mesmos lugares nos
 * contratos de validação, simulação, portfólio e UI.
 */
import type { PropFirmPreset } from '../../types/quant';
import { validateFirmContract } from '../contractual';
import {
  UNCERTAINTY_REGISTER,
  buildEconomicUncertaintyNotices,
  registerEntriesFor,
  type EconomicUncertaintyNotice,
  type UncertaintyRegisterEntry,
} from '../contractualTransparencyData';
import type { EconomicCompatibilityReport } from './compatibility';

/** Incertezas do registro que afetam UM preset (pelo id — sem inferência). */
export function uncertaintiesForPreset(presetId: string): UncertaintyRegisterEntry[] {
  return UNCERTAINTY_REGISTER.entries.filter((e) => e.affectedPresetIds.includes(presetId));
}

/** Incertezas por programa (reexporta o acesso Stage E — mesma fonte). */
export function uncertaintiesForProgram(programId: string): UncertaintyRegisterEntry[] {
  return registerEntriesFor(programId);
}

export interface PresetUncertaintyPropagation {
  presetId: string;
  /** Contrato incompleto? (gate de simulação — fail-closed). */
  contractBlocked: boolean;
  missingCriticalFields: string[];
  compatibilityBlocked: boolean;
  materialGaps: string[];
  registerEntryIds: string[];
  /** Avisos Stage F já curados que citam essas entradas. */
  notices: EconomicUncertaintyNotice[];
  /**
   * Exclusões ilegítimas: contas incompletas que sumiriam do portfólio.
   * O consumidor DEVE exibir/rotular — nunca remover silenciosamente.
   */
  portfolioDisclosureRequired: boolean;
}

/** Propaga a incerteza de um preset para todos os consumidores. */
export function propagatePresetUncertainty(
  preset: PropFirmPreset,
  report: EconomicCompatibilityReport,
): PresetUncertaintyPropagation {
  const validation = validateFirmContract(preset);
  const entryIds = new Set<string>([
    ...report.uncertaintyEntryIds,
    ...uncertaintiesForPreset(preset.id).map((e) => e.id),
  ]);
  const allNotices = buildEconomicUncertaintyNotices();
  const notices = allNotices.filter((n) => entryIds.has(n.entryId));

  const contractBlocked = !validation.isCompleteForSimulation;
  const compatibilityBlocked = report.overall === 'blocked';
  const materialGaps = [...report.materialGaps];
  const registerEntryIds = [...entryIds];

  return {
    presetId: preset.id,
    contractBlocked,
    missingCriticalFields: validation.missingCriticalFields,
    compatibilityBlocked,
    materialGaps,
    registerEntryIds,
    notices,
    portfolioDisclosureRequired:
      contractBlocked ||
      compatibilityBlocked ||
      materialGaps.length > 0 ||
      registerEntryIds.length > 0,
  };
}

/**
 * Invariante de propagação: se o contrato está incompleto, a simulação está
 * bloqueada E a conta precisa de divulgação no portfólio. Retorna issues
 * (vazio = ok) — usada pelos testes e pelo audit do pipeline.
 */
export function propagationConsistencyIssues(
  presets: readonly PropFirmPreset[],
  reports: Map<string, EconomicCompatibilityReport>,
): string[] {
  const issues: string[] = [];
  for (const preset of presets) {
    const report = reports.get(preset.id);
    if (!report) {
      issues.push(`${preset.id}: sem relatório de compatibilidade`);
      continue;
    }
    const propagation = propagatePresetUncertainty(preset, report);
    const validation = validateFirmContract(preset);
    if (!validation.isCompleteForSimulation && !propagation.portfolioDisclosureRequired) {
      issues.push(`${preset.id}: contrato incompleto sem divulgação de portfólio`);
    }
    if (!validation.isCompleteForSimulation && !propagation.compatibilityBlocked) {
      issues.push(`${preset.id}: contrato incompleto mas compatibilidade não-bloqueada`);
    }
    if (propagation.registerEntryIds.length !== report.uncertaintyEntryIds.length) {
      const reportSet = new Set(report.uncertaintyEntryIds);
      for (const id of propagation.registerEntryIds) {
        if (!reportSet.has(id)) {
          // entrada vinda só do acesso por preset — permitido, mas deve
          // estar no register (fonte única).
          const exists = UNCERTAINTY_REGISTER.entries.some((e) => e.id === id);
          if (!exists) issues.push(`${preset.id}: entryId ${id} fora do registro`);
        }
      }
    }
  }
  return issues;
}
