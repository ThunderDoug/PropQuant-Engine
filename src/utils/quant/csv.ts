// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { firmIdFromName } from '../../data/firmPolicies.ts';
import { rateEconomicViability, rateHedging } from '../../data/firmRatings.ts';
import type { SavedSimulation } from '../../types/quant.ts';
import { SIMULATION_DATA_CLASSIFICATION } from '../contractualExports.ts';
import { PAYOUT_CASH_DISCLOSURE, payoutCashFromKeyOutputs } from '../payoutCash.ts';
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
    // Stage F · transparência contratual (aditivas — colunas existentes intactas):
    // classificação do dado (simulação de usuário NUNCA é preset contratual),
    // veredito/label/gaps de evidência e data da última verificação.
    'Classificacao_Dados',
    'Evidencia_Verdico',
    'Evidencia_Label',
    'Evidencia_Gaps',
    'Ultima_Verificacao_Evidencia',
    // Avaliações separadas: a proibição contratual não muda a econômica.
    'Hedge_Status',
    'Viabilidade_Economica',
    'Compatibilidade_Contratual',
    'Elegibilidade_Execucao',
    // Médias por jornada do Monte Carlo salvo; vazias quando o registro não as tem.
    'MC_Debito_Bruto_Conta_Mesa_USD',
    'MC_Recebimento_Liquido_Trader_USD',
    'MC_Resultado_Caixa_Externo_USD',
    'MC_Equity_Trading_Final_USD',
    'Aviso_Saques_Caixa',
    // Versão da conta não confirmada e premissas operacionais.
    'Ressalvas_Regras',
  ];

  const rows = simulations.map((sim) => {
    const cash = payoutCashFromKeyOutputs(sim.keyOutputs);
    const hedging = rateHedging(firmIdFromName(sim.firmName));
    const rawActivationFee = sim.arbitrageInputs.activationFeeUsd;
    const activationFee = rawActivationFee == null || !Number.isFinite(rawActivationFee) ? null : rawActivationFee;
    const { economic } = rateEconomicViability(
      activationFee === null ? null : sim.arbitrageInputs.evaluationFeeUsd + activationFee,
      sim.arbitrageInputs.drawdownUsd,
    );
    return [
    sanitizeCsvCell(sim.id),
    sanitizeCsvCell(sim.createdAt),
    sanitizeCsvCell(sim.firmName),
    sanitizeCsvCell(sim.firmModel),
    sanitizeCsvCell(sim.contractVersion ?? 'legacy'),
    sanitizeCsvCell(sim.arbitrageInputs.drawdownUsd.toFixed(2)),
    sanitizeCsvCell(sim.arbitrageInputs.evaluationFeeUsd.toFixed(2)),
    sanitizeCsvCell(activationFee === null ? '' : activationFee.toFixed(2)),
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
    sanitizeCsvCell(SIMULATION_DATA_CLASSIFICATION),
    sanitizeCsvCell(
      sim.evidenceSnapshot?.verdict ?? sim.evidenceStatus ?? 'nao_capturada',
    ),
    sanitizeCsvCell(sim.evidenceSnapshot?.label ?? ''),
    sanitizeCsvCell((sim.evidenceSnapshot?.gapIds ?? []).join('|')),
    sanitizeCsvCell(sim.evidenceSnapshot?.lastVerifiedDate ?? ''),
    sanitizeCsvCell(hedging.hedgingStatus),
    sanitizeCsvCell(economic),
    sanitizeCsvCell(hedging.contractual),
    sanitizeCsvCell(hedging.execution),
    sanitizeCsvCell(cash?.grossAccountDebitUsd?.toFixed(2)),
    sanitizeCsvCell(cash?.netPayoutReceiptUsd?.toFixed(2)),
    sanitizeCsvCell(cash?.externalCashNetUsd?.toFixed(2)),
    sanitizeCsvCell(cash?.endingTradingEquityUsd?.toFixed(2)),
    sanitizeCsvCell(PAYOUT_CASH_DISCLOSURE),
    sanitizeCsvCell((sim.evidenceSnapshot?.ruleCaveats ?? []).join(' · ')),
    ];
  });

  return [headers.map((h) => sanitizeCsvCell(h)).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
