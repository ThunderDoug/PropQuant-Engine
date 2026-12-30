/**
 * Ciclos de saque (Reward cycles) do Funding Pips.
 *
 * Fonte: central de ajuda oficial, conferida em 2026-12-22 — Reward Cycles
 * (54044591989777), 2 Step Standard (34501809112081), 2 Step Pro
 * (34502027344017) e Consistency Score (54044523776785). Substitui a leitura
 * anterior, feita só dos T&C, que tratava o On Demand como "35% do lucro +
 * 0,5% por pedido", o Bi-Weekly como "a cada 2ª recompensa" e o Weekly 60% como
 * sem condições publicadas.
 *
 * Teto de saque em dólar: a mesa não publica nenhum. `maxPayoutUsd: null` é
 * ausência de informação, nunca "ilimitado". O ciclo escolhido na conta Master
 * é permanente, e o NOME do ciclo nunca concede elegibilidade.
 */
import type { PayoutCycleProfile } from '../utils/quant/payoutCycle.ts';

const VERIFIED = { splitPct: 'verified', waitingDays: 'verified', eligibility: 'verified' } as const;

/** Weekly/Bi-Weekly: só o prazo em dias corridos (5 pregões por semana). */
const timerCycle = (
  id: string,
  label: string,
  kind: 'weekly' | 'bi_weekly',
  splitPct: number,
  calendarDays: number,
  refundOnPayoutNumber: number | null
): PayoutCycleProfile => ({
  id,
  label,
  kind,
  eligibility: {
    payoutNumberModulo: null,
    consistencyLimitPct: null,
    consistencyMethodology: 'none',
    qualifyingDaysCount: null,
    qualifyingDaysMinPctOfBalance: null,
  },
  withdrawal: { splitPct, maxPayoutUsd: null, minWithdrawalPctOfBalance: 1 },
  cycle: { waitingDays: Math.ceil((calendarDays * 5) / 7) },
  refund: { refundOnPayoutNumber },
  unmodeledConditions: [],
  verification: VERIFIED,
});

/** 2 Step Standard · Weekly 60% (7 dias corridos). */
export const FP_STD_WEEKLY = timerCycle(
  'fp-std-weekly', 'Funding Pips 2 Step Standard · Weekly 60%', 'weekly', 60, 7, 4
);

/** 2 Step Standard · Bi-Weekly 80% (14 dias corridos) — ciclo dos presets Standard. */
export const FP_STD_BI_WEEKLY = timerCycle(
  'fp-std-bi-weekly', 'Funding Pips 2 Step Standard · Bi-Weekly 80%', 'bi_weekly', 80, 14, 4
);

/** 2 Step Pro · Weekly 80% (7 dias corridos) — ciclo dos presets Pro. */
export const FP_PRO_WEEKLY = timerCycle(
  'fp-pro-weekly', 'Funding Pips 2 Step Pro · Weekly 80%', 'weekly', 80, 7, null
);

/**
 * On Demand 100% (Standard e Pro): melhor dia ≤ 35% do lucro TOTAL da conta (não
 * reinicia no saque) e 7 dias com lucro ≥ 0,5% do tamanho (reiniciam no saque).
 * Striking System para ciclos escolhidos depois de 7/12/2026: o número de avisos
 * é informado, porque o motor não observa cada trade.
 */
export const FP_ON_DEMAND: PayoutCycleProfile = {
  id: 'fp-on-demand',
  label: 'Funding Pips · On Demand 100% (consistência 35%, 7 dias ≥ 0,5%)',
  kind: 'on_demand',
  eligibility: {
    payoutNumberModulo: null,
    consistencyLimitPct: 35,
    consistencyMethodology: 'best_day_over_net_profit',
    qualifyingDaysCount: 7,
    qualifyingDaysMinPctOfBalance: 0.5,
  },
  withdrawal: { splitPct: 100, maxPayoutUsd: null, minWithdrawalPctOfBalance: 1 },
  cycle: { waitingDays: null },
  refund: { refundOnPayoutNumber: null },
  striking: { triggerPctOfBalance: 1, splitFactorByWarning: [0.5, 0.2], breachAtWarning: 3 },
  unmodeledConditions: [
    'Striking System: aviso a cada trade idea com perda de 1% da conta; informe o número de avisos (o motor não observa trades)',
    'Tabela de 3 avisos só para ciclos escolhidos depois de 7/12/2026; ciclos escolhidos antes usam a tabela de 4 avisos (fp-on-demand-pre-2026-12-07)',
  ],
  verification: VERIFIED,
};

/**
 * On Demand 100% para ciclos escolhidos ANTES de 7/12/2026 (tabela histórica
 * oficial, Reward Cycles conferida em 2026-12-27): o 1º aviso só é registrado,
 * o 2º reduz o split pela metade, o 3º reduz a 20% e o 4º encerra a conta.
 * A geração é a da ESCOLHA do ciclo On Demand, não a da compra. Avisos nunca
 * reiniciam entre ciclos; o lucro da trade idea avisada é deduzido pela mesa
 * (não modelado — o motor só reduz o split e encerra na tabela).
 */
export const FP_ON_DEMAND_PRE_DEC07: PayoutCycleProfile = {
  ...FP_ON_DEMAND,
  id: 'fp-on-demand-pre-2026-12-07',
  label: 'Funding Pips · On Demand 100% (ciclos escolhidos antes de 07/12/2026; Striking de 4 avisos)',
  striking: { triggerPctOfBalance: 1, splitFactorByWarning: [1, 0.5, 0.2], breachAtWarning: 4 },
  unmodeledConditions: [
    'Striking System (tabela anterior a 07/12/2026): informe o número de avisos; ausente = saque bloqueado, nunca zero presumido',
    'O lucro de trade ideas avisadas é deduzido pela mesa — não modelado; só a redução de split e o encerramento no 4º aviso',
  ],
};

/** Todos os ciclos do Standard e do Pro (ordem estável). */
export const FUNDING_PIPS_PAYOUT_CYCLES: PayoutCycleProfile[] = [
  FP_STD_WEEKLY,
  FP_STD_BI_WEEKLY,
  FP_PRO_WEEKLY,
  FP_ON_DEMAND,
  FP_ON_DEMAND_PRE_DEC07,
];
