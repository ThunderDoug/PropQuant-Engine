// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import type { SavedSimulation } from '../../types/quant.ts';
import { sanitizeCsvCell } from '../security.ts';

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
