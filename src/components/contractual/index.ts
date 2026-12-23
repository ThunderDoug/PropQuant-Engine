/**
 * Stage F · Barrel dos componentes de transparência contratual.
 * A lógica de status vive em `src/utils/contractualPresentation` e os dados em
 * `src/utils/contractualTransparencyData` — estes componentes só apresentam.
 */
export { ContractualStatusBadge, ContractualFieldDetail, ContractualUncertaintyNotice } from './ContractualStatus';
export { EconomicCompatibilityBadge, EconomicCompatibilityDetail } from './EconomicCompatibility';
export {
  EvidenceExplorer,
  UncertaintyRegisterPanel,
  ScenarioClassificationPanel,
  ContractualTransparencySummary,
  LucidProgramStatusCards,
} from './ContractualTransparencyPanels';
