import { assertFiniteNumber, assertFiniteResult, assertSeed, MAX_BOOTSTRAP_RESAMPLES } from './validation.ts';
import { QuantInputValidationError } from './errors.ts';

function assertSample(values: unknown, field: string): readonly number[] {
  if (!Array.isArray(values)) {
    throw new QuantInputValidationError(field, 'must be an array of finite numbers', values);
  }
  values.forEach((value, index) => assertFiniteNumber(`${field}[${index}]`, value));
  return values as readonly number[];
}

/** Interpolação linear tipo-7 sobre uma amostra JÁ ordenada. */
export function quantile(sortedAscending: readonly number[], q: number): number {
  const values = assertSample(sortedAscending, 'sortedAscending');
  assertFiniteNumber('q', q, { min: 0, max: 1 });
  // Preserve the historical empty-sample sentinel for legacy aggregation
  // callers. Invalid values and invalid probabilities never reach it.
  if (values.length === 0) return 0;
  const pos = (values.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const result = values[base + 1] !== undefined
    ? values[base]! + rest * (values[base + 1]! - values[base]!)
    : values[base]!;
  return assertFiniteResult('quantile', result);
}

export function sampleMean(values: readonly number[]): number {
  const sample = assertSample(values, 'values');
  if (sample.length === 0) return 0;
  let sum = 0;
  for (const value of sample) {
    sum += value;
    assertFiniteResult('sampleMean.sum', sum);
  }
  return assertFiniteResult('sampleMean', sum / sample.length);
}

/** Variância amostral (ddof = 1). n < 2 → 0. */
export function sampleVariance(values: readonly number[]): number {
  const sample = assertSample(values, 'values');
  const n = sample.length;
  if (n < 2) return 0;
  const mean = sampleMean(sample);
  let ss = 0;
  for (const value of sample) {
    const d = value - mean;
    ss += d * d;
    assertFiniteResult('sampleVariance.sumOfSquares', ss);
  }
  return assertFiniteResult('sampleVariance', ss / (n - 1));
}

export function sampleStdDev(values: readonly number[]): number {
  return assertFiniteResult('sampleStdDev', Math.sqrt(sampleVariance(values)));
}

/** Erro padrão da média = s / √n (amostras i.i.d. — runs do MC). */
export function standardError(values: readonly number[]): number {
  const sample = assertSample(values, 'values');
  const n = sample.length;
  if (n < 2) return 0;
  return assertFiniteResult('standardError', sampleStdDev(sample) / Math.sqrt(n));
}

/**
 * Crítico t de Student para IC95 (alfa/2 = 0.025).
 * Tabela exata p/ df 1–40; expansão assintótica de Cornish-Fisher p/ df > 40
 * (erro < 1e-4 frente à tabela em df = 40). Welch df may be fractional; the
 * existing table lookup convention is retained.
 */
export function studentTCritical975(df: number): number {
  assertFiniteNumber('df', df, { min: 1 });
  const table = [
    12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.306, 2.2622, 2.2281,
    2.201, 2.1788, 2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.093, 2.086,
    2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484, 2.0452, 2.0423,
    2.0395, 2.0369, 2.0345, 2.0322, 2.0301, 2.0281, 2.0262, 2.0244, 2.0227, 2.0211,
  ];
  const idx = Math.round(df) - 1;
  if (idx >= 0 && idx < table.length) return table[idx]!;
  const z = 1.959963984540054;
  const v = df;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  return assertFiniteResult(
    'studentTCritical975',
    z +
      (z3 + z) / (4 * v) +
      (5 * z5 + 16 * z3 + 3 * z) / (96 * v * v) +
      (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * v * v * v),
  );
}

export interface MeanCi95 {
  mean: number;
  sd: number;
  sem: number;
  n: number;
  df: number;
  /** Crítico t usado (transparência do método). */
  tCritical: number;
  low: number;
  high: number;
}

/** IC95 da média por Student-t; n < 2 → null (insufficient sample, not invalid data). */
export function studentTCi95(values: readonly number[]): MeanCi95 | null {
  const sample = assertSample(values, 'values');
  const n = sample.length;
  if (n < 2) return null;
  const mean = sampleMean(sample);
  const sd = sampleStdDev(sample);
  const sem = assertFiniteResult('studentTCi95.sem', sd / Math.sqrt(n));
  const df = n - 1;
  const tCrit = studentTCritical975(df);
  const result = {
    mean,
    sd,
    sem,
    n,
    df,
    tCritical: tCrit,
    low: assertFiniteResult('studentTCi95.low', mean - tCrit * sem),
    high: assertFiniteResult('studentTCi95.high', mean + tCrit * sem),
  };
  return result;
}

export interface BootstrapCi95 {
  low: number;
  high: number;
  resamples: number;
  seed: number;
}

/** IC95 percentil bootstrap da MÉDIA (B reamostras com reposição). */
export function bootstrapCi95(
  values: readonly number[],
  options: { resamples?: number; seed?: number } = {},
): BootstrapCi95 | null {
  const sample = assertSample(values, 'values');
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new QuantInputValidationError('options', 'must be an object', options);
  }
  const resamples = options.resamples === undefined
    ? 1000
    : assertFiniteNumber('options.resamples', options.resamples, {
        integer: true,
        min: 1,
        max: MAX_BOOTSTRAP_RESAMPLES,
      });
  const seed = options.seed === undefined
    ? 424242
    : assertSeed('options.seed', options.seed);
  const n = sample.length;
  if (n < 2) return null;

  // Mulberry32 local (same algorithm as the engine). Zero is a valid state;
  // unlike the old `>>> 0 || 1`, it is not silently replaced.
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const means = new Array<number>(resamples);
  for (let b = 0; b < resamples; b++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += sample[Math.floor(next() * n)]!;
      assertFiniteResult('bootstrapCi95.sum', sum);
    }
    means[b] = assertFiniteResult('bootstrapCi95.mean', sum / n);
  }
  means.sort((a, b) => a - b);
  return {
    low: quantile(means, 0.025),
    high: quantile(means, 0.975),
    resamples,
    seed,
  };
}

export interface DiffCi95 {
  diff: number;
  low: number;
  high: number;
  df: number;
  method: 'welch' | 'paired';
  varianceOfDiff: number;
}

export function welchCi95Diff(a: readonly number[], b: readonly number[]): DiffCi95 | null {
  const left = assertSample(a, 'a');
  const right = assertSample(b, 'b');
  const n1 = left.length;
  const n2 = right.length;
  if (n1 < 2 || n2 < 2) return null;
  const m1 = sampleMean(left);
  const m2 = sampleMean(right);
  const v1 = sampleVariance(left) / n1;
  const v2 = sampleVariance(right) / n2;
  const se = assertFiniteResult('welchCi95Diff.standardError', Math.sqrt(v1 + v2));
  const df = v1 + v2 > 0
    ? (v1 + v2) * (v1 + v2) / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1))
    : 1;
  assertFiniteResult('welchCi95Diff.df', df);
  const tCrit = studentTCritical975(Math.max(1, df));
  const diff = m1 - m2;
  return {
    diff: assertFiniteResult('welchCi95Diff.diff', diff),
    low: assertFiniteResult('welchCi95Diff.low', diff - tCrit * se),
    high: assertFiniteResult('welchCi95Diff.high', diff + tCrit * se),
    df,
    method: 'welch',
    varianceOfDiff: assertFiniteResult('welchCi95Diff.varianceOfDiff', se * se),
  };
}

export function pairedCi95Diff(a: readonly number[], b: readonly number[]): DiffCi95 | null {
  const left = assertSample(a, 'a');
  const right = assertSample(b, 'b');
  const n = Math.min(left.length, right.length);
  // Keep the established insufficient-sample null result, including the
  // legacy one-element/mismatched-length fixture.
  if (n < 2) return null;
  if (left.length !== right.length) {
    throw new QuantInputValidationError('pairedCi95Diff', 'paired samples must have equal lengths', {
      a: left.length,
      b: right.length,
    });
  }
  const diffs = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    diffs[i] = assertFiniteResult(`pairedCi95Diff.difference[${i}]`, left[i]! - right[i]!);
  }
  const mean = sampleMean(diffs);
  const variance = sampleVariance(diffs);
  const se2 = assertFiniteResult('pairedCi95Diff.varianceOfDiff', variance / n);
  const se = assertFiniteResult('pairedCi95Diff.standardError', Math.sqrt(se2));
  const tCrit = studentTCritical975(n - 1);
  return {
    diff: assertFiniteResult('pairedCi95Diff.diff', mean),
    low: assertFiniteResult('pairedCi95Diff.low', mean - tCrit * se),
    high: assertFiniteResult('pairedCi95Diff.high', mean + tCrit * se),
    df: n - 1,
    method: 'paired',
    varianceOfDiff: se2,
  };
}
