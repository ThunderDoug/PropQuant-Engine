/**
 * As quatro grandezas de um saque, com o mesmo nome em toda tela e exportação:
 * débito bruto na conta da mesa, recebimento líquido do trader, caixa externo
 * e equity de trading. Semântica: docs/audit/e03-e04-payout-cash-semantics.md.
 */
import type { HistoryRecord } from '../types/history';
import type { DailySimulationSummary, MonteCarloSummary } from '../types/quant';

export const PAYOUT_CASH_DISCLOSURE =
  'O débito bruto do saque sai do equity de trading da conta da mesa. O recebimento líquido é o que sobra ao trader ' +
  'depois do split e da tarifa: entra no caixa externo e nunca aumenta o equity de trading. ' +
  'Os saques são premissa do modelo (pagos quando elegíveis), não transferências observadas. ' +
  'Caixa líquido = recebimentos líquidos + reembolso de taxa − taxas pagas + o resultado do hedge espelho (com o próprio sinal) − perda de trading ' +
  'cobrada no encerramento; essa perda só existe quando o mercado consome o drawdown (stop de trading) — um saque que ' +
  'encerra a conta não é perda de trading e não é cobrado por ela.';

export const PORTFOLIO_CASH_DISCLOSURE =
  'O débito bruto do saque sai do equity de trading da conta da mesa. O recebimento líquido entra no caixa externo e ' +
  'nunca aumenta o equity de trading. "Entrada em caixa" é dinheiro externo digitado por você: não é tratado como saque ' +
  'e não debita a conta da mesa. O saque disponível é uma oportunidade, não um recebimento. ' +
  'Entradas repetidas de mesmo valor são somadas: sem identificador de transação, não há como detectar duplicatas.';

export interface PayoutCashFigures {
  /** `mc_mean_per_run`: médias por jornada. `daily_total`: totais da simulação. */
  scope: 'mc_mean_per_run' | 'daily_total';
  grossAccountDebitUsd: number | null;
  netPayoutReceiptUsd: number | null;
  /** Resultado no caixa externo: recebimentos e hedge, menos taxas. */
  externalCashNetUsd: number | null;
  endingTradingEquityUsd: number | null;
}

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const usd = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Lê do resumo ou de um registro salvo. O que o registro não gravou fica `null`:
 * o bruto não é recalculado a partir do líquido, porque o split da época pode
 * não ser o atual.
 */
function fromMonteCarlo(result: Fields): PayoutCashFigures {
  return {
    scope: 'mc_mean_per_run',
    grossAccountDebitUsd: usd(result.avgGrossAccountDebitUsd),
    // Registros antigos só têm `avgGrossPayoutsReceivedUsd`, que apesar do nome é líquido.
    netPayoutReceiptUsd: usd(result.avgAssumedPaidNetPayoutUsd) ?? usd(result.avgGrossPayoutsReceivedUsd),
    externalCashNetUsd: usd(result.expectedNetUsd),
    endingTradingEquityUsd: usd(result.avgEndingTradingEquityUsd),
  };
}

function fromDaily(result: Fields): PayoutCashFigures {
  return {
    scope: 'daily_total',
    grossAccountDebitUsd: usd(result.payoutsGrossDebitedTotalUsd),
    netPayoutReceiptUsd: usd(result.payoutsReceivedTotalUsd),
    externalCashNetUsd: usd(result.finalNetOutcomeUsd),
    endingTradingEquityUsd: usd(result.endingTradingEquityUsd),
  };
}

export const payoutCashFromMonteCarlo = (summary: MonteCarloSummary): PayoutCashFigures =>
  fromMonteCarlo(summary as unknown as Fields);

export const payoutCashFromDaily = (summary: DailySimulationSummary): PayoutCashFigures =>
  fromDaily(summary as unknown as Fields);

/** Saídas do Monte Carlo guardadas num cenário salvo; `null` se nenhuma foi guardada. */
export const payoutCashFromKeyOutputs = (keyOutputs: unknown): PayoutCashFigures | null =>
  isFields(keyOutputs) ? fromMonteCarlo(keyOutputs) : null;

/** `null` quando o registro não descreve uma execução com saques. */
export function payoutCashFromRecord(record: HistoryRecord): PayoutCashFigures | null {
  const { result, outputs } = record.snapshot;
  if (record.type === 'mc_run') return isFields(result) ? fromMonteCarlo(result) : null;
  if (record.type === 'daily_run') return isFields(result) ? fromDaily(result) : null;
  if (record.type === 'scenario_save') return isFields(outputs) ? payoutCashFromKeyOutputs(outputs.monteCarlo) : null;
  return null;
}
