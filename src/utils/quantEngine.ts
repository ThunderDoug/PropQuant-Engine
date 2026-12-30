// ---------------------------------------------------------------------------
// B-12 — Fachada de re-exports: todos os motores do antigo god-module vivem
// em ./quant/* (movimento puro, sem mudança de lógica). Os consumidores
// continuam importando de './utils/quantEngine' — caminho inalterado.
// ---------------------------------------------------------------------------

// Financial Precision & Rounding / Formatting Helpers (quant/format)
export {
  roundTo,
  roundCurrency,
  roundLots,
  roundFactor,
  roundPoints,
  formatUsd,
  formatLot,
  formatFactor,
} from './quant/format';

// Fail-closed contract error (quant/errors) e PRNG seeded (quant/prng)
export { ContractIncompleteError } from './quant/errors';
export { createSeededPrng } from './quant/prng';

// Module 1: Arbitrage & Asymmetric Hedging Engine (quant/arbitrage)
export { calculateArbitrage, calculateArbitragePayoffCurve } from './quant/arbitrage';

// Module 2/3: Trade Sizing + Capital Bonus (quant/sizing)
export { calculateCapitalBonus, calculateTradeSizing, calculateTradeSizingSensitivityMatrix, toFuturesMinis } from './quant/sizing';

// Drawdown floor compartilhado (quant/drawdown) — camada base p/ eligibility/daily/MC
export { computePhaseDrawdownFloor, describeFundedFloorRule, isClosedByPayout, peakAfterPayout } from './quant/drawdown';

// Consistency, Payout Eligibility (quant/eligibility)
export type { ConsistencyEvaluation, Funded101StageConfig } from './quant/eligibility';
export {
  allowsUncoveredPayout,
  evaluateConsistency,
  evaluatePayoutEligibility,
  getFundedContractMinDays,
  getPayoutCapUsd,
  getPayoutCycleTradingDays,
  getScalingLimit,
  getWithdrawalPct,
  hasReachedPayoutLimit,
} from './quant/eligibility';

// Phase-by-Phase Chronological Simulator & State Machine (quant/daily)
export {
  computeIntradayWorstEquity,
  evaluateDailyBreach,
  evaluateFloorBreach,
  runDailySimulation,
  calculateStepPreview,
} from './quant/daily';

// Preset & Stochastic Trajectory Generators (quant/trajectories)
export type { RandomSimulationOptions } from './quant/trajectories';
export {
  generateApprovalTrajectory,
  generateRandomTrajectory,
  generateStopOutTrajectory,
} from './quant/trajectories';

// Module 5: Funded 10:1 / 1:10 Method Sizing (quant/method101)
export { calculateFundedMethod101 } from './quant/method101';

// Secure CSV Export (CWE-1236 Protected) (quant/csv)
export { exportSimulationsToCsv } from './quant/csv';

// Module 6: Seeded Monte Carlo Stochastic Stress Engine (quant/monteCarlo)
export type { MonteCarloOptions } from './quant/monteCarlo';
export { aggregateMonteCarloRuns, runMonteCarloSimulation } from './quant/monteCarlo';

