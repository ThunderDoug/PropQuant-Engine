/**
 * Stage F · Classificação de dados em exports (F6).
 *
 * Regras:
 *  - Simulações de usuário são exportadas com classificação EXPLÍCITA
 *    (`simulacao_usuario_nao_contratual`) — nunca parecem presets contratuais.
 *  - O export de transparência carrega registro completo (status, evidências,
 *    decisões) e a classificação de cada cenário (hipotético vs documentado).
 *  - Nenhum valor hipotético é gravado em campo de regra contratual verificada.
 *  - O export NUNCA altera o catálogo nem a versão vigente.
 */
import { HEDGING_POLICIES, firmIdFromName, type HedgingPolicy } from '../data/firmPolicies';
import { rateEconomicViability, rateHedging, rateFirm, type FirmRatings } from '../data/firmRatings';
import type { SavedSimulation } from '../types/quant';
import { BASE_CATALOG } from '../data/catalogBase';
import { CURRENT_CATALOG_VERSION } from './catalogStorage';
import { PAYOUT_CASH_DISCLOSURE, payoutCashFromKeyOutputs, type PayoutCashFigures } from './payoutCash';
import {
  SIMULATION_DATA_CLASSIFICATION_LABELS,
  UNCERTAINTY_REGISTER,
  buildTransparencySummary,
  type ScenarioClassification,
  type UncertaintyRegister,
} from './contractualTransparencyData';

export const SIMULATION_DATA_CLASSIFICATION = 'simulacao_usuario_nao_contratual';

export interface ClassifiedSimulation extends SavedSimulation {
  /** Classificação canônica — uma simulação de usuário nunca é preset contratual. */
  dataClassification: typeof SIMULATION_DATA_CLASSIFICATION;
  /** Econômica, contratual e de execução, separadas; o hedge é sempre simulado. */
  ratings: FirmRatings;
  /** Médias por jornada do Monte Carlo salvo; `null` se o registro não as tem. */
  payoutCash: PayoutCashFigures | null;
  payoutCashDisclosure: string;
}

/** Anota cada simulação com sua classificação (aditivo — campos originais intactos). */
export function classifySimulations(simulations: SavedSimulation[]): ClassifiedSimulation[] {
  return simulations.map((sim) => {
    const rawActivationFee = sim.arbitrageInputs.activationFeeUsd;
    const activationFee = rawActivationFee == null || !Number.isFinite(rawActivationFee) ? null : rawActivationFee;
    return {
    ...sim,
    dataClassification: SIMULATION_DATA_CLASSIFICATION,
    ratings: {
      ...rateEconomicViability(
        activationFee === null ? null : sim.arbitrageInputs.evaluationFeeUsd + activationFee,
        sim.arbitrageInputs.drawdownUsd,
      ),
      ...rateHedging(firmIdFromName(sim.firmName)),
    },
      payoutCash: payoutCashFromKeyOutputs(sim.keyOutputs),
      payoutCashDisclosure: PAYOUT_CASH_DISCLOSURE,
    };
  });
}

export interface ExportedScenarioClassification {
  id: string;
  classification: ScenarioClassification;
  contractual: boolean;
  assumption: string;
  prohibited: string;
}

export interface TransparencyExportPayload {
  format: 'propquant-contractual-transparency';
  version: 1;
  generatedAt: string;
  /** Versão vigente do catálogo — nunca alterada neste export. */
  catalogVersion: string;
  catalog: ReturnType<typeof buildTransparencySummary>;
  /** Registro completo da Stage E — status, fontes e decisões preservados. */
  register: UncertaintyRegister;
  /** Classificação explícita de cada cenário de sensibilidade. */
  scenarios: ExportedScenarioClassification[];
  /** Regras de hedge conferidas; mesa fora da lista = UNVERIFIED. */
  hedgingPolicies: readonly HedgingPolicy[];
  /** Avaliações separadas por cada preset vigente (não herdadas pelo histórico). */
  presetRatings: Array<{ presetId: string; firmId: string; name: string; model: string; ratings: FirmRatings }>;
  disclaimer: string;
}

/**
 * Export de transparência contratual — fonte única = artefatos de auditoria
 * (register JSON). Preserva: status de verificação, refs de evidência,
 * classificação de cenários, campos não resolvidos, indicadores de padrão
 * técnico e requisitos de autorização do usuário (todos presentes no registro).
 */
export function buildTransparencyExportPayload(
  generatedAt = new Date().toISOString(),
): TransparencyExportPayload {
  return {
    format: 'propquant-contractual-transparency',
    version: 1,
    generatedAt,
    catalogVersion: CURRENT_CATALOG_VERSION,
    catalog: buildTransparencySummary(),
    register: UNCERTAINTY_REGISTER,
    scenarios: UNCERTAINTY_REGISTER.sensitivityScenarios.map((s) => ({
      id: s.id,
      classification: s.contractual ? 'documented_arithmetic' : 'hypothetical_non_contractual',
      contractual: s.contractual,
      assumption: s.assumption,
      prohibited: s.prohibited,
    })),
    hedgingPolicies: HEDGING_POLICIES,
    presetRatings: BASE_CATALOG.map((preset) => ({
      presetId: preset.id,
      firmId: preset.firmId,
      name: preset.name,
      model: preset.model,
      ratings: rateFirm(preset),
    })),
    disclaimer:
      'Cenários hipotéticos NÃO são presets contratuais e nunca substituem regras verificadas. ' +
      SIMULATION_DATA_CLASSIFICATION_LABELS +
      ' Dados contratuais e hipóteses permanecem classificados — nenhum valor hipotético é exportado em campo de regra verificada.',
  };
}
