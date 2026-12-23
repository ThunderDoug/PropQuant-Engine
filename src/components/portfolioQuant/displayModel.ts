import type { ContractualValidationResult } from '../../types/quant';
import type { PathDependentMonteCarloResult } from '../../utils/pathDependentPortfolioMonteCarloEngine';
import { formatUsd } from '../../utils/quantEngine';

/**
 * B-07 · Display model puro do PortfolioQuantModule.
 *
 * "Saída do engine (PathDependentMonteCarloResult) → valores exibidos no KPI
 * strip da Fase 11" — puro, sem JSX, testável com node:test.
 */

/** Percentual → string ('100.0%'). Movida do módulo (usa-se via import). */
export function formatPct(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export interface Phase11KpiDisplay {
  /** Sobrevivência do portfólio, ex.: '100.0%'. */
  survivalPct: string;
  /** Média de períodos simulados, ex.: '3.0' (o rótulo fica no JSX). */
  avgPeriods: string;
  stopPct: string;
  externalP95: string;
  externalP50: string;
  externalMax: string;
  endingCashP50: string;
  endingCashP05: string;
  endingCashP95: string;
  /** Caixa final mediano cobre o caixa disponível (destaque verde). */
  endingCashIsHealthy: boolean;
  /** Pico: maior saque disponível no período (headline B-08). */
  payoutOpportunityPeak: string;
  /** Soma no período (cenário "pago todo dia") — só em detalhe, rotulada. */
  payoutOpportunityCumulative: string;
  opportunityProbability: string;
  /** Recebimento líquido do trader (caixa externo). */
  realizedPayout: string;
  /** Débito bruto nas contas das mesas por esses recebimentos. */
  grossAccountDebit: string;
  tradingPnl: string;
}

export function buildPhase11KpiDisplay(
  data: PathDependentMonteCarloResult,
  opts: { horizonPeriods: number; availableCashUsd: number }
): Phase11KpiDisplay {
  return {
    survivalPct: formatPct(data.portfolioSurvivalProbability),
    avgPeriods: data.averagePeriodsSimulated.toFixed(1),
    stopPct: formatPct(data.portfolioStopProbability),
    externalP95: formatUsd(data.externalCapitalRequiredP95Usd),
    externalP50: formatUsd(data.externalCapitalRequiredP50Usd),
    externalMax: formatUsd(data.maximumExternalCapitalRequiredUsd),
    endingCashP50: formatUsd(data.endingCashBalanceP50Usd),
    endingCashP05: formatUsd(data.endingCashBalanceP05Usd),
    endingCashP95: formatUsd(data.endingCashBalanceP95Usd),
    endingCashIsHealthy: data.endingCashBalanceP50Usd >= opts.availableCashUsd,
    payoutOpportunityPeak: formatUsd(data.expectedPeakContractualPayoutOpportunityUsd),
    payoutOpportunityCumulative: formatUsd(data.expectedCumulativeContractualPayoutOpportunityUsd),
    opportunityProbability: formatPct(data.payoutOpportunityProbability),
    realizedPayout: formatUsd(data.expectedRealizedPayoutUsd),
    grossAccountDebit: formatUsd(data.expectedGrossAccountDebitUsd),
    tradingPnl: formatUsd(data.expectedGrossTradingPnlUsd),
  };
}

export interface AccountContractBadge {
  show: boolean;
  /** Rótulo do badge; vazio quando escondido. */
  label: string;
}

/** Flag `isCompleteForSimulation` → badge "Contrato incompleto" no card da conta. */
export function buildAccountContractBadge(
  validation: ContractualValidationResult
): AccountContractBadge {
  const show = !validation.isCompleteForSimulation;
  return { show, label: show ? 'Contrato incompleto' : '' };
}

/**
 * B-24 — Extrai as premissas do modelo (`modelingNotes`) de um resultado dos
 * engines (Phase 9 unified, Phase 11 pathDependent, Phase 10 lifecycle) para
 * apresentação. Fail-safe: ausente/não-array → []; membros não-string ou
 * vazios são filtrados.
 */
export function extractModelingNotes(
  result: { modelingNotes?: unknown } | null | undefined
): string[] {
  if (!result || !Array.isArray(result.modelingNotes)) return [];
  return result.modelingNotes.filter(
    (note): note is string => typeof note === 'string' && note.trim().length > 0
  );
}
