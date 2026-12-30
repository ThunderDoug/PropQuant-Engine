import { MonteCarloSummary } from '../../types/quant';
import { formatUsd } from '../../utils/quantEngine';
import { buildMonteCarloStatisticalReport, clopperPearsonInterval, formatProportionInterval, formatUsdJustified, precisionForHalfWidth, statisticalMethodDisclosure } from '../../utils/quant/statisticalReporting';

/**
 * B-07 · Display model puro do MonteCarloModule.
 *
 * Funções puras "saída do engine → valores exibidos": sem DOM, sem JSX, sem
 * estado — testáveis com node:test (o repo não tem infra DOM). O componente
 * delega a formatação para cá; nenhuma regra de negócio vive aqui.
 */

export interface MonteCarloKpiDisplay {
  /** Taxa de paths com o 1º receipt reservado, ex.: '53.0%'. */
  payoutSuccessPct: string;
  /** Passam da avaliação, ex.: '63.0%'. */
  evalPassPct: string;
  /** Stop-out, ex.: '47.0%'. */
  stopOutPct: string;
  /** EV médio formatado (formatUsd com sinal), ex.: '-$2.540,08'. */
  expectedNet: string;
  expectedNetIsPositive: boolean;
  /** Rótulo honesto da média (sem EV enganoso), conforme a população. */
  expectedNetLabel: string;
  payoutSuccessCi: string;
  evalPassCi: string;
  stopOutCi: string;
  intervalMethodDisclosure: string;
  /**
   * R3.9 · quanto do resultado é caixa REALIZADO até o horizonte, quantas contas
   * continuaram abertas e por que elas recebem valor terminal ZERO.
   */
  horizonValuationDisclosure: string;
  /**
   * R3.10 · premissa do pico intradiário: sintética (sorteada) ou não aplicável.
   * O texto diz explicitamente que não é dado observado.
   */
  intradayPeakDisclosure: string;
  /** Resultado gravado antes da R3.10? (o pico sintético aparece como não registrado) */
  intradayPeakNotRegistered: boolean;
  /** Divulgação do denominador/população usado pela média e percentis. */
  statDisclosure: string;
  /** Mediana P50 formatada com sinal. */
  medianNet: string;
  p10Net: string;
  p25Net: string;
  p75Net: string;
  p90Net: string;
  /**
   * R2 · incerteza da média numa linha: IC95 Student-t, ±SEM, n e seed —
   * a única linha que o usuário precisa para julgar a precisão do headline.
   */
  uncertaintyDisclosure: string;
  /** Resultados < $0, ex.: '38.0%'. */
  negativeOutcomePct: string;
  /** R2 · resultados > $0 (mesma população incondicional). */
  positiveOutcomePct: string;
  /** Limiar de destaque do bloco: <= 5% (espelha o JSX original). */
  negativeOutcomeIsLow: boolean;
  /** Desembolso P95 formatado. */
  p95Outlay: string;
  avgOutlay: string;
  /** Média de dias até finalizar, ex.: '6.6d'. */
  avgDays: string;
  /** Evidência de first payout: receipt paths / valid-path denominator. */
  payoutPopulationDisclosure: string;
  /** Paths inválidos ou ausentes, nunca silenciosamente transformados em zero. */
  invalidPathCount: number;
}

/** Mapeia o MonteCarloSummary do engine para os strings exibidos no KPI strip. */
export function buildMonteCarloKpiDisplay(summary: MonteCarloSummary): MonteCarloKpiDisplay {
  const payoutDenominator = summary.payoutSuccessDenominator ?? summary.numRuns;
  const invalidCount = summary.invalidCount ?? 0;
  const invalidDisclosure = invalidCount > 0 ? ` · ${invalidCount} inválidos/ausentes` : '';
  const firstPayoutStatDisclosure =
    summary.statPopulation === 'all_runs_fallback'
      ? `sem runs terminais válidos — média sobre ${summary.statSampleSize} paths válidos${invalidDisclosure}`
      : summary.statPopulation === 'all_runs'
        ? `${summary.statSampleSize} de ${summary.numRuns} paths válidos na média; ${summary.incompleteCount} incompletos usam o líquido interim${invalidDisclosure}`
        : `${summary.statSampleSize} de ${summary.numRuns} paths válidos terminais${invalidDisclosure}`;
  const payoutCi = clopperPearsonInterval(summary.payoutCount, payoutDenominator);
  const evalCi = clopperPearsonInterval(summary.numRuns - summary.stopInEvalCount, summary.numRuns);
  const stopCi = clopperPearsonInterval(summary.stopInEvalCount + summary.stopInFundedCount, summary.numRuns);
  const report = buildMonteCarloStatisticalReport(summary);
  const meanPrecision = precisionForHalfWidth((summary.meanCi95HighUsd - summary.meanCi95LowUsd) / 2);
  const ciLabel = (interval: ReturnType<typeof clopperPearsonInterval>) => 'IC95 ' + formatProportionInterval(interval, summary.numRuns) + ' · n=' + summary.numRuns.toLocaleString('pt-BR');
  return {
    payoutSuccessPct: `${summary.payoutSuccessRatePct.toFixed(1)}%`,
    payoutSuccessCi: ciLabel(payoutCi),
    evalPassCi: ciLabel(evalCi),
    stopOutCi: ciLabel(stopCi),
    intervalMethodDisclosure: statisticalMethodDisclosure(),
    // R3.9 · horizonte é fronteira da estimativa: nada de valor terminal
    // inventado para a conta que continua aberta. Resultados antigos (sem a
    // contagem) mostram "não registrado" em vez de um número inventado.
    horizonValuationDisclosure:
      summary.openAtHorizonCount === undefined
        ? 'Contas abertas no horizonte: não registrado (resultado anterior a R3.9). O caixa exibido é o realizado; nenhum valor terminal é atribuído.'
        : `Caixa REALIZADO até o horizonte (${summary.horizonDays}d): ` +
          `${(summary.openAtHorizonCount).toLocaleString('pt-BR')} de ${summary.numRuns.toLocaleString(
            'pt-BR'
          )} runs (${(summary.openAtHorizonRatePct ?? 0).toFixed(1)}%) terminaram com a CONTA ABERTA — ` +
          `${
            summary.openFundedAtHorizonCount !== undefined
              ? `${summary.openFundedAtHorizonCount.toLocaleString('pt-BR')} já na funded`
              : 'contagem por fase não registrada'
          }, equity de trading médio ${formatUsdJustified(
            summary.avgOpenAccountTradingEquityUsd ?? 0,
            'dezena'
          )} (informativo, NÃO é caixa). Valor terminal atribuído a cada conta aberta: ` +
          `${formatUsdJustified(summary.terminalAccountValueUsd ?? 0, 'dólar')} — nenhum modelo de ` +
          `liquidação, venda ou continuação é inventado.`, 
    // R3.10 · premissa sintética declarada AO LADO do resultado; resultado
    // anterior à R3.10 não ganha número inventado (dias = 0 não é "não houve").
    intradayPeakNotRegistered: summary.intradayPeakSource === undefined,
    intradayPeakDisclosure:
      summary.intradayPeakSource === undefined
        ? 'Pico intradiário: não registrado (resultado anterior a R3.10) — o motor atual usa pico SINTÉTICO nas contas trailing intradiário.'
        : summary.intradayPeakSource === 'synthetic_uniform_of_tp'
          ? `Pico intradiário: SINTÉTICO (não observado) · ${(summary.syntheticIntradayPeakDays ?? 0).toLocaleString(
              'pt-BR'
            )} dias-runs sorteados em U(0,25; 0,85)×TP · média ${formatUsdJustified(
              summary.avgSyntheticIntradayPeakOffsetUsd ?? 0,
              'dólar'
            )} por dia · essa premissa sobe o piso trailing e é limitação do resultado.`
          : 'Pico intradiário: não se aplica (nenhum dia sob drawdown trailing intradiário) — nenhum pico foi sorteado nem usado.',
    evalPassPct: `${summary.evalPassRatePct.toFixed(1)}%`,
    stopOutPct: `${summary.stopOutRatePct.toFixed(1)}%`,
    expectedNet: formatUsd(summary.expectedNetUsd, true),
    expectedNetIsPositive: summary.expectedNetUsd >= 0,
    // R1 · rótulo por modo de jornada — o mesmo número não significa a mesma
    // coisa nos dois modos (curto-corte no 1º receipt vs. jornada completa):
    // o rótulo impede confundir "lucro até o 1º receipt" com "rentabilidade".
    expectedNetLabel:
      summary.journeyMode === 'lifecycle'
        ? 'Resultado da Jornada (incondicional · stop ou horizonte)'
        : summary.statPopulation === 'all_runs_fallback'
          ? 'Média do Líquido (fallback: todos os paths válidos)'
          : summary.statPopulation === 'all_runs'
            ? 'Média do Líquido (1º Receipt · todos os paths válidos)'
            : 'Média do Líquido (1º Receipt · paths válidos terminais)',
    statDisclosure:
      summary.journeyMode === 'lifecycle'
        ? summary.statPopulation === 'all_runs_fallback'
          ? `sem runs terminais — média sobre ${summary.statSampleSize} runs`
          : `média incondicional sobre ${summary.statSampleSize} de ${
              summary.numRuns
            } runs · fim por stop ou Jornada Concluída (horizonte ${
              summary.horizonDays
            }d) · ${summary.payoutSuccessRatePct.toFixed(
              1
            )}% com receipt no 1º receipt`
        : firstPayoutStatDisclosure,
    payoutPopulationDisclosure: `Paths com 1º receipt: ${summary.payoutCount} de ${payoutDenominator} válidos${invalidDisclosure}`,
    invalidPathCount: invalidCount,
    medianNet: formatUsd(summary.medianNetUsd, true),
    p10Net: formatUsd(summary.p10NetUsd, true),
    p25Net: formatUsd(summary.p25NetUsd, true),
    p75Net: formatUsd(summary.p75NetUsd, true),
    p90Net: formatUsd(summary.p90NetUsd, true),
    uncertaintyDisclosure: 'IC95 ' + formatUsdJustified(summary.meanCi95LowUsd, meanPrecision) + ' a ' + formatUsdJustified(summary.meanCi95HighUsd, meanPrecision) + ' · semi-intervalo ≈ ' + formatUsdJustified((summary.meanCi95HighUsd - summary.meanCi95LowUsd) / 2, meanPrecision) + ' (n=' + summary.statSampleSize.toLocaleString('pt-BR') + ' · seed ' + summary.seedUsed + ' · Student-t · nível 95% · incerteza amostral, não predição)' + (report.rows.some(r => r.id === 'mean_net_cash' && r.unsupportedReason) ? ' · IC INDISPONÍVEL: n < 2' : ''),
    negativeOutcomePct: `${summary.negativeOutcomeRatePct.toFixed(1)}%`,
    positiveOutcomePct: `${summary.positiveOutcomeRatePct.toFixed(1)}%`,
    negativeOutcomeIsLow: summary.negativeOutcomeRatePct <= 5,
    p95Outlay: formatUsd(summary.p95MaxBrokerOutlayUsd),
    avgOutlay: formatUsd(summary.avgMaxBrokerOutlayUsd),
    avgDays: `${summary.avgDaysToFinish.toFixed(1)}d`,
  };
}

export interface ContractWarningDisplay {
  show: boolean;
  /** Warnings unidos + sufixo editorial do módulo (nada quando vazio). */
  message: string;
}

/**
 * Flags de contrato (unverifiedWarnings) → aviso exibido no topo do módulo.
 * `show` espelha a condição original `length > 0`; `message` congela o texto.
 */
export function buildContractWarningDisplay(
  unverifiedWarnings: readonly string[]
): ContractWarningDisplay {
  const show = unverifiedWarnings.length > 0;
  return {
    show,
    message: show
      ? `${unverifiedWarnings.join(' · ')}. Os resultados são estimativas — confirme as regras no site do firmante.`
      : '',
  };
}
