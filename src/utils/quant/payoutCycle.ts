/**
 * Reconciliação FP × Stage H · 3B — modelo explícito e configurável de ciclo de
 * payout, separando os componentes que o motor atual colapsava num só:
 *
 *   ELEGIBILIDADE × VALOR DO SAQUE × PERCENTUAL/SPLIT × CICLO × ESPERA ×
 *   TETO × MÍNIMO × REEMBOLSO
 *
 * Princípios (decisão 3B):
 * - o NOME de um ciclo nunca concede elegibilidade ("On Demand" não implica
 *   elegibilidade para saque);
 * - entradas materiais ausentes BLOQUEIAM (fail closed) — nunca viram 0;
 * - valores modelados mas não verificados permanecem rotulados
 *   (`verificationWarnings`) e NÃO ganham verificação contratual;
 * - nenhuma condição não verificada é imposta como gate;
 * - consistência delegada a `evaluateConsistency` (mesma aritmética do motor
 *   compartilhado — arredondamento e tolerância idênticos);
 * - contagem de dias qualificados idêntica ao motor
 *   (`net >= threshold` quando threshold > 0; senão `net > 0`);
 * - NÃO altera o gate de payout do motor: para FP, `evaluatePayoutEligibility`
 *   continua fail-closed nos caps não verificados (E5). Este modelo é a camada
 *   ANALÍTICA/CONFIGURÁVEL do ciclo — a composição "pagamento requer motor
 *   elegível E ciclo elegível" é testada em fundingPipsPayoutCycle.test.ts.
 */
import type {
  ConsistencyMethodology,
  PayoutCycleHistory,
  VerificationStatus,
} from '../../types/quant.ts';
import { evaluateConsistency } from './eligibility.ts';

export type PayoutCycleKind = 'weekly' | 'bi_weekly' | 'on_demand';

export interface PayoutCycleProfile {
  /** Id estável (ex.: 'fp-std-bi-weekly'). */
  id: string;
  label: string;
  kind: PayoutCycleKind;

  /** — ELEGIBILIDADE (quem PODE pedir) — separada do valor. */
  eligibility: {
    /** Pedir a cada N-ésima recompensa consecutiva (ex.: 2 = 2ª, 4ª, 6ª…). */
    payoutNumberModulo: number | null;
    /** Consistência máxima exigida sobre o lucro líquido (ex.: 35%). */
    consistencyLimitPct: number | null;
    consistencyMethodology: ConsistencyMethodology | null;
    /** Dias qualificados: ≥ N dias com lucro ≥ pct% do tamanho da conta. */
    qualifyingDaysCount: number | null;
    qualifyingDaysMinPctOfBalance: number | null;
  };

  /** — VALOR DO SAQUE — separado da elegibilidade. */
  withdrawal: {
    /** Split que efetivamente sai como saque (ex.: 80). */
    splitPct: number;
    /**
     * Teto ($) VERIFICADO por saque. `null` = nunca inferido — ausência
     * preservada: desconhecido, não ilimitado (a elegibilidade bloqueia o saque).
     */
    maxPayoutUsd: number | null;
    /**
     * Mínimo (% do tamanho da conta) sobre o valor BRUTO, antes do split.
     * `null` = não verificado ⇒ não aplicado, com aviso.
     */
    minWithdrawalPctOfBalance: number | null;
  };

  /** — CICLO/ESPERA — separado do valor. */
  cycle: {
    /** Dias ativos da Funded exigidos antes de pedir (paridade payoutCycleDays). */
    waitingDays: number | null;
  };

  /** — REEMBOLSO — separado. */
  refund: { refundOnPayoutNumber: number | null };

  /**
   * Condições CONTRATUAIS existentes mas NÃO modeladas — registradas para
   * nunca serem esquecidas. Nunca
   * viram gate e nunca são promovidas.
   */
  unmodeledConditions: string[];

  /** Striking System: cada aviso reduz o split; no último, a conta fecha. */
  striking?: {
    triggerPctOfBalance: number;
    /** Fator do split após o 1º, 2º… aviso. */
    splitFactorByWarning: number[];
    breachAtWarning: number;
  };

  /**
   * Perfil BLOQUEADO quando o tier inteiro não tem modelo (ex.: regra
   * citada sem condições publicadas). Qualquer avaliação retorna `blocked_contractual_input`.
   */
  blockedReason?: string;

  /** Rótulos de verificação por componente (nunca promovidos por teste). */
  verification: {
    splitPct: VerificationStatus;
    waitingDays: VerificationStatus;
    eligibility: VerificationStatus;
  };
}

export interface PayoutCycleInput {
  /** Lucro líquido TOTAL da conta Funded (USD), inclusive de ciclos anteriores. */
  netProfitUsd: number;
  /** Balanço da conta (base do threshold de dias qualificados). */
  balanceUsd: number;
  /** TODOS os passos ativos da Funded (net USD) — paridade com o motor. */
  fundedStepsNetUsd: number[];
  /** Nº de payouts já recebidos (0 = primeiro pedido). */
  payoutsCount: number;
  /** Melhor dia da conta, quando ficou num ciclo anterior (a consistência não
   *  reinicia no saque). */
  bestDayBeforeCycleUsd?: number;
  /** Avisos acumulados do Striking System (não reiniciam entre ciclos). */
  strikeWarnings?: number;
}

export interface PayoutCycleEvaluation {
  status: 'eligible' | 'not_eligible' | 'blocked_contractual_input';
  reason: string;
  /** Consistência observada (melhor dia / lucro líquido) ou null. */
  consistencyRatioPct: number | null;
  consistencyLimitPct: number | null;
  /** Dias qualificados observados e o threshold em USD. */
  qualifyingDaysObserved: number;
  qualifyingThresholdUsd: number | null;
  /** Valor LÍQUIDO máximo passível de pedido neste ciclo (USD) ou null. */
  maxRequestUsd: number | null;
  /** Split após os avisos do Striking System; o débito bruto é líquido ÷ split. */
  effectiveSplitPct?: number;
  /** Rótulos de não-verificação — nunca promovem. */
  verificationWarnings: string[];
}

const EPS = 1e-9;

function blocked(reason: string, consistencyLimitPct: number | null): PayoutCycleEvaluation {
  return {
    status: 'blocked_contractual_input',
    reason,
    consistencyRatioPct: null,
    consistencyLimitPct,
    qualifyingDaysObserved: 0,
    qualifyingThresholdUsd: null,
    maxRequestUsd: null,
    verificationWarnings: [],
  };
}

/**
 * Avalia a elegibilidade e o teto de pedido de um ciclo de payout.
 * FAIL CLOSED: qualquer entrada material nula/não-finita bloqueia.
 */
export function evaluatePayoutCycle(
  profile: PayoutCycleProfile,
  input: PayoutCycleInput,
): PayoutCycleEvaluation {
  const warnings: string[] = [];
  const { eligibility: elig, withdrawal: wd, cycle } = profile;
  const limit = elig.consistencyLimitPct;

  if (profile.blockedReason) {
    return blocked(`ciclo bloqueado: ${profile.blockedReason}`, limit);
  }

  const finite = (v: number | null | undefined): boolean =>
    typeof v === 'number' && Number.isFinite(v);
  if (
    !finite(input.netProfitUsd) ||
    !finite(input.balanceUsd) ||
    input.balanceUsd <= 0 ||
    !Array.isArray(input.fundedStepsNetUsd) ||
    input.fundedStepsNetUsd.some((d) => !finite(d)) ||
    !finite(input.payoutsCount) ||
    input.payoutsCount < 0
  ) {
    return blocked('entradas materiais ausentes/não-finitas (fail closed)', limit);
  }
  if (elig.qualifyingDaysCount != null && !finite(elig.qualifyingDaysMinPctOfBalance)) {
    return blocked('dias qualificados exigidos sem threshold configurado (fail closed)', limit);
  }
  if (limit != null && elig.consistencyMethodology == null) {
    return blocked('limite de consistência sem metodologia (fail closed)', limit);
  }

  // — Striking System — avisos informados pelo chamador ---------------------
  if (profile.striking && input.strikeWarnings == null) {
    return blocked('contagem de avisos do Striking System ausente (fail closed)', limit);
  }
  // A consistência do On Demand não reinicia no saque: sem o melhor dia dos
  // ciclos anteriores, ela não pode ser certificada.
  if (limit != null && input.payoutsCount > 0 && input.bestDayBeforeCycleUsd == null) {
    return blocked('melhor dia dos ciclos anteriores ausente (fail closed)', limit);
  }
  if (input.bestDayBeforeCycleUsd != null && !(finite(input.bestDayBeforeCycleUsd) && input.bestDayBeforeCycleUsd >= 0)) {
    return blocked('melhor dia dos ciclos anteriores inválido (fail closed)', limit);
  }
  const strikes = input.strikeWarnings ?? 0;
  if (!Number.isInteger(strikes) || strikes < 0) {
    return blocked('número de avisos do Striking System inválido (fail closed)', limit);
  }
  let strikeFactor = 1;
  if (profile.striking && strikes > 0) {
    const { splitFactorByWarning, breachAtWarning } = profile.striking;
    if (strikes >= breachAtWarning) {
      return {
        status: 'not_eligible',
        reason: `conta encerrada no ${breachAtWarning}º aviso do Striking System`,
        consistencyRatioPct: null,
        consistencyLimitPct: limit,
        qualifyingDaysObserved: 0,
        qualifyingThresholdUsd: null,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
    const factor = splitFactorByWarning[strikes - 1];
    if (!finite(factor)) return blocked('split após aviso não configurado (fail closed)', limit);
    strikeFactor = factor!;
  }

  // — Espera/ciclo (paridade com o gate payoutCycleDays do motor) ----------
  if (cycle.waitingDays != null) {
    if (!finite(cycle.waitingDays) || cycle.waitingDays < 0) {
      return blocked('waitingDays inválido (fail closed)', limit);
    }
    if (input.fundedStepsNetUsd.length < cycle.waitingDays) {
      return {
        status: 'not_eligible',
        reason: `ciclo mínimo não cumprido: ${input.fundedStepsNetUsd.length}/${cycle.waitingDays} dia(s) ativo(s) na Funded`,
        consistencyRatioPct: null,
        consistencyLimitPct: limit,
        qualifyingDaysObserved: 0,
        qualifyingThresholdUsd: null,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
  }

  // — Elegibilidade por número de recompensa (Bi-Weekly: 2ª, 4ª, 6ª…) ------
  if (elig.payoutNumberModulo != null) {
    if (!Number.isInteger(elig.payoutNumberModulo) || elig.payoutNumberModulo < 1) {
      return blocked('payoutNumberModulo inválido (fail closed)', limit);
    }
    const rewardNumber = input.payoutsCount + 1;
    if (rewardNumber % elig.payoutNumberModulo !== 0) {
      return {
        status: 'not_eligible',
        reason: `pedido permitido a cada ${elig.payoutNumberModulo}ª recompensa consecutiva (esta é a ${rewardNumber}ª)`,
        consistencyRatioPct: null,
        consistencyLimitPct: limit,
        qualifyingDaysObserved: 0,
        qualifyingThresholdUsd: null,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
  }

  // — Dias qualificados — MESMA contagem do motor (>= threshold; senão > 0) --
  let qualifyingThresholdUsd: number | null = null;
  let qualifyingDaysObserved = input.fundedStepsNetUsd.filter((d) => d > 0).length;
  if (elig.qualifyingDaysCount != null) {
    const pct = elig.qualifyingDaysMinPctOfBalance ?? NaN;
    qualifyingThresholdUsd = (input.balanceUsd * pct) / 100;
    if (!finite(qualifyingThresholdUsd) || qualifyingThresholdUsd <= 0) {
      return blocked('threshold de dias qualificados inválido (fail closed)', limit);
    }
    qualifyingDaysObserved = input.fundedStepsNetUsd.filter(
      (d) => d >= qualifyingThresholdUsd! - EPS,
    ).length;
    if (qualifyingDaysObserved < elig.qualifyingDaysCount) {
      return {
        status: 'not_eligible',
        reason: `dias qualificados insuficientes: ${qualifyingDaysObserved}/${elig.qualifyingDaysCount} dias com lucro ≥ ${elig.qualifyingDaysMinPctOfBalance}% do balanço`,
        consistencyRatioPct: null,
        consistencyLimitPct: limit,
        qualifyingDaysObserved,
        qualifyingThresholdUsd,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
  }

  // — Consistência — aritmética DELEGADA ao motor (evaluateConsistency) -----
  let consistencyRatioPct: number | null = null;
  if (limit != null) {
    if (input.netProfitUsd <= 0) {
      return {
        status: 'not_eligible',
        reason: 'sem lucro líquido positivo — consistência não aplicável a pedido de saque',
        consistencyRatioPct: null,
        consistencyLimitPct: limit,
        qualifyingDaysObserved,
        qualifyingThresholdUsd,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
    const positiveDays = [...input.fundedStepsNetUsd, input.bestDayBeforeCycleUsd ?? 0].filter((d) => d > 0);
    const evalResult = evaluateConsistency(
      positiveDays,
      input.netProfitUsd,
      Math.max(input.netProfitUsd, 1),
      {
        methodology: elig.consistencyMethodology!,
        pct: {
          value: limit,
          status: 'verified',
          effectiveDate: '2026-12-21',
          evidenceRefs: [],
        },
      },
    );
    consistencyRatioPct = evalResult.ratioPct;
    if (!evalResult.passed) {
      return {
        status: 'not_eligible',
        reason: `consistência excedida: melhor dia ${consistencyRatioPct?.toFixed(1) ?? '—'}% > ${limit}% do lucro líquido`,
        consistencyRatioPct,
        consistencyLimitPct: limit,
        qualifyingDaysObserved,
        qualifyingThresholdUsd,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
  }

  // — Mínimo do pedido (bruto, antes do split) ------------------------------
  if (wd.minWithdrawalPctOfBalance != null) {
    const minUsd = (input.balanceUsd * wd.minWithdrawalPctOfBalance) / 100;
    if (input.netProfitUsd < minUsd - EPS) {
      return {
        status: 'not_eligible',
        reason: `lucro abaixo do pedido mínimo de ${wd.minWithdrawalPctOfBalance}% da conta`,
        consistencyRatioPct,
        consistencyLimitPct: limit,
        qualifyingDaysObserved,
        qualifyingThresholdUsd,
        maxRequestUsd: null,
        verificationWarnings: warnings,
      };
    }
  }

  // — Teto de pedido (valor) + split ---------------------------------------
  const effectiveSplitPct = wd.splitPct * strikeFactor;
  let maxRequestUsd: number | null = null;
  if (input.netProfitUsd > 0) {
    maxRequestUsd = (input.netProfitUsd * effectiveSplitPct) / 100;
    if (wd.maxPayoutUsd != null && finite(wd.maxPayoutUsd)) {
      maxRequestUsd = Math.min(maxRequestUsd, wd.maxPayoutUsd);
    }
  }

  // — Rótulos de não-verificação (nunca promovem) ---------------------------
  if (profile.verification.splitPct !== 'verified') {
    warnings.push(
      `split ${wd.splitPct}% com status '${profile.verification.splitPct}' — modelado, não verificado`,
    );
  }
  if (profile.verification.waitingDays !== 'verified') {
    warnings.push(
      `espera de ${cycle.waitingDays ?? '?'} dia(s) com status '${profile.verification.waitingDays}' — default rotulado`,
    );
  }
  if (profile.verification.eligibility !== 'verified') {
    warnings.push(
      `elegibilidade do ciclo com status '${profile.verification.eligibility}' — modelada, não verificada`,
    );
  }
  for (const unmodeled of profile.unmodeledConditions) {
    warnings.push(`condição não modelada: ${unmodeled}`);
  }
  if (wd.minWithdrawalPctOfBalance == null) {
    warnings.push(
      'mínimo de saque não verificado — NÃO aplicado como gate (ausência preservada)',
    );
  }
  if (wd.maxPayoutUsd == null) {
    warnings.push('teto de saque não verificado — desconhecido, não ilimitado; sem teto verificado no preset o saque fica bloqueado');
  }

  return {
    status: 'eligible',
    reason: 'todas as condições modeladas do ciclo satisfeitas',
    consistencyRatioPct,
    consistencyLimitPct: limit,
    qualifyingDaysObserved,
    qualifyingThresholdUsd,
    maxRequestUsd,
    effectiveSplitPct,
    verificationWarnings: warnings,
  };
}

/**
 * Atualiza o total de avisos. Ele não reinicia entre ciclos, então um total
 * menor que o conhecido é inválido: vira NaN, que o avaliador bloqueia.
 */
export function withStrikeWarnings(
  history: PayoutCycleHistory,
  strikeWarningsToDate: number | undefined,
): PayoutCycleHistory {
  if (strikeWarningsToDate == null) return history;
  const known = history.strikeWarnings;
  return {
    ...history,
    strikeWarnings: known != null && !(strikeWarningsToDate >= known) ? NaN : strikeWarningsToDate,
  };
}

/**
 * Fecha um ciclo de saque: os dias qualificados reiniciam, o melhor dia não.
 * Um histórico anterior desconhecido continua desconhecido.
 */
export function afterPayoutCycle(
  history: PayoutCycleHistory,
  cycleDaysNetUsd: number[],
): PayoutCycleHistory {
  const best = history.bestDayBeforeCycleUsd;
  return {
    ...history,
    bestDayBeforeCycleUsd: best == null ? undefined : Math.max(best, ...cycleDaysNetUsd),
  };
}
