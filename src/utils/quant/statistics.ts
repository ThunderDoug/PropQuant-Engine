/**
 * R2 · Utilitários estatísticos puros (sem DOM, sem estado).
 *
 * Single source of truth para incerteza/dispersão do Monte Carlo — nada é
 * recalculado em duplicidade na UI/IA. Todos os métodos documentam suas
 * premissas (R2 §4): aproximações normais NÃO são aplicadas às cegas.
 *
 * Convenções:
 * - variância amostral com ddof = 1 (n − 1);
 * - quantis com interpolação linear tipo-7 (R default) — mesma função que o
 *   aggregate do Monte Carlo já usava;
 * - IC95 da média: Student-t (assintótico justificado por n ≥ 100 no MC;
 *   caudas pesadas são cruzadas contra bootstrap percentil nos testes);
 * - comparações: Welch (amostras independentes) e pareadas (CRN).
 */

/** Interpolação linear tipo-7 sobre uma amostra JÁ ordenada. */
export function quantile(sortedAscending: readonly number[], q: number): number {
  if (sortedAscending.length === 0) return 0;
  const pos = (sortedAscending.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedAscending[base + 1] !== undefined) {
    return sortedAscending[base]! + rest * (sortedAscending[base + 1]! - sortedAscending[base]!);
  }
  return sortedAscending[base]!;
}

export function sampleMean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Variância amostral (ddof = 1). n < 2 → 0. */
export function sampleVariance(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = sampleMean(values);
  let ss = 0;
  for (const v of values) {
    const d = v - mean;
    ss += d * d;
  }
  return ss / (n - 1);
}

export function sampleStdDev(values: readonly number[]): number {
  return Math.sqrt(sampleVariance(values));
}

/** Erro padrão da média = s / √n (amostras i.i.d. — runs do MC). */
export function standardError(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  return sampleStdDev(values) / Math.sqrt(n);
}

/**
 * Crítico t de Student para IC95 (alfa/2 = 0.025).
 * Tabela exata p/ df 1–40; expansão assintótica de Cornish-Fisher p/ df > 40
 * (erro < 1e-4 frente à tabela em df = 40).
 */
export function studentTCritical975(df: number): number {
  if (!Number.isFinite(df) || df < 1) return Number.NaN;
  const table = [
    12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.306, 2.2622, 2.2281,
    2.201, 2.1788, 2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.093, 2.086,
    2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484, 2.0452, 2.0423,
    2.0395, 2.0369, 2.0345, 2.0322, 2.0301, 2.0281, 2.0262, 2.0244, 2.0227, 2.0211,
  ];
  const idx = Math.round(df) - 1;
  if (idx >= 0 && idx < table.length) return table[idx]!;
  // z = Φ⁻¹(0.975); expansão em potências de 1/df.
  const z = 1.959963984540054;
  const v = df;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  return (
    z +
    (z3 + z) / (4 * v) +
    (5 * z5 + 16 * z3 + 3 * z) / (96 * v * v) +
    (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * v * v * v)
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

/**
 * IC95 da média por Student-t: mean ± t(0.975, n−1) · s/√n.
 *
 * PREMISSAS: amostra i.i.d. (runs independentes do MC), variância finita,
 * n suficiente para o Teorema Central do Limite suavizar a assimetria.
 * n < 2 → null (não há dispersão a estimar). Para caudas pesadas o teste
 * R2 cruza contra `bootstrapCi95` — se discordarem, isso é reportado.
 */
export function studentTCi95(values: readonly number[]): MeanCi95 | null {
  const n = values.length;
  if (n < 2) return null;
  const mean = sampleMean(values);
  const sd = sampleStdDev(values);
  const sem = sd / Math.sqrt(n);
  const df = n - 1;
  const tCrit = studentTCritical975(df);
  return {
    mean,
    sd,
    sem,
    n,
    df,
    tCritical: tCrit,
    low: mean - tCrit * sem,
    high: mean + tCrit * sem,
  };
}

export interface BootstrapCi95 {
  low: number;
  high: number;
  resamples: number;
  seed: number;
}

/**
 * IC95 percentil bootstrap da MÉDIA (B reamostras com reposição).
 * Determinístico via seed — serve de validação independente do IC t.
 * Custo O(B·n): usar B ≈ 1000 (testes/relatório), não em loop de UI.
 */
export function bootstrapCi95(
  values: readonly number[],
  options: { resamples?: number; seed?: number } = {}
): BootstrapCi95 | null {
  const n = values.length;
  if (n < 2) return null;
  const resamples = Math.max(100, Math.round(options.resamples ?? 1000));
  const seed = (options.seed ?? 424242) >>> 0 || 1;
  // Mulberry32 local (mesmo algoritmo do motor, sem importar ciclo).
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
      sum += values[Math.floor(next() * n)]!;
    }
    means[b] = sum / n;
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
  /** mean(a) − mean(b). */
  diff: number;
  low: number;
  high: number;
  /** Graus de liberdade Welch–Satterthwaite (≈ n₁+n₂−2 quando variâncias iguais). */
  df: number;
  method: 'welch' | 'paired';
  /** Variação da diferença usada (útil para medir ganho de CRN). */
  varianceOfDiff: number;
}

/**
 * IC95 da diferença de médias com amostras INDEPENDENTES (Welch):
 * (m₁−m₂) ± t · √(s₁²/n₁ + s₂²/n₂), df de Welch–Satterthwaite.
 * Não assume variâncias iguais (win rates diferentes têm disp. diferentes).
 */
export function welchCi95Diff(a: readonly number[], b: readonly number[]): DiffCi95 | null {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return null;
  const m1 = sampleMean(a);
  const m2 = sampleMean(b);
  const v1 = sampleVariance(a) / n1;
  const v2 = sampleVariance(b) / n2;
  const se = Math.sqrt(v1 + v2);
  const df =
    v1 + v2 > 0 ? (v1 + v2) * (v1 + v2) / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1)) : 1;
  const tCrit = studentTCritical975(Math.max(1, df));
  return {
    diff: m1 - m2,
    low: m1 - m2 - tCrit * se,
    high: m1 - m2 + tCrit * se,
    df,
    method: 'welch',
    varianceOfDiff: se * se,
  };
}

/**
 * IC95 da diferença de médias PAREADA (pares independentes entre si;
 * dependência dentro do par arbitrária — o CRN só reduz a variação).
 * dᵢ = aᵢ − bᵢ; mean(d) ± t(n−1) · sd(d)/√n.
 */
export function pairedCi95Diff(a: readonly number[], b: readonly number[]): DiffCi95 | null {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const diffs = new Array<number>(n);
  for (let i = 0; i < n; i++) diffs[i] = a[i]! - b[i]!;
  const mean = sampleMean(diffs);
  const variance = sampleVariance(diffs);
  const se2 = variance / n;
  const se = Math.sqrt(se2);
  const tCrit = studentTCritical975(n - 1);
  return {
    diff: mean,
    low: mean - tCrit * se,
    high: mean + tCrit * se,
    df: n - 1,
    method: 'paired',
    // SEMPRE a variância da DIFERENÇA DE MÉDIAS (se²) — mesma escala do
    // Welch, permitindo medir o ganho de CRN diretamente (welch.se²/pareado.se²).
    varianceOfDiff: se2,
  };
}
