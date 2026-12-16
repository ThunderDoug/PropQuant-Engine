/**
 * R6 · Camada analítica de prontidão de calibração (Workstream B).
 *
 * NÃO altera nenhum parâmetro de produção. Calcula estatísticas descritivas e
 * incerteza sobre datasets importados, tratando contas como unidades de
 * cluster (dias da mesma conta NÃO são iid). O `calibrationGate` REPORTA
 * prontidão — a promoção de status exige aprovação explícita (R3–R5).
 */
import type { AccountDayRecord, DatasetQualityReport, DatasetMeta, DatasetSourceClass } from '../../types/dataset';

/** Referências de amostra R5 preservadas (§3 do relatório R5). */
export const R5_SAMPLE_TARGETS = {
  plusMinus5pp: 114,
  plusMinus3pp: 315,
  plusMinus2pp: 707,
  deffLow: 1.5,
  deffHigh: 2.0,
  /** 92% vs 85% com alvo de confiança 85% — estimativa R5, sujeita a validação. */
  plan92vs85: 325,
  minMonths: 12,
} as const;

export interface FrequencyEstimate {
  n: number;
  positive: number;
  negative: number;
  zero: number;
  posRate: number;
  negRate: number;
  zeroRate: number;
  /** Wilson CI 95% para a taxa positiva. */
  wilsonCi95: [number, number];
}

function wilsonCi(successes: number, n: number, z = 1.959964): [number, number] {
  if (n === 0) return [0, 0];
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export function computeFrequencies(records: readonly AccountDayRecord[]): FrequencyEstimate {
  const usable = records.filter((r) => r.dailyNetPnlUsd !== null);
  const n = usable.length;
  const positive = usable.filter((r) => r.dailyNetPnlUsd! > 0).length;
  const negative = usable.filter((r) => r.dailyNetPnlUsd! < 0).length;
  const zero = n - positive - negative;
  return {
    n,
    positive,
    negative,
    zero,
    posRate: n === 0 ? 0 : positive / n,
    negRate: n === 0 ? 0 : negative / n,
    zeroRate: n === 0 ? 0 : zero / n,
    wilsonCi95: wilsonCi(positive, n),
  };
}

export interface StratumEstimate {
  firmId: string | null;
  planId: string | null;
  freq: FrequencyEstimate;
  periodStart: string | null;
  periodEnd: string | null;
  months: number;
}

function monthsSpan(start: string | null, end: string | null): number {
  if (!start || !end) return 0;
  return (Date.parse(end) - Date.parse(start)) / (86_400_000 * 30.44);
}

export function stratumEstimates(records: readonly AccountDayRecord[]): StratumEstimate[] {
  const groups = new Map<string, AccountDayRecord[]>();
  for (const r of records) {
    const key = `${r.firmId ?? '—'}||${r.planId ?? '—'}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }
  const out: StratumEstimate[] = [];
  for (const arr of groups.values()) {
    const dates = arr.map((r) => r.date).sort();
    out.push({
      firmId: arr[0]?.firmId ?? null,
      planId: arr[0]?.planId ?? null,
      freq: computeFrequencies(arr),
      periodStart: dates[0] ?? null,
      periodEnd: dates[dates.length - 1] ?? null,
      months: monthsSpan(dates[0] ?? null, dates[dates.length - 1] ?? null),
    });
  }
  return out.sort((a, b) => b.freq.n - a.freq.n);
}

/** PRNG determinístico (mulberry32) — bootstrap reprodutível por seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ClusteredBootstrapResult {
  point: number;
  ci95: [number, number];
  iterations: number;
  seed: number;
  /** DEFF = var bootstrap / var iid (p(1-p)/n). >1 ⇒ dependência reduz efetividade. */
  deff: number;
  effectiveN: number;
  rawN: number;
  nAccounts: number;
}

/**
 * Bootstrap de cluster por CONTA: reamostra contas (com substituição) e
 * mantém todos os dias de cada conta sorteada.
 */
export function clusteredBootstrapPositiveRate(
  records: readonly AccountDayRecord[],
  opts: { iterations?: number; seed?: number } = {},
): ClusteredBootstrapResult | null {
  const iterations = opts.iterations ?? 1000;
  const seed = opts.seed ?? 424242;
  const byAccount = new Map<string, number[]>();
  for (const r of records) {
    if (r.dailyNetPnlUsd === null) continue;
    const arr = byAccount.get(r.accountId) ?? [];
    arr.push(r.dailyNetPnlUsd > 0 ? 1 : 0);
    byAccount.set(r.accountId, arr);
  }
  const accounts = [...byAccount.values()];
  const nAccounts = accounts.length;
  const rawN = accounts.reduce((s, a) => s + a.length, 0);
  if (nAccounts < 2 || rawN === 0) return null;

  const all = accounts.flat();
  const point = all.reduce((s, v) => s + v, 0) / all.length;
  const rand = mulberry32(seed);
  const samples: number[] = [];
  for (let it = 0; it < iterations; it++) {
    let sum = 0;
    let count = 0;
    for (let k = 0; k < nAccounts; k++) {
      const acc = accounts[Math.floor(rand() * nAccounts)]!;
      for (const v of acc) {
        sum += v;
        count += 1;
      }
    }
    samples.push(count === 0 ? point : sum / count);
  }
  samples.sort((a, b) => a - b);
  const q = (p: number) => samples[Math.min(samples.length - 1, Math.floor(p * samples.length))]!;
  const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
  const varBoot = samples.reduce((s, v) => s + (v - mean) * (v - mean), 0) / samples.length;
  const varIid = (point * (1 - point)) / rawN;
  const deff = varIid > 0 ? varBoot / varIid : 1;
  return {
    point,
    ci95: [q(0.025), q(0.975)],
    iterations,
    seed,
    deff: Number(deff.toFixed(3)),
    effectiveN: Math.max(1, Math.round(rawN / Math.max(1, deff))),
    rawN,
    nAccounts,
  };
}

export interface StabilityResult {
  earlyRate: number;
  lateRate: number;
  delta: number;
  earlyN: number;
  lateN: number;
  spanMonths: number;
  meetsMinPeriod: boolean;
  /** |Δ| > 5pp sinaliza não-estacionariedade (aviso, não rejeição). */
  unstable: boolean;
}

/** Estabilidade temporal: compara primeira vs segunda metade da janela. */
export function temporalStability(
  records: readonly AccountDayRecord[],
  minMonths: number = R5_SAMPLE_TARGETS.minMonths,
): StabilityResult | null {
  const usable = records
    .filter((r) => r.dailyNetPnlUsd !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (usable.length < 2) return null;
  const mid = usable[Math.floor(usable.length / 2)]!.date;
  const early = usable.filter((r) => r.date < mid);
  const late = usable.filter((r) => r.date >= mid);
  const pos = (arr: AccountDayRecord[]) =>
    arr.length === 0 ? 0 : arr.filter((r) => r.dailyNetPnlUsd! > 0).length / arr.length;
  const earlyRate = pos(early);
  const lateRate = pos(late);
  const start = usable[0]!.date;
  const end = usable[usable.length - 1]!.date;
  const spanMonths = monthsSpan(start, end);
  return {
    earlyRate,
    lateRate,
    delta: lateRate - earlyRate,
    earlyN: early.length,
    lateN: late.length,
    spanMonths: Number(spanMonths.toFixed(1)),
    meetsMinPeriod: spanMonths >= minMonths,
    unstable: Math.abs(lateRate - earlyRate) > 0.05,
  };
}

export interface GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface CalibrationGateInput {
  meta: DatasetMeta;
  report: DatasetQualityReport;
  /** Taxa positiva e bootstrap — quando disponível. */
  freq: FrequencyEstimate;
  clustered: ClusteredBootstrapResult | null;
  stability: StabilityResult | null;
  /** População corresponde ao estimand alvo (ex.: P(dia funded no TP/SL)). */
  populationMatchesEstimand: boolean;
  /** Evidência aprovada explicitamente pelo revisor (nunca automática). */
  evidenceApproved: boolean;
  /** Metodologia de coleta documentada. */
  methodologyDocumented: boolean;
}

export interface CalibrationGateResult {
  /** true SOMENTE se todas as condições passarem — ainda assim não altera produção. */
  readyForCalibration: boolean;
  checks: GateCheck[];
  blockedReasons: string[];
}

/**
 * Gate de calibração (R5 §metodologia + R6 §3). Enquanto qualquer condição
 * falhar, `fundedWinRate = 92%` permanece ilustrativo e inalterado.
 */
export function calibrationGate(input: CalibrationGateInput): CalibrationGateResult {
  const { meta, report, freq, clustered, stability } = input;
  const checks: GateCheck[] = [];

  const validationPassed = report.validation.errors === 0 && report.validation.reviews === 0;
  checks.push({
    id: 'validation',
    label: 'Dataset passa na validação (0 erros, 0 revisões pendentes)',
    passed: validationPassed,
    detail: `erros=${report.validation.errors}, revisões=${report.validation.reviews}, avisos=${report.validation.warnings}`,
  });

  const sourceOk =
    meta.sourceClass === 'official' ||
    meta.sourceClass === 'independently_verified' ||
    (meta.sourceClass === 'user_provided' && input.methodologyDocumented);
  checks.push({
    id: 'source',
    label: 'Fonte e metodologia de coleta documentadas',
    passed: sourceOk && (meta.sourceClass === 'synthetic_test' ? false : true) && input.methodologyDocumented,
    detail: `sourceClass=${meta.sourceClass}, methodology=${input.methodologyDocumented ? 'documentada' : 'AUSENTE'}`,
  });

  checks.push({
    id: 'population',
    label: 'População corresponde ao estimand pretendido',
    passed: input.populationMatchesEstimand,
    detail: input.populationMatchesEstimand
      ? 'declarado pelo revisor'
      : 'não declarado — populações distintas (ex.: eval × funded) não podem ser trocadas',
  });

  const failedIncluded = !report.survivorship.suspect && report.statusCounts.failed > 0;
  checks.push({
    id: 'failed_accounts',
    label: 'Contas falhas incluídas (sem viés de sobrevivência)',
    passed: failedIncluded,
    detail: report.survivorship.suspect
      ? (report.survivorship.reason ?? 'suspeita de sobrevivência')
      : `contas falhas=${report.statusCounts.failed}, desconhecidas=${report.statusCounts.unknown}`,
  });

  const minN = R5_SAMPLE_TARGETS.plusMinus3pp;
  const effectiveN = clustered?.effectiveN ?? freq.n;
  const sampleOk = freq.n >= R5_SAMPLE_TARGETS.plusMinus5pp && effectiveN >= minN;
  checks.push({
    id: 'sample_size',
    label: `Tamanho amostral (raw ≥ ${R5_SAMPLE_TARGETS.plusMinus5pp}, efetivo ≥ ${minN} p/ ±3pp)`,
    passed: sampleOk,
    detail: `raw=${freq.n}, efetivo=${effectiveN}${clustered ? ` (DEFF ${clustered.deff})` : ' (sem cluster: DEFF assumido 1)'}`,
  });

  const periodOk = stability?.meetsMinPeriod ?? false;
  checks.push({
    id: 'period',
    label: `Período ≥ ${R5_SAMPLE_TARGETS.minMonths} meses`,
    passed: periodOk,
    detail: stability ? `${stability.spanMonths} meses` : 'sem período calculável',
  });

  checks.push({
    id: 'uncertainty',
    label: 'Incerteza quantificada (IC95 + cluster bootstrap)',
    passed: clustered !== null && freq.n > 0,
    detail: clustered
      ? `IC95 [${(clustered.ci95[0] * 100).toFixed(1)}%, ${(clustered.ci95[1] * 100).toFixed(1)}%]`
      : 'bootstrap indisponível (<2 contas)',
  });

  checks.push({
    id: 'reproducible',
    label: 'Reprodutível (fingerprint + versão do dataset)',
    passed: Boolean(report.fingerprint) && Boolean(meta.version),
    detail: `fingerprint=${report.fingerprint.slice(0, 12)}…, version=${meta.version || 'AUSENTE'}`,
  });

  checks.push({
    id: 'approval',
    label: 'Status de evidência aprovado explicitamente',
    passed: input.evidenceApproved && meta.sourceClass !== 'synthetic_test',
    detail: input.evidenceApproved ? 'aprovado' : 'NÃO aprovado (nunca automático)',
  });

  const blockedReasons = checks.filter((c) => !c.passed).map((c) => `${c.label} — ${c.detail}`);
  return { readyForCalibration: blockedReasons.length === 0, checks, blockedReasons };
}

/** Classificação de evidência para exibição (R5 §A.4). */
export function describeSourceClass(sourceClass: DatasetSourceClass): string {
  switch (sourceClass) {
    case 'official':
      return 'Fonte oficial (firmante)';
    case 'independently_verified':
      return 'Dataset verificado independentemente';
    case 'user_provided':
      return 'Fornecido pelo usuário (não é evidência empírica aprovada)';
    case 'secondary_research':
      return 'Pesquisa secundária';
    case 'synthetic_test':
      return 'SINTÉTICO/TESTE — nunca é evidência empírica';
  }
}
