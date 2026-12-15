import type { SavedSimulation } from '../types/quant.ts';
import { sanitizeCsvCell } from './security.ts';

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
export { calculateCapitalBonus, calculateTradeSizing, calculateTradeSizingSensitivityMatrix } from './quant/sizing';

// Drawdown floor compartilhado (quant/drawdown) — camada base p/ eligibility/daily/MC
export { computePhaseDrawdownFloor } from './quant/drawdown';

// Consistency, Payout Eligibility (quant/eligibility)
export type { ConsistencyEvaluation, Funded101StageConfig } from './quant/eligibility';
export { evaluateConsistency, evaluatePayoutEligibility } from './quant/eligibility';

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

// Module 6: Seeded Monte Carlo Stochastic Stress Engine (quant/monteCarlo)
export type { MonteCarloOptions } from './quant/monteCarlo';
export { runMonteCarloSimulation } from './quant/monteCarlo';

// ---------------------------------------------------------------------------
// Secure CSV Export (CWE-1236 Protected)
// ---------------------------------------------------------------------------

export function exportSimulationsToCsv(simulations: SavedSimulation[]): string {
  const headers = [
    'ID',
    'Data',
    'Mesa',
    'Modelo',
    'Versao_Contrato',
    'Drawdown_USD',
    'Taxa_Avaliacao_USD',
    'Taxa_Ativacao_USD',
    'Lucro_Adic_USD',
    'Meta_Total_USD',
    'Fator_F',
    'Cenario_A_Liquido_USD',
    'Cenario_B_1Payout_USD',
    'Ativo',
    'Lote_Mesa_LM',
    'Lote_Corretora_LC',
    'Equidade_Necessaria_USD',
    'Deposito_Real_USD',
    'Bonus_Pct',
    'Insumos_Nao_Verificados',
  ];

  const rows = simulations.map((sim) => [
    sanitizeCsvCell(sim.id),
    sanitizeCsvCell(sim.createdAt),
    sanitizeCsvCell(sim.firmName),
    sanitizeCsvCell(sim.firmModel),
    sanitizeCsvCell(sim.contractVersion ?? 'legacy'),
    sanitizeCsvCell(sim.arbitrageInputs.drawdownUsd.toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.evaluationFeeUsd.toFixed(2)),
    sanitizeCsvCell((sim.arbitrageInputs.activationFeeUsd ?? 0).toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.additionalProfitUsd.toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.totalTargetUsd.toFixed(2)),
    sanitizeCsvCell(sim.hedgeFactor.toFixed(4)),
    sanitizeCsvCell(sim.scenarioANet.toFixed(2)),
    sanitizeCsvCell(sim.scenarioBFirstNet.toFixed(2)),
    sanitizeCsvCell(sim.instrumentId),
    sanitizeCsvCell(sim.propFirmLot.toFixed(2)),
    sanitizeCsvCell(sim.brokerHedgeLot.toFixed(2)),
    sanitizeCsvCell(sim.requiredEquityUsd.toFixed(2)),
    sanitizeCsvCell(sim.realDepositUsd.toFixed(2)),
    sanitizeCsvCell(sim.bonusPct.toFixed(0)),
    sanitizeCsvCell(String(sim.unverifiedWarningCount ?? 0)),
  ]);

  return [headers.map((h) => sanitizeCsvCell(h)).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
