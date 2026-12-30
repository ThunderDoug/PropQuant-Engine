/**
 * R3.6 · Identidade ÚNICA do caixa consolidado do trader.
 *
 * Um run produz **cinco** eventos monetários, e só eles:
 *
 *   1. recebimento LÍQUIDO de cada saque  (dinheiro que chega ao trader);
 *   2. reembolso de taxa do saque         (contratual, quando previsto);
 *   3. taxas pagas                        (avaliação, ativação, reset);
 *   4. P&L acumulado do hedge espelho     (leg de bolsa, sinal próprio);
 *   5. perda de TRADING cobrada no fim    (o buffer da conta consumido pelo
 *                                          mercado no encerramento).
 *
 *   caixa líquido = 1 + 2 − 3 + 4 − 5
 *
 * O que NÃO entra na conta:
 *
 * - **Débito bruto do saque.** Ele sai do equity de trading da conta da mesa;
 *   não é caixa do trader e não é perda. Só o recebimento líquido (1) entra.
 *   O bruto existe para medir o que a conta perdeu por transferência, não por
 *   P&L.
 * - **Recebimento como ganho de equity.** O saque nunca aumenta o equity de
 *   trading: `bookPayout` debita a conta e credita o caixa externo.
 * - **Perda inventada no encerramento pelo saque.** Se a conta morre porque o
 *   próprio saque a deixou no piso, o buffer não foi perdido no mercado: ele
 *   foi retirado (e o lucro que o originou é exatamente o que produziu o P&L
 *   negativo do hedge, já no termo 4). Cobrar o drawdown ali inventaria uma
 *   perda de trading sem contraparte e violaria a invariância abaixo.
 *
 * **Invariância do encerramento (o teste que fecha a conta):** o ato de
 * encerrar não tem conteúdo de P&L próprio. Para os MESMOS eventos até o dia
 * do saque,
 *
 *   caixa(saque que encerra) == caixa(saque que não encerra) == caixa do 1º
 *   payout naquele dia.
 *
 * Qualquer diferença entre os dois viria de eventos FUTUROS — que não existem
 * em um run encerrado.
 *
 * A perda de trading (5) só existe em encerramento por **stop de trading**
 * (`daily`, `max_drawdown`, `intraday`): ali a conta perdeu seu buffer para o
 * mercado e é isso que o hedge espelho segura (modo `include_dd`). Nos modos
 * `fee_only` o hedge não segura a perda da mesa, então nada é cobrado — a
 * regra não mudou (R1).
 *
 * Motores que aplicam esta identidade: Monte Carlo (`monteCarlo.ts`) e replay
 * diário (`daily.ts`). `contractualLifecycleEngine.ts` e
 * `contractualPayoffEngine.ts` classificam estado contratual e não calculam
 * caixa consolidado; `payoutCash.ts` apenas exibe os números acima.
 */
import { roundCurrency } from './format.ts';

/** Código terminal do encerramento causado pelo débito do próprio saque. */
export const PAYOUT_INDUCED_CLOSURE_REASON = 'post_payout_drawdown_breached';

export interface ConsolidatedCashInputs {
  /** Soma dos recebimentos LÍQUIDOS de saques (nunca o débito bruto). */
  netPayoutReceiptsUsd: number;
  /** Reembolso de taxa recebido junto do saque (0 quando não previsto). */
  feeRefundUsd: number;
  /** Taxas pagas até aqui (avaliação + ativação + resets). */
  feesPaidUsd: number;
  /** P&L acumulado do hedge espelho — leg de bolsa, com o próprio sinal. */
  hedgeMirrorPnlUsd: number;
  /** Perda de trading cobrada no encerramento — ver `chargedTradingLossUsd`. */
  tradingLossChargeUsd: number;
}

/**
 * Caixa líquido consolidado. O resultado é o número que o app reporta como
 * `expectedNetUsd` (MC) / `finalNetOutcomeUsd` (replay diário).
 */
export function consolidatedNetCashUsd(inputs: ConsolidatedCashInputs): number {
  return roundCurrency(
    inputs.netPayoutReceiptsUsd +
      inputs.feeRefundUsd -
      inputs.feesPaidUsd +
      inputs.hedgeMirrorPnlUsd -
      inputs.tradingLossChargeUsd
  );
}

export interface TradingLossChargeInputs {
  /** O run terminou em stop? (qualquer razão) */
  isStop: boolean;
  /**
   * O encerramento foi causado pelo débito do saque
   * (`post_payout_drawdown_breached`)? Se sim, não existe perda de trading.
   */
  payoutInducedClosure: boolean;
  /** `hedgeFactorMode === 'fee_only'`: o hedge não segura a perda da mesa. */
  feeOnlyHedge: boolean;
  /** Limite de drawdown da fase em que o run terminou. */
  drawdownLimitUsd: number;
}

/**
 * Perda de trading cobrada no encerramento: o buffer da conta consumido pelo
 * mercado, que o hedge espelho segura no modo `include_dd`.
 *
 * Retorna 0 quando: o run não terminou; o encerramento veio do próprio saque
 * (R3.6 — o buffer foi retirado, não perdido); ou o hedge é `fee_only`.
 */
export function chargedTradingLossUsd(inputs: TradingLossChargeInputs): number {
  if (!inputs.isStop) return 0;
  if (inputs.payoutInducedClosure) return 0;
  if (inputs.feeOnlyHedge) return 0;
  return inputs.drawdownLimitUsd;
}
