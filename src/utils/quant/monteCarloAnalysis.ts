/**
 * R2 · Análises de Monte Carlo: estabilidade multi-seed, convergência por
 * tamanho de amostra e comparação estatística de cenários (win rates).
 *
 * Não altera o modelo econômico do R1 — apenas repete/executa simulações e
 * estatística por cima. Números sempre com população e premissas à vista.
 *
 * Pré-requisitos/documentação:
 * - Convergência usa o modo 'shared_stream' (default): com o mesmo seed,
 *   `numRuns = n` produz um PREFIXO exato de `numRuns = m > n` — curvas
 *   aninhadas sem re-execução extra de runs (ver teste R2).
 * - Comparações: Welch (independentes) é sempre válido; pareado (CRN) só
 *   com `runSeedStrategy: 'per_run'` (sub-stream por run), onde runs com o
 *   mesmo índice compartilham o início do stream em qualquer cenário.
 * - Seeds "independent seeds" = seeds inteiros distintos; o grand-mean CI
 *   usa t sobre as K médias (df = K − 1) — replicação independente clássica.
 */
import type { ArbitrageInputs, MonteCarloSummary, PropFirmPreset } from '../../types/quant';
import { runMonteCarloSimulation } from './monteCarlo';
import type { MonteCarloOptions } from './monteCarlo';
import { studentTCi95, welchCi95Diff, pairedCi95Diff } from './statistics';
import type { DiffCi95 } from './statistics';
import {
  assertFiniteNumber,
  assertSeed,
  validateRandomSimulationOptions,
} from './validation.ts';

export interface MultiSeedPoint {
  seed: number;
  meanUsd: number;
  sdUsd: number;
  medianUsd: number;
  p10Usd: number;
  p90Usd: number;
  negativeRatePct: number;
  payoutRatePct: number;
}

export interface MultiSeedStabilityAnalysis {
  seeds: number[];
  numRunsPerSeed: number;
  /** K — nº de seeds independentes avaliadas. */
  numSeeds: number;
  perSeed: MultiSeedPoint[];
  /** Média das médias por seed (tamanhos iguais ⇒ igual à pooled). */
  grandMeanUsd: number;
  /** Desvio-padrão das K médias entre seeds (estabilidade do estimador). */
  /** Desvio-padrão das K médias (entre-seeds). */
  seedMeanSdUsd: number;
  /** IC95 do grand mean por t sobre as K médias (df = K−1). */
  grandCi95LowUsd: number;
  grandCi95HighUsd: number;
  /** Amplitude (max−min) das médias entre seeds. */
  meanRangeUsd: number;
  /** Dispersão relativa entre seeds (%). */
  betweenSeedCvPct: number;
  /** Amplitudes de quantis/probabilidades entre seeds (estabilidade). */
  medianRangeUsd: number;
  p10RangeUsd: number;
  p90RangeUsd: number;
  negativeRateRangePct: number;
  payoutRateRangePct: number;
}

/**
 * Repete a simulação com K seeds independentes e mede a variação entre
 * seeds da média, dos quantis e das probabilidades.
 */
export function analyzeMultiSeedStability(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions,
  seeds: readonly number[]
): MultiSeedStabilityAnalysis {
  validateRandomSimulationOptions(options);
  if (!Array.isArray(seeds) || seeds.length < 2) {
    throw new Error('analyzeMultiSeedStability: precisa de ≥ 2 seeds independentes');
  }
  seeds.forEach((seed, index) => assertSeed(`seeds[${index}]`, seed));
  if (new Set(seeds).size !== seeds.length) {
    throw new Error('analyzeMultiSeedStability: seeds independentes devem ser distintos');
  }
  const perSeed: MultiSeedPoint[] = seeds.map((seed) => {
    const s = runMonteCarloSimulation(firm, arbitrageInputs, hedgeFactor, {
      ...options,
      seed,
    });
    return {
      seed,
      meanUsd: s.expectedNetUsd,
      sdUsd: s.sampleStdDevUsd,
      medianUsd: s.medianNetUsd,
      p10Usd: s.p10NetUsd,
      p90Usd: s.p90NetUsd,
      negativeRatePct: s.negativeOutcomeRatePct,
      payoutRatePct: s.payoutSuccessRatePct,
    };
  });

  const means = perSeed.map((p) => p.meanUsd);
  const ci = studentTCi95(means);
  const grandMean = ci?.mean ?? means.reduce((a, b) => a + b, 0) / means.length;
  const seedMeanSd = ci?.sd ?? 0;
  const range = (xs: readonly number[]) => Math.max(...xs) - Math.min(...xs);

  return {
    seeds: [...seeds],
    numRunsPerSeed: options.numRuns ?? 1000,
    numSeeds: seeds.length,
    perSeed,
    grandMeanUsd: grandMean,
    seedMeanSdUsd: seedMeanSd,
    grandCi95LowUsd: ci?.low ?? grandMean,
    grandCi95HighUsd: ci?.high ?? grandMean,
    meanRangeUsd: range(means),
    betweenSeedCvPct:
      Math.abs(grandMean) > 0 ? (seedMeanSd / Math.abs(grandMean)) * 100 : 0,
    medianRangeUsd: range(perSeed.map((p) => p.medianUsd)),
    p10RangeUsd: range(perSeed.map((p) => p.p10Usd)),
    p90RangeUsd: range(perSeed.map((p) => p.p90Usd)),
    negativeRateRangePct: range(perSeed.map((p) => p.negativeRatePct)),
    payoutRateRangePct: range(perSeed.map((p) => p.payoutRatePct)),
  };
}

export interface ConvergencePoint {
  numRuns: number;
  meanUsd: number;
  standardErrorUsd: number;
  /** Largura do IC95 (high − low) — deve cair ~1/√n. */
  ci95WidthUsd: number;
  meanDeltaVsPrevUsd: number | null;
  meanRelDeltaVsPrevPct: number | null;
  meanDeltaVsRefUsd: number;
  p10Usd: number;
  p50Usd: number;
  p90Usd: number;
  p50DeltaVsRefUsd: number;
  negativeRatePct: number;
}

export interface ConvergenceAnalysis {
  sizes: number[];
  referenceSize: number;
  /** SEM da corrida de referência (limiar de estabilidade = 0.5 × este). */
  referenceSemUsd: number;
  points: ConvergencePoint[];
  /**
   * Menor N em que a estimativa é ESTATISTICAMENTE INDISTINGUÍVEL da
   * referência — teste de igualdade de duas médias:
   * |mean_N − mean_ref| ≤ 1.96 · √(SEM_N² + SEM_ref²) — E continua assim
   * em todos os tamanhos maiores. Reflete ausência de viés/drift; a
   * PRECISÃO (largura do IC) é lida em `points[].ci95WidthUsd`.
   */
  stableAtSize: number | null;
}

export function analyzeMonteCarloConvergence(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions,
  sizes: readonly number[],
  referenceSize: number
): ConvergenceAnalysis {
  validateRandomSimulationOptions(options);
  if (!Array.isArray(sizes) || sizes.length < 2) {
    throw new Error('analyzeMonteCarloConvergence: ≥ 2 tamanhos');
  }
  sizes.forEach((size, index) => assertFiniteNumber(`sizes[${index}]`, size, {
    integer: true,
    min: 1,
    max: 10_000,
  }));
  assertFiniteNumber('referenceSize', referenceSize, { integer: true, min: 1, max: 10_000 });
  if (new Set(sizes).size !== sizes.length) {
    throw new Error('analyzeMonteCarloConvergence: tamanhos devem ser distintos');
  }
  const ordered = [...sizes].sort((a, b) => a - b);
  const runAt = (n: number): MonteCarloSummary =>
    runMonteCarloSimulation(firm, arbitrageInputs, hedgeFactor, { ...options, numRuns: n });

  const ref = runAt(referenceSize);
  const refSem = ref.standardErrorUsd;
  const summaries = ordered.map((n) => ({ n, s: runAt(n) }));

  const points: ConvergencePoint[] = summaries.map(({ n, s }, i) => {
    const prev = i > 0 ? summaries[i - 1]!.s : null;
    const deltaPrev = prev ? s.expectedNetUsd - prev.expectedNetUsd : null;
    return {
      numRuns: n,
      meanUsd: s.expectedNetUsd,
      standardErrorUsd: s.standardErrorUsd,
      ci95WidthUsd: s.meanCi95HighUsd - s.meanCi95LowUsd,
      meanDeltaVsPrevUsd: deltaPrev,
      meanRelDeltaVsPrevPct:
        deltaPrev !== null && Math.abs(prev!.expectedNetUsd) > 0
          ? (deltaPrev / Math.abs(prev!.expectedNetUsd)) * 100
          : null,
      meanDeltaVsRefUsd: s.expectedNetUsd - ref.expectedNetUsd,
      p10Usd: s.p10NetUsd,
      p50Usd: s.medianNetUsd,
      p90Usd: s.p90NetUsd,
      p50DeltaVsRefUsd: s.medianNetUsd - ref.medianNetUsd,
      negativeRatePct: s.negativeOutcomeRatePct,
    };
  });

  // Estabilidade (igualdade de médias): |Δ| ≤ 1.96·√(SEM_N² + SEM_ref²)
  // em N e em todos os maiores — o ruído da própria referência entra no
  // limiar (exigir |Δ| ≤ k·SEM_ref isolado compararia contra uma referência
  // ruidosa e falharia mesmo quando as estimativas concordam).
  let stableAtSize: number | null = null;
  for (let i = 0; i < points.length; i++) {
    const tailOk = points.slice(i).every((p) => {
      const threshold = 1.96 * Math.sqrt(p.standardErrorUsd ** 2 + refSem ** 2);
      return Math.abs(p.meanDeltaVsRefUsd) <= threshold;
    });
    if (tailOk) {
      stableAtSize = points[i]!.numRuns;
      break;
    }
  }

  return {
    sizes: [...ordered],
    referenceSize,
    referenceSemUsd: refSem,
    points,
    stableAtSize,
  };
}

export interface ScenarioStats {
  winRatePct: number;
  meanUsd: number;
  sdUsd: number;
  semUsd: number;
  ci95LowUsd: number;
  ci95HighUsd: number;
  medianUsd: number;
  negativeRatePct: number;
  payoutRatePct: number;
}

export interface ScenarioComparisonEntry {
  baselineWinRatePct: number;
  compareWinRatePct: number;
  /** IC95 da diferença (baseline − compare) por Welch (sempre válido). */
  welch: DiffCi95;
  /** IC95 pareado (CRN) — presente só com runSeedStrategy 'per_run'. */
  paired: DiffCi95 | null;
}

export interface ScenarioComparisonAnalysis {
  scenarios: ScenarioStats[];
  comparisons: ScenarioComparisonEntry[];
  runSeedStrategy: 'shared_stream' | 'per_run';
}

/**
 * Compara cenários de win rate com demais premissas constantes.
 * Reporta IC95 por cenário + diferença vs baseline (Welch sempre; pareado
 * quando os runs têm sub-stream comum). NÃO assume ordem das médias — a
 * hipótese é medida, não presumida (R2 §3-E).
 */
export function compareWinRateScenarios(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions,
  winRates: readonly number[]
): ScenarioComparisonAnalysis {
  validateRandomSimulationOptions(options);
  if (!Array.isArray(winRates) || winRates.length < 2) {
    throw new Error('compareWinRateScenarios: ≥ 2 cenários');
  }
  winRates.forEach((winRate, index) => assertFiniteNumber(`winRates[${index}]`, winRate, {
    min: 0,
    max: 100,
  }));
  const strategy = options.runSeedStrategy ?? 'shared_stream';

  const runs = winRates.map((winRatePct) => {
    const s = runMonteCarloSimulation(firm, arbitrageInputs, hedgeFactor, {
      ...options,
      winRatePct,
      collectRunNets: true,
    });
    const nets = s.runNets ?? [];
    // R3.5: invalid first-payout paths are omitted from runNets. Keep their
    // original IDs so a later filtering difference cannot create false pairs.
    const runIds = s.runIds ?? nets.map((_, index) => index);
    return { winRatePct, s, nets, runIds };
  });

  const scenarios: ScenarioStats[] = runs.map(({ winRatePct, s }) => ({
    winRatePct,
    meanUsd: s.expectedNetUsd,
    sdUsd: s.sampleStdDevUsd,
    semUsd: s.standardErrorUsd,
    ci95LowUsd: s.meanCi95LowUsd,
    ci95HighUsd: s.meanCi95HighUsd,
    medianUsd: s.medianNetUsd,
    negativeRatePct: s.negativeOutcomeRatePct,
    payoutRatePct: s.payoutSuccessRatePct,
  }));

  const baseline = runs[0]!;
  const comparisons: ScenarioComparisonEntry[] = runs.slice(1).map((r) => {
    const welch = welchCi95Diff(baseline.nets, r.nets);
    let paired: DiffCi95 | null = null;
    if (strategy === 'per_run') {
      // Align by original run ID, not by the position in two filtered arrays.
      const compareById = new Map(r.runIds.map((id, index) => [id, r.nets[index]]));
      const baselinePaired: number[] = [];
      const comparePaired: number[] = [];
      baseline.runIds.forEach((id, index) => {
        const net = compareById.get(id);
        if (net !== undefined && baseline.nets[index] !== undefined) {
          baselinePaired.push(baseline.nets[index]!);
          comparePaired.push(net);
        }
      });
      paired = pairedCi95Diff(baselinePaired, comparePaired);
    }
    if (!welch) throw new Error('compareWinRateScenarios: amostra insuficiente (< 2 runs)');
    return {
      baselineWinRatePct: baseline.winRatePct,
      compareWinRatePct: r.winRatePct,
      welch,
      paired,
    };
  });

  return { scenarios, comparisons, runSeedStrategy: strategy };
}
