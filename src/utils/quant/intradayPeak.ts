/**
 * R3.10 · Pico intradiário: premissa sintética do Monte Carlo × dado observado.
 *
 * PROBLEMA (baseline): o Monte Carlo gerava, para cada dia de uma conta com
 * drawdown **trailing intraday**, um pico intradiário **sintético** igual a
 * `round(TP × U(0.25, 0.85))` e usava esse pico para subir o high-water mark —
 * ou seja, para subir o piso de drawdown e, por consequência, a probabilidade de
 * stop. O número aparecia em todo resultado daquelas mesas sem que nada no
 * resultado, na tela ou no cenário salvo dissesse que ele é **premissa**, e não
 * observação. A fórmula estava embutida no laço do motor (`monteCarlo.ts`), sem
 * nome, sem limites declarados e sem como um teste verificá-la.
 *
 * CONTRATO DESTE MÓDULO (o que a R3.10 estabelece):
 * - a distribuição do pico sintético é **declarada em um só lugar**
 *   (`SYNTHETIC_INTRADAY_PEAK`), com base (TP do dia), limites (0,25–0,85) e
 *   média teórica (0,55);
 * - ela é aplicada **somente** quando a regra de drawdown vigente é
 *   `trailing_intraday` ou `trailing_intraday_locked`; em qualquer outra regra o
 *   pico não toca o piso (o sorteio do ramo `U(0.05, 0.20)` existe e é mantido
 *   para não deslocar o fluxo do PRNG — ver `GENERIC_WIN_PEAK_FRACTION`);
 * - **nada** é apresentado como observado: o resultado carrega
 *   `intradayPeakSource = 'synthetic_uniform_of_tp'` e o texto de divulgação;
 * - a distribuição **não** foi "melhorada": continua uniforme em [0,25, 0,85] do
 *   TP e continua sendo sorteada **em todo dia** da conta intraday — inclusive
 *   em dia de perda (o pico é medido a partir do equity de abertura);
 * - a simulação diária (`runDailySimulation`) é o caminho **observado**: ali o
 *   pico vem do dataset do usuário (`DailyTradeEntry.intradayPeakOffsetUsd`) e
 *   não há geração sintética. Os dois caminhos são distinguidos pelo rótulo
 *   (`INTRADAY_PEAK_OBSERVED_NOTE` × `SYNTHETIC_INTRADAY_PEAK_DISCLOSURE`).
 */

import type { DrawdownMethodology } from '../../types/quant.ts';

/** Frações do TP usadas pelo gerador sintético do Monte Carlo. */
export const SYNTHETIC_INTRADAY_PEAK = {
  /** Limite inferior da fração do TP. */
  lowFraction: 0.25,
  /** Limite superior da fração do TP. */
  highFraction: 0.85,
  /** Média teórica de U(0,25; 0,85) — publicada para dimensionar o ratchet. */
  meanFraction: 0.55,
  /** Base do pico: o take-profit do dia, arredondado, em USD. */
  base: 'takeProfitUsdDoDia',
  /** Nome curto da fonte, gravado no resultado. */
  source: 'synthetic_uniform_of_tp',
  /** Regras de drawdown em que o pico sintético sobe o piso. */
  appliesTo: ['trailing_intraday', 'trailing_intraday_locked'] as const,
} as const;

/**
 * Ramo sorteado só para manter o fluxo do PRNG nos dias `trailing_eod`
 * (o valor NÃO entra no piso). Não é premissa de resultado; é resíduo de
 * sequência aleatória preservado de propósito para reprodutibilidade bit-a-bit.
 */
export const GENERIC_WIN_PEAK_FRACTION = { low: 0.05, high: 0.2 } as const;

export type IntradayPeakSource = typeof SYNTHETIC_INTRADAY_PEAK.source | 'not_applicable';

/** Regras de drawdown em que o pico intradiário move o piso. */
export function isIntradayDrawdownMethodology(methodology: DrawdownMethodology | string): boolean {
  return (SYNTHETIC_INTRADAY_PEAK.appliesTo as readonly string[]).includes(methodology);
}

/**
 * Pico intradiário sintético do Monte Carlo: `round(TP × U(0,25; 0,85))`.
 *
 * Consome **exatamente um** número do PRNG (comportamento idêntico ao anterior à
 * extração — `0.25 + rand() * 0.6` é a mesma expressão, agora nomeada).
 */
export function syntheticIntradayPeakOffsetUsd(takeProfitUsd: number, rand: () => number): number {
  const span = SYNTHETIC_INTRADAY_PEAK.highFraction - SYNTHETIC_INTRADAY_PEAK.lowFraction;
  return Math.round(takeProfitUsd * (SYNTHETIC_INTRADAY_PEAK.lowFraction + rand() * span));
}

/** Texto que vai no resultado e na tela quando o pico sintético foi usado. */
export const SYNTHETIC_INTRADAY_PEAK_DISCLOSURE =
  'Pico intradiário SINTÉTICO (não é dado observado): em cada dia de conta com drawdown ' +
  'trailing intradiário o motor sorteia um pico de U(0,25; 0,85) × TP do dia (média 0,55 × TP) e o usa ' +
  'para subir o high-water mark — logo, para subir o piso de drawdown. Não existe modelo intradiário ' +
  'seu nesta simulação: a premissa vale também em dias de perda (pico medido a partir do equity de ' +
  'abertura) e é uma limitação do resultado, não uma medição.';

/** Texto do caminho observado (simulação diária com pico informado no dataset). */
export const INTRADAY_PEAK_OBSERVED_NOTE =
  'Pico intradiário INFORMADO no dataset (observado): o motor lê ' +
  '`intradayPeakOffsetUsd` de cada dia e não sorteia nada.';

/** A premissa sintética se aplica a este resultado? */
export function describeIntradayPeakSource(source: IntradayPeakSource | undefined): string {
  return source === SYNTHETIC_INTRADAY_PEAK.source
    ? SYNTHETIC_INTRADAY_PEAK_DISCLOSURE
    : 'Pico intradiário sintético não se aplica: nenhum dia foi simulado sob drawdown trailing intradiário.';
}
