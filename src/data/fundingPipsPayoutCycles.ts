/**
 * Reconciliação FP × Stage H · 3B — ciclos de payout do Funding Pips, modelados
 * explicitamente e SEM promover verificação. Fontes: T&C §§5.2/8/9 (EV-01/EV-03)
 * + Trading Objectives (O-5, EV-05) + blog oficial (O-8/O-9, EV-04). Status de
 * verificação vêm do Auditoria FP (decisão 1): estrutura de saque NÃO verificada
 * oficialmente ⇒ componentes rotulados `unverified` e nunca promovidos.
 *
 * Modelados (dentro do escopo verificado/modelado):
 * - Std Bi-Weekly (14d / pedir a cada 2ª recompensa) — PRESCRICIONAL;
 * - Pro Weekly (7d) — PRESERVADO como hoje;
 * - On Demand 100%: elegibilidade por consistência 35% (best day / lucro
 *   líquido) + 7 dias qualificados ≥ 0.5% do balanço; pedido inicial 35% do
 *   lucro líquido + 0.5% por pedido até 100% (C-11 rotulado unverified).
 *
 * NUNCA modelados (bloqueados/ausentes):
 * - tier semanal 60% (C-11): SEM modelo → perfil `blocked`;
 * - Striking 1% (C-7): condição existente NÃO modelada (unmodeledConditions);
 * - teto de saque ($) e mínimo de saque (1%): não verificados → ausência
 *   preservada (nenhum gate, nenhuma inferência);
 * - nome de ciclo nunca concede elegibilidade.
 */
import type { PayoutCycleProfile } from '../utils/quant/payoutCycle.ts';

/** 2-Step Standard · Bi-Weekly — T&C §5.2: "request once every 2nd consecutive reward". */
export const FP_STD_BI_WEEKLY: PayoutCycleProfile = {
  id: 'fp-std-bi-weekly',
  label: 'Funding Pips 2-Step Standard · Bi-Weekly (a cada 2ª recompensa)',
  kind: 'bi_weekly',
  eligibility: {
    payoutNumberModulo: 2,
    consistencyLimitPct: null,
    consistencyMethodology: 'none',
    qualifyingDaysCount: null,
    qualifyingDaysMinPctOfBalance: null,
  },
  withdrawal: {
    splitPct: 80,
    maxPayoutUsd: null,
    minWithdrawalPctOfBalance: null,
    requestPctOfNetProfit: null,
  },
  cycle: {
    // Preservado do preset atual (payoutCycleDays 5 — default rotulado FP-14);
    // o ciclo contratual Bi-Weekly ≈ 14 dias corridos não é conversível em
    // dias de trading sem premissa ⇒ rótulo, nunca verificado.
    waitingDays: 5,
  },
  refund: { refundOnPayoutNumber: 4 },
  unmodeledConditions: [],
  verification: {
    splitPct: 'unverified',
    waitingDays: 'unverified',
    eligibility: 'unverified',
  },
};

/** 2-Step Pro · Weekly — T&C §5.2: "weekly, once per reward cycle". */
export const FP_PRO_WEEKLY: PayoutCycleProfile = {
  id: 'fp-pro-weekly',
  label: 'Funding Pips 2-Step Pro · Weekly (a cada recompensa)',
  kind: 'weekly',
  eligibility: {
    payoutNumberModulo: 1,
    consistencyLimitPct: null,
    consistencyMethodology: 'none',
    qualifyingDaysCount: null,
    qualifyingDaysMinPctOfBalance: null,
  },
  withdrawal: {
    splitPct: 80,
    maxPayoutUsd: null,
    minWithdrawalPctOfBalance: null,
    requestPctOfNetProfit: null,
  },
  cycle: {
    // Preservado do preset atual (payoutCycleDays 7).
    waitingDays: 7,
  },
  refund: { refundOnPayoutNumber: null },
  unmodeledConditions: [],
  verification: {
    splitPct: 'unverified',
    waitingDays: 'unverified',
    eligibility: 'unverified',
  },
};

/**
 * On Demand · 100% — elegibilidade explícita (O-5): consistência 35% +
 * 7 dias qualificados ≥ 0.5% do balanço; pedido 35% + 0.5%/pedido até 100%.
 * Striking 1% existe no contrato mas NÃO é modelado (C-7).
 */
export const FP_ON_DEMAND: PayoutCycleProfile = {
  id: 'fp-on-demand',
  label: 'Funding Pips · On Demand (100% do split; consistência 35% + 0.5%/pedido)',
  kind: 'on_demand',
  eligibility: {
    payoutNumberModulo: null,
    consistencyLimitPct: 35,
    consistencyMethodology: 'best_day_over_net_profit',
    qualifyingDaysCount: 7,
    qualifyingDaysMinPctOfBalance: 0.5,
  },
  withdrawal: {
    splitPct: 100,
    maxPayoutUsd: null,
    minWithdrawalPctOfBalance: null,
    requestPctOfNetProfit: { basePct: 35, stepPct: 0.5, maxPct: 100 },
  },
  cycle: {
    // Janela dos 7 dias qualificados — mesma exigência de dias do gate.
    waitingDays: 7,
  },
  refund: { refundOnPayoutNumber: null },
  unmodeledConditions: [
    'Striking 1% do lucro por trade-idea no pedido On Demand (C-7) — condição existe no contrato, NÃO modelada como gate',
  ],
  verification: {
    splitPct: 'unverified',
    waitingDays: 'unverified',
    eligibility: 'unverified',
  },
};

/**
 * Tier semanal 60% (T&C §5.2 "Weekly with 60% split") — SEM MODELO: o valor
 * exato é desconhecido e inventar um teto/condição violaria a decisão 1.
 * Qualquer avaliação deste perfil BLOQUEIA (fail closed).
 */
export const FP_WEEKLY_60_BLOCKED: PayoutCycleProfile = {
  id: 'fp-weekly-60-blocked',
  label: 'Funding Pips · Weekly 60% (TIER SEM MODELO — bloqueado)',
  kind: 'weekly',
  eligibility: {
    payoutNumberModulo: null,
    consistencyLimitPct: null,
    consistencyMethodology: null,
    qualifyingDaysCount: null,
    qualifyingDaysMinPctOfBalance: null,
  },
  withdrawal: {
    splitPct: 60,
    maxPayoutUsd: null,
    minWithdrawalPctOfBalance: null,
    requestPctOfNetProfit: null,
  },
  cycle: { waitingDays: null },
  refund: { refundOnPayoutNumber: null },
  unmodeledConditions: [],
  blockedReason:
    'tier Weekly 60% (T&C §5.2) sem condições de elegibilidade/valor verificadas (C-11) — nenhum modelo autorizado',
  verification: {
    splitPct: 'unverified',
    waitingDays: 'unverified',
    eligibility: 'unverified',
  },
};

/** Todos os ciclos FP modelados + bloqueados (ordem estável). */
export const FUNDING_PIPS_PAYOUT_CYCLES: PayoutCycleProfile[] = [
  FP_STD_BI_WEEKLY,
  FP_PRO_WEEKLY,
  FP_ON_DEMAND,
  FP_WEEKLY_60_BLOCKED,
];
