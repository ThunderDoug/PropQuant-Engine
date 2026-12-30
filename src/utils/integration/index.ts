/**
 * Stage H · Unified prop-firm integration pipeline — superfície única.
 *
 * Reexporta os módulos do pipeline de integração (lifecycle, compat,
 * geração de presets, propagação de incerteza, validação econômica).
 * Consumidores importam DESTE barrel para não acoplarem a camadas internas.
 */
export {
  INTEGRATION_LIFECYCLE_VERSION,
  INTEGRATION_STAGES,
  createIntegrationRun,
  advanceIntegrationStage,
  validateIntegrationRun,
  integrationRunStatus,
  integrationRunProgress,
  isReadyForFinalApproval,
  type IntegrationStageId,
  type IntegrationStageState,
  type IntegrationStageSpec,
  type IntegrationRun,
  type IntegrationRunScope,
  type IntegrationRunStatus,
  type StageAdvanceResult,
} from './lifecycle';

export {
  assessEconomicCompatibility,
  compatibilityConsistencyIssues,
  type CompatibilityContext,
  type CompatibilityDomain,
  type CompatibilityLevel,
  type CompatibilityOverall,
  type DomainCapability,
  type EconomicCompatibilityReport,
} from './compatibility';

export {
  generatePresetFromContract,
  generationIsolationIssues,
  type EvidenceMappingEntry,
  type GenerationScope,
  type PresetGenerationArtifact,
} from './presetGeneration';

export {
  uncertaintiesForPreset,
  uncertaintiesForProgram,
  propagatePresetUncertainty,
  propagationConsistencyIssues,
  type PresetUncertaintyPropagation,
} from './uncertainty';

export {
  analyticDayExpectation,
  runEconomicValidationSuite,
  type AntiMonotonicityClassification,
  type AntiMonotonicityResult,
  type EconomicValidationOptions,
  type EconomicValidationReport,
  type ValidationCheck,
  type ValidationStatus,
} from './economicValidation';
