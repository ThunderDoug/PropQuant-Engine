// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { validateFirmContract } from '../contractual.ts';
import { createSeededPrng } from './prng';
import { quantile as getQuantile, studentTCi95 } from './statistics';
import { formatUsd, roundCurrency, roundTo } from './format';
import { computePhaseDrawdownFloor, isClosedByPayout, peakAfterPayout } from './drawdown';
import {
  capDailyLossAtLimit,
  computeIntradayWorstEquity,
  computeWorstDailyLossUsd,
  evaluateDailyBreach,
  evaluateFloorBreach,
  resolveDailyLossLimitUsd,
} from './daily';
import { ContractIncompleteError } from './errors';
import {
  allowsUncoveredPayout,
  evaluateConsistency,
  evaluatePayoutEligibility,
  getFundedContractMinDays,
  hasReachedPayoutLimit,
} from './eligibility';
import { afterPayoutCycle } from './payoutCycle.ts';
import {
  describeIntradayPeakSource,
  isIntradayDrawdownMethodology,
  SYNTHETIC_INTRADAY_PEAK,
  syntheticIntradayPeakOffsetUsd,
  type IntradayPeakSource,
} from './intradayPeak.ts';
import { assertNoInputIssues, resolveMonteCarloInputs } from './inputValidation.ts';
import {
  PAYOUT_INDUCED_CLOSURE_REASON,
  chargedTradingLossUsd,
  consolidatedNetCashUsd,
} from './cashIdentity';
import type {
  ArbitrageInputs,
  JourneyPhase,
  JourneyStatus,
  MonteCarloHistogramBin,
  MonteCarloPercentilePoint,
  MonteCarloRunLedger,
  MonteCarloSamplePath,
  MonteCarloSummary,
  MonteCarloTerminalReason,
  PayoutCycleHistory,
  PropFirmPreset,
  SoftBreachEvent,
} from '../../types/quant.ts';
import type { RandomSimulationOptions } from './trajectories';

export interface MonteCarloOptions extends RandomSimulationOptions {
  numRuns?: number;
  maxDays?: number;
  /**
   * Excursão adversa intradiária em USD (B-02/Q-02), espelhando o campo
   * `DailyTradeEntry.intradayAdverseOffsetUsd` do runDailySimulation.
   * Default 0 = sem excursão (comportamento histórico do MC, bit-idêntico).
   */
  intradayAdverseOffsetUsd?: number;
  /**
   * R1 · semântica da jornada econômica:
   * - 'lifecycle' (DEFAULT): a jornada segue após cada payout (reinício do
   *   ciclo contratual) até STOP ou horizonte fixo `maxDays`; o headline
   *   `expectedNetUsd` passa a ser o líquido acumulado INCONDICIONAL da
   *   jornada de vida sobre todos os runs.
   * - 'first_payout' (legado): termina no 1º payout aprovado (semântica
   *   congelada nos goldens B-01/B-02/F/G).
   */
  journeyMode?: 'first_payout' | 'lifecycle';
  /**
   * R2 · estratégia de RNG dos runs:
   * - 'shared_stream' (default, legado): um stream único sequencial — os
   *   draws de todos os runs vêm do mesmo PRNG (goldens congelados);
   * - 'per_run': cada run tem sub-stream derivado de (seed, índice) — runs
   *   independentes entre cenários com o MESMO seed iniciam com os mesmos
   *   uniforms (CRN p/ comparações pareadas). Muda os caminhos — NÃO usar
   *   em testes de golden legado.
   */
  runSeedStrategy?: 'shared_stream' | 'per_run';
  /**
   * R2 · expor os líquidos por run (ordem do índice) no summary — necessário
   * para comparações pareadas/Welch. Default false: goldens e superfícies
   * não enxergam o campo (JSON byte-idêntico ao legado).
   */
  collectRunNets?: boolean;
  /** Expõe o caminho e os saques de cada run (conferência entre motores). */
  collectRunLedgers?: boolean;
  /**
   * R4 · custo de execução do hedge em USD por dia em que o espelho está
   * ativo (fase avaliativa sempre; funded quando `hedgeDuringFunded`).
   * Default 0 = cenário idealizado (bit-idêntico ao legado — goldens R1/R2
   * preservados). Cenários explícitos (docs/audit/r4-*.md §custos):
   * 2 ≈ MNQ (1 round-turn de taxas + 1 tick/lado de slippage),
   * 15 ≈ NQ (1 round-turn + 1 tick/lado), 30 ≈ NQ intradiário (2 RT + slip).
   * NUNCA é observação de mercado do hedge — é banda derivada de faixas
   * publicadas de custos de futuros (CME/brokers, 2026), rotulada.
   */
  executionCostPerDayUsd?: number;
}




/** Um resultado bruto de run do MC — insumo da agregação (B-14). */
export interface MonteCarloRunOutcome {
  id: number;
  status: JourneyStatus;
  stoppedInEval: boolean;
  stoppedInFunded: boolean;
  passedEval: boolean;
  finalNetUsd: number;
  daysTaken: number;
  maxBrokerOutlayUsd: number;
  series: number[];
  /** R1 · nº de payouts realizados na jornada (evento — pode ser ≥1). Opcional p/ fixtures. */
  payoutsCount?: number;
  /** R1 · soma dos recebimentos líquidos do trader na jornada. */
  payoutsReceivedUsd?: number;
  /** Débitos brutos na conta da mesa por esses saques. */
  payoutsGrossDebitedUsd?: number;
  endingTradingEquityUsd?: number;
  /** R1 · líquido consolidado no momento do 1º payout (null se nenhum). */
  netAtFirstPayoutUsd?: number | null;
  terminalReason?: MonteCarloTerminalReason | null;
  /** R3.10 · dias do run em que o pico intradiário SINTÉTICO foi usado. */
  syntheticIntradayPeakDays?: number;
  /** R3.10 · soma desses picos em USD (informativo; nunca entra no caixa). */
  syntheticIntradayPeakSumUsd?: number;
}

/**
 * B-14 (Q-08) — Agrega os resultados do MC:
 * - contagens/rates (stop, payout, censurados, evalPass, negativos) sobre
 *   TODOS os runs;
 * - distribuições (média, mediana, p10/p90, min/max, avgDays, outlay,
 *   histograma, curva diária, IC) sobre a população estatística do modo:
 *   · 'lifecycle': runs TERMINAIS (todo run termina por construção);
 *   · 'first_payout': TODOS os runs (incondicional) — R3.5. Censurar por
 *     horizonte excluía do numerador da média justamente os runs que não
 *     receberam payout, enquanto a taxa de sucesso já usava todos os runs:
 *     duas populações para o mesmo fenômeno.
 * - samplePaths mantém todos (ilustração com rótulo de status).
 *
 * R3.5 · CONTRATO DE SUCESSO DO 1º PAYOUT (fonte única de verdade):
 *   sucesso ≡ o run registrou ≥1 RECEIPT no ledger de payouts
 *   (`payoutsCount > 0`, i.e. `payouts.length > 0`).
 *   - Elegibilidade contratual NÃO é sucesso (nem recebimento): só conta
 *     quando o payout é efetivamente booked e debitado da conta;
 *   - o ledger é a evidência: `payoutCount` = nº de ledgers com ≥1 payout;
 *   - em 'first_payout' o run é terminal no 1º receipt, então todo sucesso
 *     tem exatamente 1 payout; runs censurados/stop nunca contam como
 *     sucesso, mas permanecem na população estatística.
 */
export function aggregateMonteCarloRuns(
  results: readonly MonteCarloRunOutcome[],
  opts: { numRuns: number; longestDay: number; journeyMode?: 'first_payout' | 'lifecycle' }
) {
  const { longestDay } = opts;
  // R1 · default legado preserva bit-a-bit a política B-14 (goldens congelados).
  const journeyMode = opts.journeyMode ?? 'first_payout';
  const isLifecycle = journeyMode === 'lifecycle';
  let stopInEvalCount = 0;
  let stopInFundedCount = 0;
  let closedByPayoutCount = 0;
  let payoutCount = 0;
  let incompleteCount = 0;
  let completedAtHorizonCount = 0;
  let evalPassedCount = 0;
  let negativeOutcomeCount = 0;
  let sumPayoutNet = 0;
  let sumStopNet = 0;
  let sumNetAtFirstPayout = 0;
  let sumPayoutsPerRun = 0;
  let sumNetReceipts = 0;
  let sumGrossDebits = 0;
  let sumEndingEquity = 0;
  // R3.9 · contas AINDA ABERTAS no horizonte: o caixa realizado não inclui
  // valor terminal; o equity delas é registrado à parte (informativo) e NUNCA
  // somado ao caixa.
  let openAtHorizonCount = 0;
  let openFundedAtHorizonCount = 0;
  let sumOpenEquity = 0;
  // R3.10 · pico intradiário sintético: dias e soma, para publicar a premissa.
  let syntheticIntradayPeakDays = 0;
  let syntheticIntradayPeakSumUsd = 0;

  let positiveOutcomeCount = 0;
  let zeroOutcomeCount = 0;

  for (const res of results) {
    if (res.finalNetUsd < 0) negativeOutcomeCount++;
    else if (res.finalNetUsd > 0) positiveOutcomeCount++;
    else zeroOutcomeCount++;
    if (res.passedEval) evalPassedCount++;
    sumPayoutsPerRun += res.payoutsCount ?? 0;
    sumNetReceipts += res.payoutsReceivedUsd ?? 0;
    sumGrossDebits += res.payoutsGrossDebitedUsd ?? 0;
    sumEndingEquity += res.endingTradingEquityUsd ?? 0;
    if (res.terminalReason === 'post_payout_drawdown_breached') closedByPayoutCount++;
    syntheticIntradayPeakDays += res.syntheticIntradayPeakDays ?? 0;
    syntheticIntradayPeakSumUsd += res.syntheticIntradayPeakSumUsd ?? 0;

    // R3.9 · aberta no horizonte = chegou ao fim da jornada sem stop
    // ('Jornada Concluída' em lifecycle, 'Em Andamento' em first_payout).
    const openAtHorizon = res.status === 'Jornada Concluída' || res.status === 'Em Andamento';
    if (openAtHorizon) {
      openAtHorizonCount++;
      if (res.passedEval) openFundedAtHorizonCount++;
      sumOpenEquity += res.endingTradingEquityUsd ?? 0;
    }

    if (isLifecycle) {
      // Evento de payout (pode coexistir com stop no mesmo run).
      if ((res.payoutsCount ?? 0) > 0) {
        payoutCount++;
        sumNetAtFirstPayout += res.netAtFirstPayoutUsd ?? res.finalNetUsd;
      }
      if (res.status === 'Reprovado (Stop)') {
        sumStopNet += res.finalNetUsd;
        if (res.stoppedInFunded) stopInFundedCount++;
        else stopInEvalCount++;
      } else if (res.status === 'Jornada Concluída') {
        completedAtHorizonCount++;
      } else {
        // Em Andamento não deveria ocorrer em lifecycle (fecha no pós-loop).
        incompleteCount++;
      }
    } else {
      // R3.5 · first_payout: sucesso = EVENTO de receipt (ledger), não a
      // classificação terminal. Elegibilidade sem recebimento nunca conta.
      if ((res.payoutsCount ?? 0) > 0) {
        payoutCount++;
        sumPayoutNet += res.finalNetUsd;
      }
      if (res.status === 'Reprovado (Stop)') {
        sumStopNet += res.finalNetUsd;
        if (res.stoppedInFunded) stopInFundedCount++;
        else stopInEvalCount++;
      } else if (res.status !== 'Aprovado para Saque') {
        incompleteCount++;
      }
    }
  }

  // População estatística por modo (R3.5).
  // - lifecycle: terminais = stop + jornada concluída no horizonte (100% dos
  //   runs por construção); fallback para todos se nada terminar.
  // - first_payout: TODOS os runs. A média/percentis/IC passam a descrever a
  //   MESMA população do denominador da taxa de sucesso (numRuns); runs
  //   censurados entram pelo líquido interim do horizonte — nunca são
  //   excluídos em silêncio.
  const terminalRuns = results.filter(
    (r) =>
      r.status === 'Aprovado para Saque' ||
      r.status === 'Reprovado (Stop)' ||
      (isLifecycle && r.status === 'Jornada Concluída')
  );
  const statRuns = isLifecycle
    ? terminalRuns.length > 0
      ? terminalRuns
      : [...results]
    : [...results];
  const statNets = statRuns.map((r) => r.finalNetUsd);
  const statOutlays = statRuns.map((r) => r.maxBrokerOutlayUsd);

  const sortedNets = [...statNets].sort((a, b) => a - b);
  const sortedOutlays = [...statOutlays].sort((a, b) => a - b);

  const expectedNetUsd = roundCurrency(
    statNets.reduce((acc, net) => acc + net, 0) / Math.max(1, statNets.length)
  );
  const medianNetUsd = roundCurrency(getQuantile(sortedNets, 0.5));
  const p10NetUsd = roundCurrency(getQuantile(sortedNets, 0.1));
  const p25NetUsd = roundCurrency(getQuantile(sortedNets, 0.25));
  const p75NetUsd = roundCurrency(getQuantile(sortedNets, 0.75));
  const p90NetUsd = roundCurrency(getQuantile(sortedNets, 0.9));
  const minNetUsd = roundCurrency(sortedNets[0] ?? 0);
  const maxNetUsd = roundCurrency(sortedNets[sortedNets.length - 1] ?? 0);

  // R2 · incerteza da média (IC95 Student-t) sobre a MESMA população da
  // média (statNets = jornadas completas em lifecycle) — nunca só payouts.
  const meanCi = studentTCi95(statNets);
  const sampleStdDevUsd = roundCurrency(meanCi?.sd ?? 0);
  const standardErrorUsd = roundCurrency(meanCi?.sem ?? 0);
  const meanCi95LowUsd = roundCurrency(meanCi?.low ?? expectedNetUsd);
  const meanCi95HighUsd = roundCurrency(meanCi?.high ?? expectedNetUsd);
  const p95MaxBrokerOutlayUsd = roundCurrency(getQuantile(sortedOutlays, 0.95));

  const stopCount = stopInEvalCount + stopInFundedCount;
  const avgOpenAccountTradingEquityUsd =
    openAtHorizonCount > 0 ? roundCurrency(sumOpenEquity / openAtHorizonCount) : 0;
  const avgSyntheticIntradayPeakOffsetUsd =
    syntheticIntradayPeakDays > 0 ? roundCurrency(syntheticIntradayPeakSumUsd / syntheticIntradayPeakDays) : 0;
  const intradayPeakSource: IntradayPeakSource =
    syntheticIntradayPeakDays > 0 ? SYNTHETIC_INTRADAY_PEAK.source : 'not_applicable';
  const avgPayoutNetUsd = payoutCount > 0
    ? roundCurrency((isLifecycle ? sumNetAtFirstPayout : sumPayoutNet) / payoutCount)
    : 0;
  const avgStopNetUsd = stopCount > 0 ? roundCurrency(sumStopNet / stopCount) : 0;
  const avgDaysToFinish = roundTo(
    statRuns.reduce((acc, r) => acc + r.daysTaken, 0) / Math.max(1, statRuns.length),
    2
  );
  const avgMaxBrokerOutlayUsd = roundCurrency(
    statOutlays.reduce((acc, v) => acc + v, 0) / Math.max(1, statOutlays.length)
  );

  const percentilesByDay: MonteCarloPercentilePoint[] = [];
  const dayValues = new Array<number>(statRuns.length);
  for (let d = 0; d < longestDay; d++) {
    for (let r = 0; r < statRuns.length; r++) {
      const run = statRuns[r]!;
      const series = run.series;
      dayValues[r] = d < series.length ? series[d]! : series[series.length - 1] ?? run.finalNetUsd;
    }
    const sortedDay = [...dayValues].sort((a, b) => a - b);
    percentilesByDay.push({
      day: d + 1,
      p10: roundCurrency(getQuantile(sortedDay, 0.1)),
      p50: roundCurrency(getQuantile(sortedDay, 0.5)),
      p90: roundCurrency(getQuantile(sortedDay, 0.9)),
    });
  }

  const sortedResults = [...results].sort((a, b) => a.finalNetUsd - b.finalNetUsd);
  const sampleCount = Math.min(24, Math.max(1, sortedResults.length));
  const samplePaths: MonteCarloSamplePath[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx =
      sampleCount === 1
        ? 0
        : Math.round((i / (sampleCount - 1)) * (sortedResults.length - 1));
    const picked = sortedResults[idx]!;
    samplePaths.push({
      id: picked.id,
      outcome: picked.status,
      finalNetUsd: picked.finalNetUsd,
      points: picked.series,
    });
  }

  const binCount = 9;
  const span = maxNetUsd - minNetUsd;
  const histogram: MonteCarloHistogramBin[] = [];
  if (span < 1) {
    histogram.push({
      label: formatUsd(minNetUsd, true),
      minUsd: minNetUsd,
      maxUsd: maxNetUsd,
      count: statRuns.length,
      pct: statRuns.length > 0 ? 100 : 0,
    });
  } else {
    const step = span / binCount;
    const counts = new Array<number>(binCount).fill(0);
    for (const val of statNets) {
      const rawBin = Math.floor((val - minNetUsd) / step);
      const binIdx = Math.max(0, Math.min(binCount - 1, rawBin));
      counts[binIdx]! += 1;
    }
    for (let b = 0; b < binCount; b++) {
      const binMin = roundCurrency(minNetUsd + b * step);
      const binMax = roundCurrency(minNetUsd + (b + 1) * step);
      const mid = (binMin + binMax) / 2;
      histogram.push({
        label: `${mid >= 0 ? '+' : '-'}$${Math.round(Math.abs(mid))}`,
        minUsd: binMin,
        maxUsd: binMax,
        count: counts[b]!,
        pct: roundTo((counts[b]! / Math.max(1, statRuns.length)) * 100, 2),
      });
    }
  }

  return {
    stopInEvalCount,
    stopInFundedCount,
    closedByPayoutCount,
    stopCount,
    payoutCount,
    incompleteCount,
    completedAtHorizonCount,
    openAtHorizonCount,
    openFundedAtHorizonCount,
    avgOpenAccountTradingEquityUsd,
    syntheticIntradayPeakDays,
    avgSyntheticIntradayPeakOffsetUsd,
    intradayPeakSource,
    intradayPeakModelDisclosure: describeIntradayPeakSource(intradayPeakSource),
    avgNetAtFirstPayoutUsd: payoutCount > 0
      ? roundCurrency((isLifecycle ? sumNetAtFirstPayout : sumPayoutNet) / payoutCount)
      : null,
    avgPayoutsPerRun: roundTo(sumPayoutsPerRun / Math.max(1, results.length), 4),
    avgAssumedPaidNetPayoutUsd: roundCurrency(sumNetReceipts / Math.max(1, results.length)),
    avgGrossPayoutsReceivedUsd: roundCurrency(sumNetReceipts / Math.max(1, results.length)),
    avgGrossAccountDebitUsd: roundCurrency(sumGrossDebits / Math.max(1, results.length)),
    avgEndingTradingEquityUsd: roundCurrency(sumEndingEquity / Math.max(1, results.length)),
    statSampleSize: statRuns.length,
    statPopulation: isLifecycle
      ? terminalRuns.length > 0
        ? ('terminal_only' as const)
        : ('all_runs_fallback' as const)
      : ('all_runs' as const),
    evalPassedCount,
    negativeOutcomeCount,
    expectedNetUsd,
    medianNetUsd,
    p10NetUsd,
    p25NetUsd,
    p75NetUsd,
    p90NetUsd,
    minNetUsd,
    maxNetUsd,
    positiveOutcomeCount,
    zeroOutcomeCount,
    sampleStdDevUsd,
    standardErrorUsd,
    meanCi95LowUsd,
    meanCi95HighUsd,
    avgDaysToFinish,
    avgMaxBrokerOutlayUsd,
    p95MaxBrokerOutlayUsd,
    avgPayoutNetUsd,
    avgStopNetUsd,
    samplePaths,
    percentilesByDay,
    histogram,
  };
}

export function runMonteCarloSimulation(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions = {}
): MonteCarloSummary {
  const contractValidation = validateFirmContract(firm);
  if (!contractValidation.isCompleteForSimulation) {
    throw new ContractIncompleteError(contractValidation.missingCriticalFields);
  }
  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;
  const hasExplicitFundedActiveDays =
    (options.funded101Enabled ?? true) &&
    options.fundedActiveDaysTarget !== undefined &&
    options.fundedActiveDaysTarget !== null;
  // R3.7 · Toda a resolução de entrada (e a rejeição de inválidos) vive em
  // `inputValidation.ts`: nenhum valor é trazido para dentro da faixa em
  // silêncio e nenhum inválido chega aos agregados. Padrões documentados e
  // pisos contratuais voltam em `inputNotices` (divulgados, não escondidos).
  const { inputs: resolved, issues: inputIssues } = resolveMonteCarloInputs(
    firm,
    arbitrageInputs,
    hedgeFactor,
    options,
    { fundedContractMinDays: getFundedContractMinDays(firm) }
  );
  assertNoInputIssues(inputIssues);
  const journeyMode = resolved.journeyMode;
  const { next: sharedRand, seed: seedUsed } = createSeededPrng(resolved.seed);
  const runSeedStrategy = resolved.runSeedStrategy;
  const numRuns = resolved.numRuns;
  const requireHedgeCoverageForPayout = resolved.requireHedgeCoverageForPayout;
  const funded101Enabled = resolved.funded101Enabled;
  const fundedActiveDaysTarget = resolved.fundedActiveDaysTarget;
  const maxDays = resolved.maxDays;
  const sizingMode = resolved.sizingMode;
  const evalWinRate = resolved.winRatePct / 100;
  const rr = resolved.rewardToRisk;
  const daysDivisor = resolved.minDaysDivisor;
  const evalDdLimit = arbitrageInputs.drawdownUsd;
  const fundedDdContract = firm.fundedRules.maxDrawdown.amountUsd.value;
  const fundedDdLimit =
    typeof fundedDdContract === 'number' && Number.isFinite(fundedDdContract) && fundedDdContract > 0
      ? fundedDdContract
      : evalDdLimit;
  const baseRisk = resolved.baseRiskUsd;
  const hedgeDuringFunded = resolved.hedgeDuringFunded;
  const protectDoubleLoss = resolved.protectDoubleLoss;
  // R4 · custo de execução (default 0 = idealizado); validado em ≥ 0 (R3.7).
  const executionCostPerDayUsd = resolved.executionCostPerDayUsd;
  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  // Ausente-OPCIONAL herda o contrato (documentado + divulgado em notice);
  // inválido já foi rejeitado acima — não existe mais substituição silenciosa.
  const evalFee = arbitrageInputs.evaluationFeeUsd ?? firm.evaluationFeeUsd;
  const activationFee = arbitrageInputs.activationFeeUsd ?? 0;
  const addProfit = arbitrageInputs.additionalProfitUsd ?? 0;
  const refundAtPayoutNumber =
    firm.fundedRules.refundOnPayoutNumber?.value ?? (arbitrageInputs.refundOnFirstPayout ? 1 : null);
  const feeRefundAmount = evalFee;
  const mcBillingCycles = Math.floor(arbitrageInputs.evaluationCycles ?? 1);
  const subscriptionFeeUsd = roundCurrency((arbitrageInputs.monthlySubscriptionUsd ?? 0) * (mcBillingCycles - 1));

  const fundedShortTarget = resolved.fundedShortTargetUsd;
  const fundedStopMax = resolved.fundedStopMaxUsd;
  const fundedWinRate = resolved.fundedWinRatePct / 100;
  // B-02: excursão adversa intradiária (default 0 = histórico bit-idêntico).
  const intradayAdverseOffsetUsd = resolved.intradayAdverseOffsetUsd;

  const phase1Target =
    (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd) > 0
      ? (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd)
      : arbitrageInputs.totalTargetUsd;
  const phase2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;
  // Alvo de saque do sizing: meta contratual (funded101 desligado) ou 0 (o
  // Funded 10:1 dimensiona por dia). O piso operacional de $100, quando se
  // aplica, vem divulgado do resolvedor (R3.7).
  const fundedTarget = resolved.fundedPayoutTargetUsd;

  const isInstant = firm.evaluationType === 'Instant' || (phase1Target <= 0 && phase2Target <= 0);

  const results: MonteCarloRunOutcome[] = new Array(numRuns);
  const runLedgers: MonteCarloRunLedger[] = [];
  let longestDay = 1;

  for (let r = 0; r < numRuns; r++) {
    // R2 · CRN: sub-stream por run (mesmo seed ⇒ mesmo início de stream em
    // qualquer cenário); default mantém o stream único legado bit-exato.
    const rand =
      runSeedStrategy === 'per_run'
        ? createSeededPrng(((seedUsed + Math.imul(r + 1, 0x9e3779b9)) >>> 0) || 1).next
        : sharedRand;
    let currentPhase: JourneyPhase = isInstant ? 'Funded' : 'Fase 1';
    let status: JourneyStatus = 'Em Andamento';
    let terminalReason: MonteCarloTerminalReason | null = null;
    let phaseEquity = firm.accountSize;
    let phaseHighWaterMark = firm.accountSize;
    let phaseHighestCloseUsd = firm.accountSize;
    let daysInPhase = 0;
    let phasePositiveDays: number[] = [];
    let fundedSteps: Array<{ netMesaPnlUsd: number }> = [];
    let brokerCumulativePnl = 0;
    let feesPaidCumulativeUsd =
      evalFee +
      subscriptionFeeUsd +
      (isInstant ? activationFee : 0);
    let payoutsCount = 0;
    let payoutsReceivedTotalUsd = 0;
    let payoutsGrossDebitedTotalUsd = 0;
    // Conta nova em cada run: não há ciclo anterior a declarar.
    let cycleHistory: PayoutCycleHistory = {
      ...options.payoutCycleHistory,
      bestDayBeforeCycleUsd: options.payoutCycleHistory?.bestDayBeforeCycleUsd ?? 0,
    };
    const dailyPnlUsd: number[] = [];
    const payouts: MonteCarloRunLedger['payouts'] = [];
    let feeRefundReceivedUsd = 0;
    let netAtFirstPayoutUsd: number | null = null;
    let passedEval = isInstant;
    let stoppedInEval = false;
    let stoppedInFunded = false;
    let maxBrokerOutlayUsd = feesPaidCumulativeUsd;
    let finalNetUsd = -feesPaidCumulativeUsd;
    // R3.10 · dias em que o pico intradiário SINTÉTICO foi usado e sua soma.
    let syntheticIntradayPeakDays = 0;
    let syntheticIntradayPeakSumUsd = 0;
    let daysTaken = 0;
    const series: number[] = [];
    // B-01: o MC agora obedece breachMode soft com a MESMA semântica do daily
    // (helper compartilhado evaluateDailyBreach) — eventos rastreados por fase.
    const softBreachEvents: SoftBreachEvent[] = [];

    for (let day = 1; day <= maxDays; day++) {
      if (status !== 'Em Andamento') break;
      let payoutOccurredToday = false;

      const activePhase = currentPhase;
      const isFunded = activePhase === 'Funded';
      const activeDdLimit = isFunded ? fundedDdLimit : evalDdLimit;
      const activeDdRule = isFunded
        ? firm.fundedRules.maxDrawdown
        : firm.evaluationRules.maxDrawdown;
      const activeDailyLossRule = isFunded
        ? firm.fundedRules.dailyLossLimit
        : firm.evaluationRules.dailyLossLimit;
      const activeDailyLoss = resolveDailyLossLimitUsd(
        activeDailyLossRule,
        activeDailyLossRule.amountUsd.value ?? 0,
        phaseHighWaterMark - firm.accountSize
      );
      const isHedgeActiveToday = !isFunded || hedgeDuringFunded;

      const hasPaidOut = isFunded && payoutsCount > 0;
      const floorBefore = computePhaseDrawdownFloor(
        firm.accountSize,
        activeDdLimit,
        activeDdRule,
        phaseHighWaterMark,
        hasPaidOut,
        phaseHighestCloseUsd
      );
      const remainingToFloorBefore = Math.max(10, phaseEquity - floorBefore);
      const effectiveLiquidationLoss =
        activeDailyLoss > 0
          ? Math.min(remainingToFloorBefore, activeDailyLoss)
          : remainingToFloorBefore;

      const isFunded101Day = isFunded && funded101Enabled;
      const slRiskDenominator = isFunded101Day
        ? Math.min(effectiveLiquidationLoss, fundedStopMax)
        : effectiveLiquidationLoss;

      let appliedHedgeFactor = 0;
      if (isHedgeActiveToday) {
        if (protectDoubleLoss) {
          const projectedLossOnStop = isFeeOnly ? 0 : activeDdLimit;
          // R1 · correção econômica: o F dinâmico protege CUSTOS PENDENTES
          // (DD + taxas − refunds − payouts). Perdas já realizadas do hedge
          // (brokerCum < 0) são capital perdido — re-alavancá-las diariamente
          // cria feedback geométrico (artefato até −$477k em streaks) e é
          // incompatível com o break-even do módulo arbitrage (custo único
          // recuperado pelos payouts; subsequentes puros). Ganhos já realizados
          // (brokerCum > 0) REDUZem a exposição pendente.
          const realizedBrokerPnl = Math.max(brokerCumulativePnl, 0);
          const neededBrokerGain =
            projectedLossOnStop +
            feesPaidCumulativeUsd +
            addProfit -
            realizedBrokerPnl -
            payoutsReceivedTotalUsd -
            feeRefundReceivedUsd;
          // Base = limite real do movimento (slRiskDenominator): garante a
          // cobertura total das PENDÊNCIAS no dia de stop (teste de regressão
          // do espelho) — sem re-alavancar perdas já realizadas (fix2 acima).
          appliedHedgeFactor = Math.max(0, neededBrokerGain / slRiskDenominator);
        } else {
          appliedHedgeFactor = hedgeFactor;
        }
      }

      const phaseTarget =
        activePhase === 'Fase 1'
          ? phase1Target
          : activePhase === 'Fase 2'
          ? phase2Target
          : fundedTarget;

      let tpUsd = Math.round(phaseTarget / daysDivisor);
      let slUsd = Math.round(activeDdLimit);

      if (isFunded101Day) {
        tpUsd = Math.round(fundedShortTarget);
        slUsd = Math.round(Math.min(fundedStopMax, remainingToFloorBefore));
      } else if (sizingMode === 'dd_max_meta_dias') {
        tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
        slUsd = Math.round(activeDdLimit);
      } else if (sizingMode === 'dd_max_rr') {
        slUsd = Math.round(activeDdLimit);
        tpUsd = Math.max(10, Math.round(slUsd * rr));
      } else if (sizingMode === 'meta_dias_rr') {
        tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
        slUsd = Math.max(10, Math.round(tpUsd / rr));
      } else {
        const variance = 0.65 + rand() * 0.75;
        slUsd = Math.round((baseRisk * variance) / 10) * 10;
        tpUsd = Math.round((baseRisk * rr * variance) / 10) * 10;
      }

      const isWin = rand() < (isFunded101Day ? fundedWinRate : evalWinRate);
      let mesaPnlUsd = isWin ? tpUsd : -Math.min(slUsd, remainingToFloorBefore);
      // R3.10 · a lista de metodologias vive em `intradayPeak.ts` (fonte única).
      const isIntraday = isIntradayDrawdownMethodology(activeDdRule.methodology);
      const isTrailing =
        isIntraday ||
        activeDdRule.methodology === 'trailing_eod' ||
        activeDdRule.methodology === 'trailing_eod_locked';

      // R3.10 · PICO SINTÉTICO (premissa, não observação): U(0,25; 0,85) × TP do
      // dia, extraído para `intradayPeak.ts`. O ramo `trailing_eod` abaixo NÃO
      // entra no piso — o sorteio é mantido só para não deslocar o PRNG
      // (reprodutibilidade bit-a-bit).
      const intradayPeakOffsetUsd = isIntraday
        ? syntheticIntradayPeakOffsetUsd(tpUsd, rand)
        : isWin
        ? Math.round(tpUsd * (0.05 + rand() * 0.15))
        : 0;
      const generatedWorstDailyLoss = computeWorstDailyLossUsd({
        methodology: activeDailyLossRule.methodology,
        netMesaPnlUsd: mesaPnlUsd,
        intradayAdverseOffsetUsd,
        openingFloatingPnlUsd: 0,
      });
      mesaPnlUsd = capDailyLossAtLimit({
        netPnlUsd: mesaPnlUsd,
        dailyLossLimitUsd: activeDailyLoss,
        remainingDrawdownUsd: remainingToFloorBefore,
        worstDailyLossUsd: generatedWorstDailyLoss,
      });

      // Same hedge mirror as runDailySimulation: on losing days the broker TP
      // executes at most at the day's stop/liquidation limit (slRiskDenominator),
      // so a loss that gaps through the daily-loss limit cannot double-count
      // hedge gains in the consolidated outcome.
      const mirroredMesaPnlForBroker =
        mesaPnlUsd < 0 ? -Math.min(-mesaPnlUsd, slRiskDenominator) : mesaPnlUsd;
      const brokerDailyPnl = isHedgeActiveToday
        ? roundCurrency(-mirroredMesaPnlForBroker * appliedHedgeFactor)
        : 0;
      // R4 · custo de execução do espelho: só há custo quando o hedge existe
      // (dia ativo e modo ≠ fee_only). Sai do líquido do hedge — reduz
      // brokerCum, aumenta outlay máximo e a pendência coberta pelo F.
      const hedgeExecutionCostUsd =
        executionCostPerDayUsd > 0 && isHedgeActiveToday && !isFeeOnly
          ? executionCostPerDayUsd
          : 0;
      brokerCumulativePnl += roundCurrency(brokerDailyPnl - hedgeExecutionCostUsd);
      maxBrokerOutlayUsd = Math.max(
        maxBrokerOutlayUsd,
        feesPaidCumulativeUsd - brokerCumulativePnl
      );

      daysInPhase += 1;
      daysTaken = day;
      dailyPnlUsd.push(mesaPnlUsd);

      let effectiveHwm = phaseHighWaterMark;
      if (isIntraday && intradayPeakOffsetUsd > 0) {
        effectiveHwm = Math.max(effectiveHwm, phaseEquity + intradayPeakOffsetUsd);
        // R3.10 · só aqui o pico SINTÉTICO é de fato usado: o ramo `trailing_eod`
        // sorteia um valor que nunca entra no piso (resíduo de PRNG) e não conta.
        syntheticIntradayPeakDays += 1;
        syntheticIntradayPeakSumUsd += intradayPeakOffsetUsd;
      }

      const nextEquity = phaseEquity + mesaPnlUsd;
      if (isTrailing) {
        effectiveHwm = Math.max(effectiveHwm, nextEquity);
      }

      const floorUsd = computePhaseDrawdownFloor(
        firm.accountSize,
        activeDdLimit,
        activeDdRule,
        effectiveHwm,
        hasPaidOut,
        phaseHighestCloseUsd // o fechamento de hoje só aciona a trava a partir de amanhã
      );
      const phasePnl = nextEquity - firm.accountSize;

      if (mesaPnlUsd > 0) {
        phasePositiveDays.push(mesaPnlUsd);
      }
      if (isFunded) {
        fundedSteps.push({ netMesaPnlUsd: mesaPnlUsd });
      }

      const intradayWorstEquity = computeIntradayWorstEquity({
        openingEquityUsd: phaseEquity,
        netMesaPnlUsd: mesaPnlUsd,
        intradayAdverseOffsetUsd,
      });
      const activeDailyRule = isFunded
        ? firm.fundedRules.dailyLossLimit
        : firm.evaluationRules.dailyLossLimit;
      // Stage G (G3) + reconciliação FP×Stage H (3A) · paridade com daily.ts
      // via fórmula única `computeWorstDailyLossUsd`. O MC sintetiza os dias
      // SEM floating de abertura (0/ausente) ⇒ `max_balance_equity` se comporta
      // exatamente como `equity_based` aqui; a divergência (referência
      // maior(saldo, equity)) só surge quando o caller informa floating na
      // simulação diária determinística.
      const worstDailyLossUsd = computeWorstDailyLossUsd({
        methodology: activeDailyRule.methodology,
        netMesaPnlUsd: mesaPnlUsd,
        intradayAdverseOffsetUsd,
        openingFloatingPnlUsd: 0,
      });
      const dailyBreach = evaluateDailyBreach({
        dayIndex: day,
        worstDailyLossUsd,
        rule: {
          dailyLossLimitUsd: activeDailyLoss,
          breachMode: activeDailyRule.breachMode,
          maxOccurrences: activeDailyRule.softBreach?.maxOccurrences ?? null,
          windowDays: activeDailyRule.softBreach?.windowDays ?? null,
        },
        phase: activePhase,
        softBreachEvents,
      });
      const violatedDaily = dailyBreach.isTerminalDailyBreach;
      const violatedFloor = evaluateFloorBreach({
        isIntradayMethodology: isIntraday,
        nextEquityUsd: nextEquity,
        floorUsd,
        floorBeforeUsd: floorBefore,
        intradayWorstEquityUsd: intradayWorstEquity,
        intradayAdverseOffsetUsd: intradayAdverseOffsetUsd,
        realTimeBreach: activeDdRule.realTimeBreach,
      });

      if (violatedDaily || violatedFloor) {
        status = 'Reprovado (Stop)';
        terminalReason = !violatedDaily
          ? 'max_drawdown_breached'
          : violatedFloor
          ? 'daily_loss_limit_breached;max_drawdown_breached'
          : 'daily_loss_limit_breached';
        if (isFunded) stoppedInFunded = true;
        else stoppedInEval = true;
        phaseEquity = nextEquity;
        phaseHighWaterMark = effectiveHwm;
      } else {
        phaseEquity = nextEquity;
        phaseHighWaterMark = effectiveHwm;
        phaseHighestCloseUsd = Math.max(phaseHighestCloseUsd, nextEquity);

        if (!isFunded) {
          const evalConsistency = evaluateConsistency(
            phasePositiveDays,
            phasePnl,
            phaseTarget,
            firm.evaluationRules.consistency
          );
          if (phasePnl >= phaseTarget && daysInPhase >= evalMinDays && evalConsistency.passed) {
            if (activePhase === 'Fase 1' && phase2Target > 0) {
              currentPhase = 'Fase 2';
            } else {
              passedEval = true;
              currentPhase = 'Funded';
              feesPaidCumulativeUsd += activationFee;
            }
            phaseEquity = firm.accountSize;
            phaseHighWaterMark = firm.accountSize;
            phaseHighestCloseUsd = firm.accountSize;
            daysInPhase = 0;
            phasePositiveDays = [];
            fundedSteps = [];
          }
        } else {
          const pendingFeeRefund = payoutsCount + 1 === refundAtPayoutNumber ? feeRefundAmount : 0;
          const totalFeeRefundIfPayoutToday = feeRefundReceivedUsd + pendingFeeRefund;
          const eligibility = evaluatePayoutEligibility(
            phaseEquity,
            fundedSteps,
            firm,
            arbitrageInputs.profitSplitPct,
            funded101Enabled ? undefined : fundedTarget,
            {
              brokerCumulativePnlUsd: brokerCumulativePnl,
              feesPaidCumulativeUsd,
              feeRefundUsd: totalFeeRefundIfPayoutToday,
              payoutsReceivedCumulativeUsd: payoutsReceivedTotalUsd,
              payoutsCompletedCount: payoutsCount,
              payoutsGrossDebitedCumulativeUsd: payoutsGrossDebitedTotalUsd,
              requireHedgeCoverage: requireHedgeCoverageForPayout,
              hedgeDuringFunded,
              effectiveFundedHedgeFactor: appliedHedgeFactor,
              minActiveDaysOverride: hasExplicitFundedActiveDays ? fundedActiveDaysTarget : undefined,
              highWaterMarkUsd: phaseHighWaterMark,
              highestCloseUsd: phaseHighestCloseUsd,
              payoutCycleStrikeWarnings: cycleHistory.strikeWarnings,
              payoutCycleBestDayBeforeCycleUsd: cycleHistory.bestDayBeforeCycleUsd,
            }
          );
          const bookPayout = () => {
            payoutsCount += 1;
            payoutsReceivedTotalUsd += eligibility.netTraderPayoutUsd;
            payoutsGrossDebitedTotalUsd += eligibility.grossEligibleWithdrawalUsd;
            feeRefundReceivedUsd = totalFeeRefundIfPayoutToday;
            phaseEquity = eligibility.retainedBalanceUsd;
            phaseHighWaterMark = peakAfterPayout(firm.accountSize, activeDdRule, phaseHighWaterMark);
            payoutOccurredToday = true;
            payouts.push({
              day,
              grossAccountDebitUsd: eligibility.grossEligibleWithdrawalUsd,
              netReceiptUsd: eligibility.netTraderPayoutUsd,
            });
          };
          const startNextPayoutCycle = () => {
            daysInPhase = 0;
            phasePositiveDays = [];
            cycleHistory = afterPayoutCycle(cycleHistory, fundedSteps.map((s) => s.netMesaPnlUsd));
            fundedSteps = [];
          };
          // R3.5 · contrato do 1º payout: o modo 'first_payout' termina no
          // PRIMEIRO RECEIPT registrado no ledger — qualquer que tenha sido a
          // rota de aprovação (elegibilidade contratual ou payout sem
          // cobertura permitido por `allowsUncoveredPayout`). Sem isso, um
          // run que recebia o payout pela rota sem cobertura reiniciava o
          // ciclo e seguia vivo, recebendo vários payouts em um modo chamado
          // "1º payout" e sendo depois contado como censurado — evento
          // invisível para `payoutCount` (que olhava só o status terminal).
          const terminateAtFirstPayout = () => {
            status = 'Aprovado para Saque';
            terminalReason = 'first_payout_approved';
          };
          if (eligibility.isEligible) {
            bookPayout();
            if (journeyMode === 'lifecycle') {
              // R1 · a jornada NÃO termina no 1º payout: reinicia o ciclo
              // contratual (dias/lucrativos/janela de payout) e continua até
              // STOP ou horizonte — subsequentes entram no líquido de vida.
              startNextPayoutCycle();
            } else {
              terminateAtFirstPayout();
            }
          } else if (
            allowsUncoveredPayout(eligibility, requireHedgeCoverageForPayout, hedgeDuringFunded)
          ) {
            bookPayout();
            if (journeyMode === 'lifecycle') {
              startNextPayoutCycle();
            } else {
              // R3.5 · mesmo evento terminal: um recebimento encerra a vida
              // simulada neste modo (a rota de aprovação não muda o contrato).
              terminateAtFirstPayout();
            }
          }
          if (payoutOccurredToday && status === 'Em Andamento') {
            if (journeyMode === 'lifecycle' && hasReachedPayoutLimit(firm, payoutsCount, payoutsGrossDebitedTotalUsd)) {
              // Último saque publicado: a conta simulada acaba aqui. A conta Live não
              // é modelada, então nada é ganho nem perdido depois disso.
              status = 'Jornada Concluída';
              terminalReason = 'payout_limit_reached';
            } else if (
              // O débito bruto pode levar a conta ao piso. Sem esta checagem ela
              // operaria no dia seguinte e poderia até receber de novo.
              isClosedByPayout(
                phaseEquity,
                computePhaseDrawdownFloor(
                  firm.accountSize, activeDdLimit, activeDdRule, phaseHighWaterMark, true, phaseHighestCloseUsd
                )
              )
            ) {
              status = 'Reprovado (Stop)';
              terminalReason = 'post_payout_drawdown_breached';
              stoppedInFunded = true;
            }
          }
        }
      }

      // R3.6 · identidade única do caixa (ver utils/quant/cashIdentity.ts).
      // A perda de trading só é cobrada quando o mercado consumiu o buffer;
      // um encerramento causado pelo próprio saque não é perda de trading.
      const tradingLossCharge = chargedTradingLossUsd({
        isStop: status === 'Reprovado (Stop)',
        payoutInducedClosure: terminalReason === PAYOUT_INDUCED_CLOSURE_REASON,
        feeOnlyHedge: isFeeOnly,
        drawdownLimitUsd: activeDdLimit,
      });
      const combinedNet = consolidatedNetCashUsd({
        netPayoutReceiptsUsd: payoutsReceivedTotalUsd,
        feeRefundUsd: feeRefundReceivedUsd,
        feesPaidUsd: feesPaidCumulativeUsd,
        hedgeMirrorPnlUsd: brokerCumulativePnl,
        tradingLossChargeUsd: tradingLossCharge,
      });
      // O saque só é booked em dias sem breach de trading, então a cobrança de
      // perda é sempre 0 no dia do receipt: o líquido do 1º saque é o próprio
      // caixa daquele dia (invariância do encerramento, R3.6).
      if (payoutOccurredToday && netAtFirstPayoutUsd === null) {
        netAtFirstPayoutUsd = combinedNet;
      }

      finalNetUsd = combinedNet;
      series.push(finalNetUsd);
    }

    // R1 · lifecycle: todo run é terminal — horizonte fixo sem breach vira
    // 'Jornada Concluída' (estimando o líquido acumulado no horizonte).
    if (journeyMode === 'lifecycle' && status === 'Em Andamento') {
      status = 'Jornada Concluída';
      terminalReason = 'horizon_reached';
    }

    if (series.length > longestDay) longestDay = series.length;

    results[r] = {
      id: r,
      status,
      stoppedInEval,
      stoppedInFunded,
      passedEval,
      finalNetUsd,
      daysTaken,
      maxBrokerOutlayUsd: roundCurrency(maxBrokerOutlayUsd),
      series,
      payoutsCount,
      payoutsReceivedUsd: roundCurrency(payoutsReceivedTotalUsd),
      payoutsGrossDebitedUsd: roundCurrency(payoutsGrossDebitedTotalUsd),
      endingTradingEquityUsd: phaseEquity,
      netAtFirstPayoutUsd,
      terminalReason,
      syntheticIntradayPeakDays,
      syntheticIntradayPeakSumUsd,
    };
    if (options.collectRunLedgers) {
      runLedgers.push({ status, terminalReason, dailyPnlUsd, payouts, endingTradingEquityUsd: phaseEquity });
    }
  }

  const {
    stopInEvalCount,
    stopInFundedCount,
    closedByPayoutCount,
    stopCount,
    payoutCount,
    incompleteCount,
    completedAtHorizonCount,
    openAtHorizonCount,
    openFundedAtHorizonCount,
    avgOpenAccountTradingEquityUsd,
    syntheticIntradayPeakDays,
    avgSyntheticIntradayPeakOffsetUsd,
    intradayPeakSource,
    intradayPeakModelDisclosure,
    avgNetAtFirstPayoutUsd,
    avgPayoutsPerRun,
    avgAssumedPaidNetPayoutUsd,
    avgGrossPayoutsReceivedUsd,
    avgGrossAccountDebitUsd,
    avgEndingTradingEquityUsd,
    statSampleSize,
    statPopulation,
    evalPassedCount,
    negativeOutcomeCount,
    expectedNetUsd,
    medianNetUsd,
    p10NetUsd,
    p25NetUsd,
    p75NetUsd,
    p90NetUsd,
    minNetUsd,
    maxNetUsd,
    positiveOutcomeCount,
    zeroOutcomeCount,
    sampleStdDevUsd,
    standardErrorUsd,
    meanCi95LowUsd,
    meanCi95HighUsd,
    avgDaysToFinish,
    avgMaxBrokerOutlayUsd,
    p95MaxBrokerOutlayUsd,
    avgPayoutNetUsd,
    avgStopNetUsd,
    samplePaths,
    percentilesByDay,
    histogram,
  } = aggregateMonteCarloRuns(results, { numRuns, longestDay, journeyMode });

  return {
    numRuns,
    seedUsed,
    /** R4 · custo diário do hedge aplicado nesta execução (0 = idealizado). */
    executionCostPerDayUsd,
    payoutReceiptAssumption: 'assumed_paid_on_eligibility' as const,
    cashAccountingDisclosure: 'Net trader receipts are assumed paid when the modeled payout gate is eligible; not observed receipts. Account withdrawals are gross debits corresponding to the net payout after split and configured transfer fee. Trading P&L/equity is separate from external cash; unconfigured reset, financing, tax, and conversion costs are excluded.',
    /** R2 · nº de seeds independentes desta execução (análises multi-seed ficam em monteCarloAnalysis). */
    independentSeeds: 1,
    runSeedStrategy,
    journeyMode,
    horizonDays: maxDays,
    evalPassRatePct: roundTo((evalPassedCount / numRuns) * 100, 2),
    payoutSuccessRatePct: roundTo((payoutCount / numRuns) * 100, 2),
    stopOutRatePct: roundTo((stopCount / numRuns) * 100, 2),
    stopInEvalCount,
    stopInFundedCount,
    closedByPayoutCount,
    payoutCount,
    incompleteCount,
    completedAtHorizonCount,
    openAtHorizonCount,
    openFundedAtHorizonCount,
    openAtHorizonRatePct: roundTo((openAtHorizonCount / numRuns) * 100, 2),
    avgOpenAccountTradingEquityUsd,
    // R3.10 · pico intradiário é PREMISSA sintética, publicada com o resultado.
    syntheticIntradayPeakDays,
    avgSyntheticIntradayPeakOffsetUsd,
    intradayPeakSource,
    intradayPeakModelDisclosure,
    // R3.9: valor terminal atribuído a contas ainda abertas no horizonte — zero explícito.
    terminalAccountValueUsd: 0,
    terminalValueAssumption: 'none_zero_by_construction' as const,
    realizedCashIsHorizonBounded: true as const,
    horizonValuationDisclosure:
      'Caixa realizado até o horizonte. Contas ainda abertas no horizonte não recebem valor terminal: ' +
      'nenhum modelo de liquidação, venda de conta ou continuação é inventado. O equity de trading delas é ' +
      'informado à parte (avgOpenAccountTradingEquityUsd) e NUNCA somado ao caixa.',
    avgNetAtFirstPayoutUsd,
    avgPayoutsPerRun,
    avgAssumedPaidNetPayoutUsd,
    avgGrossPayoutsReceivedUsd,
    avgGrossAccountDebitUsd,
    avgEndingTradingEquityUsd,
    statSampleSize,
    statPopulation,
    expectedNetUsd,
    medianNetUsd,
    p10NetUsd,
    p25NetUsd,
    p75NetUsd,
    p90NetUsd,
    minNetUsd,
    maxNetUsd,
    negativeOutcomeRatePct: roundTo((negativeOutcomeCount / numRuns) * 100, 2),
    positiveOutcomeRatePct: roundTo((positiveOutcomeCount / numRuns) * 100, 2),
    zeroOutcomeRatePct: roundTo((zeroOutcomeCount / numRuns) * 100, 2),
    completedAtHorizonRatePct: roundTo((completedAtHorizonCount / numRuns) * 100, 2),
    sampleStdDevUsd,
    standardErrorUsd,
    meanCi95LowUsd,
    meanCi95HighUsd,
    avgDaysToFinish,
    avgMaxBrokerOutlayUsd,
    p95MaxBrokerOutlayUsd,
    avgPayoutNetUsd,
    avgStopNetUsd,
    samplePaths,
    percentilesByDay,
    histogram,
    ...(options.collectRunNets ? { runNets: results.map((r) => r.finalNetUsd) } : {}),
    ...(options.collectRunLedgers ? { runLedgers } : {}),
  };
}
