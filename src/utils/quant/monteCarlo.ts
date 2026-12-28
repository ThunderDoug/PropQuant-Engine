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
  dailyLossProfitBasisUsd,
  evaluateDailyBreach,
  evaluateFloorBreach,
  resolveBaseDailyLossLimitUsd,
  resolveDailyLossLimitUsd,
} from './daily';
import { ContractIncompleteError, QuantInputValidationError } from './errors';
import {
  assertEnum,
  assertFiniteNumber,
  assertFiniteResult,
  assertMonteCarloWorkBudget,
  validateArbitrageInputs,
  validateFirmNumericInputs,
  validateRandomSimulationOptions,
  MAX_MONTE_CARLO_RUNS,
  MAX_MONTE_CARLO_HORIZON_DAYS,
} from './validation.ts';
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
  RandomSizingMode,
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
   * - 'first_payout' (R3.5): termina no 1º receipt reservado; paths
   *   incompletos continuam explícitos na agregação como valores interim.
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
  /** Caixa líquido antes do ajuste econômico de um stop de trading. */
  externalCashNetUsd?: number;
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
 * R3.5 · A elegibilidade não é um recebimento. A evidência de sucesso é o
 * evento efetivamente reservado por `bookPayout`: a contagem/ledger de saques ou
 * um valor de recebimento/débito explicitamente informado. O status terminal é
 * usado para classificação da jornada, não para inventar uma receipt.
 */
function hasPayoutReceipt(res: MonteCarloRunOutcome): boolean {
  // An explicit count is authoritative, including zero. Monetary fields are a
  // fallback for older fixtures that did not record the count; they must not
  // resurrect a path explicitly marked as having no payout.
  if (res.payoutsCount !== undefined) return res.payoutsCount > 0;
  return (res.payoutsReceivedUsd ?? 0) > 0 || (res.payoutsGrossDebitedUsd ?? 0) > 0;
}

/** Validate the numeric/structural evidence used by either aggregation mode. */
function assertValidOutcome(
  res: MonteCarloRunOutcome | null | undefined,
  field: string,
  firstPayout: boolean,
): asserts res is MonteCarloRunOutcome {
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new QuantInputValidationError(field, 'must be a Monte Carlo outcome object', res);
  }
  assertFiniteNumber(`${field}.id`, res.id, { integer: true, min: 0 });
  const statuses = firstPayout
    ? ['Em Andamento', 'Aprovado para Saque', 'Reprovado (Stop)']
    : [
        'Em Andamento',
        'Aprovado para Saque',
        'Reprovado (Stop)',
        'Limite de Saques Atingido',
        'Jornada Concluída',
      ];
  assertEnum(`${field}.status`, res.status, statuses);
  for (const key of ['stoppedInEval', 'stoppedInFunded', 'passedEval'] as const) {
    if (typeof res[key] !== 'boolean') {
      throw new QuantInputValidationError(`${field}.${key}`, 'must be a boolean', res[key]);
    }
  }
  assertFiniteNumber(`${field}.finalNetUsd`, res.finalNetUsd);
  assertFiniteNumber(`${field}.daysTaken`, res.daysTaken, { integer: true, min: 0 });
  assertFiniteNumber(`${field}.maxBrokerOutlayUsd`, res.maxBrokerOutlayUsd, { min: 0 });
  if (!Array.isArray(res.series)) {
    throw new QuantInputValidationError(`${field}.series`, 'must be an array of finite numbers', res.series);
  }
  for (let index = 0; index < res.series.length; index++) {
    assertFiniteNumber(`${field}.series[${index}]`, res.series[index]);
  }
  if (res.payoutsCount !== undefined) {
    assertFiniteNumber(`${field}.payoutsCount`, res.payoutsCount, { integer: true, min: 0 });
  }
  for (const key of ['payoutsReceivedUsd', 'payoutsGrossDebitedUsd', 'endingTradingEquityUsd'] as const) {
    if (res[key] !== undefined) {
      assertFiniteNumber(`${field}.${key}`, res[key], { min: 0 });
    }
  }
  if (res.netAtFirstPayoutUsd != null) {
    assertFiniteNumber(`${field}.netAtFirstPayoutUsd`, res.netAtFirstPayoutUsd);
  }
  if (res.externalCashNetUsd !== undefined) {
    assertFiniteNumber(`${field}.externalCashNetUsd`, res.externalCashNetUsd);
  }
  if (
    firstPayout &&
    res.payoutsCount === 0 &&
    ((res.payoutsReceivedUsd ?? 0) !== 0 || (res.payoutsGrossDebitedUsd ?? 0) !== 0)
  ) {
    throw new QuantInputValidationError(field, 'has contradictory zero-payout and monetary receipt evidence', res);
  }
  // A terminal approved status is not, by itself, proof of a booked receipt in
  // first-payout mode. Lifecycle retains its legacy terminal classification.
  if (firstPayout && res.status === 'Aprovado para Saque' && !hasPayoutReceipt(res)) {
    throw new QuantInputValidationError(field, 'approved status has no booked payout receipt', res);
  }
}

function isValidFirstPayoutOutcome(
  res: MonteCarloRunOutcome | null | undefined
): res is MonteCarloRunOutcome {
  try {
    assertValidOutcome(res, 'result', true);
    return true;
  } catch (error) {
    if (error instanceof QuantInputValidationError) return false;
    throw error;
  }
}

/** Select the requested first-payout paths without inventing missing results. */
function selectValidFirstPayoutResults(
  results: readonly MonteCarloRunOutcome[],
  requestedCount: number
): MonteCarloRunOutcome[] {
  const selected: MonteCarloRunOutcome[] = [];
  for (let index = 0; index < requestedCount; index++) {
    const result = results[index];
    if (isValidFirstPayoutOutcome(result)) selected.push(result);
  }
  return selected;
}

/**
 * B-14 (Q-08) — Agrega os resultados do MC:
 * - lifecycle preserva B-14: distribuições sobre runs terminais, com fallback
 *   para todos quando não há terminal;
 * - first_payout (R3.5) usa todos os paths válidos solicitados, inclusive o
 *   líquido interim de runs incompletos; inválidos/ausentes são contados e
 *   nunca viram zero;
 * - receipt evidence, não o rótulo terminal, determina payoutCount; stop e
 *   incomplete podem coexistir com um receipt e permanecem visíveis;
 * - samplePaths contém os paths válidos agregados (com rótulo de status).
 */
export function aggregateMonteCarloRuns(
  results: readonly MonteCarloRunOutcome[],
  opts: { numRuns: number; longestDay: number; journeyMode?: 'first_payout' | 'lifecycle' }
) {
  if (typeof opts !== 'object' || opts === null || Array.isArray(opts)) {
    throw new QuantInputValidationError('opts', 'must be an aggregation options object', opts);
  }
  if (!Array.isArray(results)) {
    throw new QuantInputValidationError('results', 'must be an array of Monte Carlo outcomes', results);
  }
  const requestedCount = assertFiniteNumber('opts.numRuns', opts.numRuns, {
    integer: true,
    min: 0,
    max: MAX_MONTE_CARLO_RUNS,
  });
  const { longestDay } = opts;
  assertFiniteNumber('opts.longestDay', longestDay, {
    integer: true,
    min: 0,
    max: MAX_MONTE_CARLO_HORIZON_DAYS,
  });
  assertMonteCarloWorkBudget(Math.max(requestedCount, results.length), longestDay);
  // A agregação direta mantém o default legado; runMonteCarloSimulation passa
  // explicitamente 'lifecycle' por padrão.
  const journeyMode = opts.journeyMode ?? 'first_payout';
  assertEnum('opts.journeyMode', journeyMode, ['first_payout', 'lifecycle']);
  const isLifecycle = journeyMode === 'lifecycle';
  if (isLifecycle && requestedCount !== results.length) {
    throw new QuantInputValidationError(
      'opts.numRuns',
      'must equal results.length for lifecycle aggregation',
      requestedCount,
    );
  }
  // R3.5 · first_payout reconciles every requested path. Invalid or missing
  // outcomes are counted explicitly and never converted into zero cash flows.
  const candidates = isLifecycle ? results : results.slice(0, requestedCount);
  if (isLifecycle) {
    for (let index = 0; index < results.length; index++) {
      assertValidOutcome(results[index], `results[${index}]`, false);
    }
  }
  const aggregatedResults = isLifecycle
    ? results
    : selectValidFirstPayoutResults(results, requestedCount);
  // Extra outcomes are not silently ignored: they are reported as invalid
  // input along with malformed and missing requested paths.
  const invalidCandidateCount = isLifecycle ? 0 : candidates.length - aggregatedResults.length;
  const missingCount = isLifecycle ? 0 : Math.max(0, requestedCount - results.length);
  const excessCount = isLifecycle ? 0 : Math.max(0, results.length - requestedCount);
  const invalidCount = invalidCandidateCount + missingCount + excessCount;
  if (
    aggregatedResults.length === 0 &&
    (requestedCount > 0 || results.length > 0)
  ) {
    // A requested but empty/invalid population has no statistical result. The
    // completely empty direct-aggregation sentinel remains a legacy API case;
    // simulation entry points require at least one run.
    throw new QuantInputValidationError(
      'results',
      `aggregateMonteCarloRuns: ${journeyMode} has 0 valid paths ` +
        `(invalid=${invalidCandidateCount}, missing=${missingCount}, excess=${excessCount}); ` +
        'no statistical result was produced',
      results.length,
    );
  }
  const payoutSuccessDenominator = isLifecycle ? results.length : aggregatedResults.length;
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

  for (const res of aggregatedResults) {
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
      // Evento de payout (pode coexistir com stop no mesmo run). Use the same
      // receipt evidence as first_payout; multi-payout counting stays separate.
      if (hasPayoutReceipt(res)) {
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
      // R3.5 · success is the receipt event, not the terminal label. A stop
      // can follow a receipt (post-payout closure), and a legacy open outcome
      // can still carry one; both remain visible in their own counts.
      if (hasPayoutReceipt(res)) {
        payoutCount++;
        sumPayoutNet += res.finalNetUsd;
        sumNetAtFirstPayout += res.netAtFirstPayoutUsd ?? res.finalNetUsd;
      }
      if (res.status === 'Reprovado (Stop)') {
        sumStopNet += res.finalNetUsd;
        if (res.stoppedInFunded) stopInFundedCount++;
        else stopInEvalCount++;
      } else if (res.status === 'Em Andamento') {
        incompleteCount++;
      }
    }
  }

  // Lifecycle keeps B-14's terminal-only population. First-payout uses every
  // valid requested path, including an explicitly incomplete interim value;
  // invalid/missing/excess paths are reported by invalidCount, never silently
  // dropped. The label describes the actual sample, not the invalid count.
  const terminalRuns = aggregatedResults.filter(
    (r) =>
      r.status === 'Aprovado para Saque' ||
      r.status === 'Reprovado (Stop)' ||
      (isLifecycle && r.status === 'Jornada Concluída')
  );
  const statRuns = isLifecycle
    ? terminalRuns.length > 0
      ? terminalRuns
      : [...aggregatedResults]
    : aggregatedResults;
  const statNets = statRuns.map((r) => r.finalNetUsd);
  const statOutlays = statRuns.map((r) => r.maxBrokerOutlayUsd);
  // Never infer external cash from the economic result: a genuine trading stop
  // may have subtracted drawdown after the cash ledger was complete. Legacy
  // hand-built outcomes without this field stay unknown instead of becoming 0.
  const hasExternalCashDecomposition = statRuns.length > 0 && statRuns.every(
    (run) => typeof run.externalCashNetUsd === 'number' && Number.isFinite(run.externalCashNetUsd)
  );
  const expectedExternalCashNetUsd = hasExternalCashDecomposition
    ? roundCurrency(
        statRuns.reduce((acc, run) => acc + (run.externalCashNetUsd as number), 0) /
          Math.max(1, statRuns.length)
      )
    : undefined;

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

  const sortedResults = [...aggregatedResults].sort((a, b) => a.finalNetUsd - b.finalNetUsd);
  const sampleCount = Math.min(24, sortedResults.length);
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

  const populationDenominator = isLifecycle ? results.length : statRuns.length;
  const payoutSuccessRatePct = roundTo(
    (payoutCount / Math.max(1, payoutSuccessDenominator)) * 100,
    2
  );
  const statPopulation = isLifecycle
    ? terminalRuns.length > 0
      ? ('terminal_only' as const)
      : ('all_runs_fallback' as const)
    : terminalRuns.length === 0
      ? ('all_runs_fallback' as const)
      : incompleteCount > 0
        ? ('all_runs' as const)
        : ('terminal_only' as const);

  return {
    stopInEvalCount,
    stopInFundedCount,
    closedByPayoutCount,
    stopCount,
    payoutCount,
    payoutSuccessRatePct,
    incompleteCount,
    invalidCount,
    payoutSuccessDenominator,
    completedAtHorizonCount,
    openAtHorizonCount,
    openFundedAtHorizonCount,
    avgOpenAccountTradingEquityUsd,
    syntheticIntradayPeakDays,
    avgSyntheticIntradayPeakOffsetUsd,
    intradayPeakSource,
    intradayPeakModelDisclosure: describeIntradayPeakSource(intradayPeakSource),
    avgNetAtFirstPayoutUsd: payoutCount > 0
      ? roundCurrency(sumNetAtFirstPayout / payoutCount)
      : null,
    avgPayoutsPerRun: roundTo(sumPayoutsPerRun / Math.max(1, populationDenominator), 4),
    avgAssumedPaidNetPayoutUsd: roundCurrency(sumNetReceipts / Math.max(1, populationDenominator)),
    avgGrossPayoutsReceivedUsd: roundCurrency(sumNetReceipts / Math.max(1, populationDenominator)),
    avgGrossAccountDebitUsd: roundCurrency(sumGrossDebits / Math.max(1, populationDenominator)),
    avgEndingTradingEquityUsd: roundCurrency(sumEndingEquity / Math.max(1, populationDenominator)),
    statSampleSize: statRuns.length,
    statPopulation,
    evalPassedCount,
    negativeOutcomeCount,
    expectedNetUsd,
    ...(expectedExternalCashNetUsd === undefined
      ? {}
      : { expectedExternalCashNetUsd }),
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
  validateFirmNumericInputs(firm);
  const contractValidation = validateFirmContract(firm);
  if (!contractValidation.isCompleteForSimulation) {
    throw new ContractIncompleteError(contractValidation.missingCriticalFields);
  }
  validateArbitrageInputs(arbitrageInputs, { allowNullActivationFee: true });
  if (arbitrageInputs.activationFeeUsd === null) {
    throw new ContractIncompleteError([
      'Taxa de Ativação Funded não informada; confirme explicitamente zero ou informe o valor',
    ]);
  }
  validateRandomSimulationOptions(options);
  assertFiniteNumber('hedgeFactor', hedgeFactor, { min: 0 });

  // R1 · default 'lifecycle' (jornada de vida); goldens legados pinam 'first_payout'.
  const journeyMode: 'first_payout' | 'lifecycle' = options.journeyMode ?? 'lifecycle';
  const { next: sharedRand, seed: seedUsed } = createSeededPrng(options.seed);
  const runSeedStrategy = options.runSeedStrategy ?? 'shared_stream';
  // R3.7: no rounding or resource clamp. The supported range is enforced by
  // validateRandomSimulationOptions and excess work is an explicit error.
  const numRuns = options.numRuns ?? 1000;
  const requireHedgeCoverageForPayout = options.requireHedgeCoverageForPayout ?? false;
  const funded101Enabled = options.funded101Enabled ?? true;
  const fundedContractMinDays = getFundedContractMinDays(firm);
  const hasExplicitFundedActiveDays =
    funded101Enabled && options.fundedActiveDaysTarget !== undefined;
  const fundedActiveDaysTarget = hasExplicitFundedActiveDays
    ? Math.max(fundedContractMinDays, options.fundedActiveDaysTarget!)
    : fundedContractMinDays;
  const defaultMaxDays = requireHedgeCoverageForPayout ? 90 : 50;
  const scaledDefaultMaxDays =
    fundedActiveDaysTarget > fundedContractMinDays
      ? Math.max(defaultMaxDays, fundedActiveDaysTarget * 3)
      : defaultMaxDays;
  const maxDays = options.maxDays ?? scaledDefaultMaxDays;
  assertFiniteNumber('options.maxDays', maxDays, {
    integer: true,
    min: 1,
    max: 10_000,
  });
  assertMonteCarloWorkBudget(numRuns, maxDays);

  const sizingMode: RandomSizingMode = options.sizingMode ?? 'dd_max_meta_dias';
  // Percentages are probabilities on [0,100], including both boundaries.
  const evalWinRate = (options.winRatePct ?? 58) / 100;
  const rr = options.rewardToRisk ?? 0.75;
  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;
  const daysDivisor = options.minDaysDivisor ?? Math.max(1, evalMinDays);
  // Drawdown and risk are user/contract inputs, not values to be raised to an
  // arbitrary dollar floor. The 20% fallback risk remains the existing default
  // only when baseRiskUsd is absent.
  const evalDdLimit = arbitrageInputs.drawdownUsd;
  const fundedDdLimit = assertFiniteNumber(
    'firm.fundedRules.maxDrawdown.amountUsd.value',
    firm.fundedRules.maxDrawdown.amountUsd.value,
    { min: 0, exclusiveMin: true },
  );
  const roundedFallbackRisk = Math.round(evalDdLimit * 0.2);
  const fallbackRisk = roundedFallbackRisk > 0 ? roundedFallbackRisk : evalDdLimit * 0.2;
  const baseRisk = options.baseRiskUsd ?? fallbackRisk;
  assertFiniteNumber('options.baseRiskUsd', baseRisk, { min: 0, exclusiveMin: true });
  const hedgeDuringFunded = options.hedgeDuringFunded ?? true;
  const protectDoubleLoss = options.protectDoubleLoss ?? true;
  // R4 · zero is an explicit idealized-cost scenario. Valid positive costs
  // retain the established currency rounding; invalid values were rejected above.
  const executionCostPerDayUsd = options.executionCostPerDayUsd === undefined
    ? 0
    : assertFiniteResult(
        'options.executionCostPerDayUsd',
        roundCurrency(options.executionCostPerDayUsd),
      );
  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const evalFee = arbitrageInputs.evaluationFeeUsd;
  const activationFee = arbitrageInputs.activationFeeUsd;
  if (activationFee === null) {
    throw new ContractIncompleteError([
      'Taxa de Ativação Funded inválida ou desconhecida; nenhuma taxa zero foi assumida',
    ]);
  }
  const addProfit = arbitrageInputs.additionalProfitUsd;
  const refundAtPayoutNumber =
    firm.fundedRules.refundOnPayoutNumber?.value ?? (arbitrageInputs.refundOnFirstPayout ? 1 : null);
  const feeRefundAmount = evalFee;
  const mcBillingCycles = arbitrageInputs.evaluationCycles ?? 1;
  const subscriptionFeeUsd = assertFiniteResult(
    'arbitrageInputs.monthlySubscriptionUsd',
    roundCurrency((arbitrageInputs.monthlySubscriptionUsd ?? 0) * (mcBillingCycles - 1)),
  );

  const fundedShortTarget = options.fundedShortTargetUsd ?? 150;
  const fundedStopMax = options.fundedStopMaxUsd ?? Math.min(fundedDdLimit, fundedShortTarget * 10);
  assertFiniteNumber('options.fundedShortTargetUsd', fundedShortTarget, { min: 0, exclusiveMin: true });
  assertFiniteNumber('options.fundedStopMaxUsd', fundedStopMax, { min: 0, exclusiveMin: true });
  const fundedWinRate = (options.fundedWinRatePct ?? 92) / 100;
  // B-02: excursão adversa intradiária (default 0 = histórico bit-idêntico).
  const intradayAdverseOffsetUsd = options.intradayAdverseOffsetUsd ?? 0;

  // A contractual null means that the legacy/user target is absent; an
  // explicit numeric zero remains zero rather than triggering a fallback.
  const phase1ContractTarget = firm.evaluationRules.phase1TargetUsd.value;
  const phase1Target = phase1ContractTarget !== null
    ? phase1ContractTarget
    : firm.phase1TargetUsd > 0
      ? firm.phase1TargetUsd
      : arbitrageInputs.totalTargetUsd;
  const phase2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;
  const fundedTarget = funded101Enabled ? 0 : arbitrageInputs.payoutGrossProfitUsd;

  const isInstant = firm.evaluationType === 'Instant' || (phase1Target <= 0 && phase2Target <= 0);

  const results: MonteCarloRunOutcome[] = new Array(numRuns);
  const runLedgers: MonteCarloRunLedger[] = [];
  let longestDay = 1;

  for (let r = 0; r < numRuns; r++) {
    // R2 · CRN: sub-stream por run (mesmo seed ⇒ mesmo início de stream em
    // qualquer cenário); default mantém o stream único legado bit-exato.
    const rand =
      runSeedStrategy === 'per_run'
        ? createSeededPrng((seedUsed + Math.imul(r + 1, 0x9e3779b9)) >>> 0).next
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
    // Conta nova em cada run: zero denotes a known empty prior-cycle history.
    // This is an absent optional value, not a fallback for supplied bad data.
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
    let externalCashNetUsd = -feesPaidCumulativeUsd;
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
        resolveBaseDailyLossLimitUsd(
          activeDailyLossRule,
          `firm.${isFunded ? 'fundedRules' : 'evaluationRules'}.dailyLossLimit`,
        ),
        dailyLossProfitBasisUsd(
          activeDailyLossRule,
          phaseEquity - firm.accountSize,
          phaseHighWaterMark - firm.accountSize
        )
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
      const remainingToFloorBefore = Math.max(
        10,
        assertFiniteNumber('phaseEquity/floorBefore', phaseEquity - floorBefore, { min: 0 }),
      );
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
      // R3.12 · o piso é testado com a perda pretendida (sem cap no espaço restante).
      const uncappedMesaPnlUsd = isWin ? tpUsd : -slUsd;
      let mesaPnlUsd = isWin ? tpUsd : activeDdRule.strictBelowBreach ? -slUsd : -Math.min(slUsd, remainingToFloorBefore);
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
      mesaPnlUsd = activeDdRule.strictBelowBreach
        ? mesaPnlUsd
        : capDailyLossAtLimit({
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
        netMesaPnlUsd: activeDdRule.strictBelowBreach ? uncappedMesaPnlUsd : mesaPnlUsd,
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
        nextEquityUsd: activeDdRule.strictBelowBreach ? phaseEquity + uncappedMesaPnlUsd : nextEquity,
        floorUsd,
        floorBeforeUsd: floorBefore,
        intradayWorstEquityUsd: intradayWorstEquity,
        intradayAdverseOffsetUsd: intradayAdverseOffsetUsd,
        realTimeBreach: activeDdRule.realTimeBreach,
        strictBelowBreach: activeDdRule.strictBelowBreach,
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
          if (eligibility.isEligible) {
            bookPayout();
            if (journeyMode === 'lifecycle') {
              // R1 · a jornada NÃO termina no 1º payout: reinicia o ciclo
              // contratual (dias/lucrativos/janela de payout) e continua até
              // STOP ou horizonte — subsequentes entram no líquido de vida.
              startNextPayoutCycle();
            } else {
              status = 'Aprovado para Saque';
              terminalReason = 'first_payout_approved';
            }
          } else if (
            allowsUncoveredPayout(eligibility, requireHedgeCoverageForPayout, hedgeDuringFunded)
          ) {
            bookPayout();
            if (journeyMode === 'lifecycle') {
              startNextPayoutCycle();
            }
            // In first_payout, leave the status open until the existing
            // post-payout closure check below. A covered approved payout keeps
            // its legacy terminal behavior; an uncovered receipt still gets the
            // same closure/economic check before the journey is finalized.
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
                ),
                activeDdRule.strictBelowBreach
              )
            ) {
              status = 'Reprovado (Stop)';
              terminalReason = 'post_payout_drawdown_breached';
              stoppedInFunded = true;
            }
            if (journeyMode === 'first_payout' && status === 'Em Andamento') {
              status = 'Aprovado para Saque';
              terminalReason = 'first_payout_approved';
            }
          }
        }
      }

      let combinedNet =
        payoutsReceivedTotalUsd + feeRefundReceivedUsd + brokerCumulativePnl - feesPaidCumulativeUsd;
      externalCashNetUsd = roundCurrency(combinedNet);
      // Antes da perda da conta: o líquido do 1º saque não muda se ele a encerrar.
      if (payoutOccurredToday && netAtFirstPayoutUsd === null) {
        netAtFirstPayoutUsd = roundCurrency(combinedNet);
      }
      // A perda de drawdown é o custo de um stop de TRADING. Quando o único
      // evento terminal é o débito do saque deixar a conta no piso, não há uma
      // perda de trading nova a cobrar: o débito bruto já foi registrado no
      // equity e o recebimento líquido, no caixa externo. Cobrar `activeDdLimit`
      // aqui seria contar duas vezes a mesma closure e divergir da diária e do
      // lifecycle. Os stops de daily loss/drawdown mantêm a semântica existente.
      const payoutInducedClosure = terminalReason === 'post_payout_drawdown_breached';
      if (status === 'Reprovado (Stop)' && !isFeeOnly && !payoutInducedClosure) {
        combinedNet -= activeDdLimit;
      }

      finalNetUsd = roundCurrency(combinedNet);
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
      externalCashNetUsd,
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
    payoutSuccessRatePct,
    incompleteCount,
    invalidCount,
    payoutSuccessDenominator,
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
    expectedExternalCashNetUsd,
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
  const rateDenominator = journeyMode === 'first_payout' ? payoutSuccessDenominator : numRuns;
  // Keep optional per-run exports on exactly the same population as the
  // statistical summary. runIds preserves the original indices when an
  // invalid first-payout outcome is excluded.
  const collectedResults = journeyMode === 'first_payout'
    ? selectValidFirstPayoutResults(results, numRuns)
    : results;
  const shouldCollectRunIds = Boolean(options.collectRunNets || options.collectRunLedgers);
  const collectedExternalCashNets = collectedResults.map((run) => run.externalCashNetUsd);
  const hasCollectedExternalCashDecomposition = collectedExternalCashNets.every(
    (net): net is number => typeof net === 'number' && Number.isFinite(net)
  );

  return {
    numRuns,
    seedUsed,
    /** R4 · custo diário do hedge aplicado nesta execução (0 = idealizado). */
    executionCostPerDayUsd,
    payoutReceiptAssumption: 'assumed_paid_on_receipt' as const,
    cashAccountingDisclosure: 'Net trader receipts are assumed paid only when the modeled payout event is booked in the run ledger; eligibility alone is not a receipt and is not counted as success. These are not observed transfers. Account withdrawals are gross debits corresponding to the net payout after split and configured transfer fee. Trading P&L/equity is separate from external cash; expectedExternalCashNetUsd excludes any genuine trading-stop economic adjustment, while expectedNetUsd includes it. Unconfigured reset, financing, tax, and conversion costs are excluded.',
    /** R2 · nº de seeds independentes desta execução (análises multi-seed ficam em monteCarloAnalysis). */
    independentSeeds: 1,
    runSeedStrategy,
    journeyMode,
    horizonDays: maxDays,
    evalPassRatePct: roundTo((evalPassedCount / Math.max(1, rateDenominator)) * 100, 2),
    payoutSuccessRatePct,
    stopOutRatePct: roundTo((stopCount / Math.max(1, rateDenominator)) * 100, 2),
    stopInEvalCount,
    stopInFundedCount,
    closedByPayoutCount,
    payoutCount,
    incompleteCount,
    invalidCount,
    payoutSuccessDenominator,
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
    ...(expectedExternalCashNetUsd === undefined
      ? {}
      : { expectedExternalCashNetUsd }),
    medianNetUsd,
    p10NetUsd,
    p25NetUsd,
    p75NetUsd,
    p90NetUsd,
    minNetUsd,
    maxNetUsd,
    negativeOutcomeRatePct: roundTo((negativeOutcomeCount / Math.max(1, rateDenominator)) * 100, 2),
    positiveOutcomeRatePct: roundTo((positiveOutcomeCount / Math.max(1, rateDenominator)) * 100, 2),
    zeroOutcomeRatePct: roundTo((zeroOutcomeCount / Math.max(1, rateDenominator)) * 100, 2),
    completedAtHorizonRatePct: roundTo((completedAtHorizonCount / Math.max(1, rateDenominator)) * 100, 2),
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
    ...(shouldCollectRunIds ? { runIds: collectedResults.map((r) => r.id) } : {}),
    ...(options.collectRunNets
      ? {
          runNets: collectedResults.map((r) => r.finalNetUsd),
          ...(hasCollectedExternalCashDecomposition
            ? { runExternalCashNets: collectedExternalCashNets as number[] }
            : {}),
        }
      : {}),
    ...(options.collectRunLedgers
      ? { runLedgers: collectedResults.map((r) => runLedgers[r.id]!) }
      : {}),
  };
}
