/**
 * R3.8 · Confiabilidade estatística e intervalos de confiança.
 *
 * PROBLEMA (baseline): as probabilidades do Monte Carlo eram publicadas como
 * pontos exatos (`43,3%`) sem n e sem intervalo; o único IC monetário do
 * headline era exibido em centavos (precisão que o n não sustenta); o IC da
 * sobrevivência de portfólio usava Wald (`p ± 1,96·√(p(1−p)/n)`), que colapsa
 * em `[0,0]`/`[1,1]` quando não há falhas — cobertura empírica ~36/40 sob
 * nominal 95% nos casos de fronteira.
 *
 * CONTRATO DESTE MÓDULO:
 * - probabilidades usam intervalo **binomial exato (Clopper–Pearson)**, que é
 *   definido em 0/n e n/n e nunca é mais estreito que o nominal;
 *   Wilson é oferecido para comparação e Wald só para documentar o defeito;
 * - médias usam **Student-t sobre a média amostral** (nunca intervalo de
 *   proporção) e recusam-se a existir com n < 2;
 * - cada estimativa declara estimando (estimand), população, denominador,
 *   n, nível e método — e é MARCADA quando não há intervalo defensável;
 * - precisão publicada é limitada pela largura do intervalo (nada de centavos
 *   quando o semi-intervalo é de milhares de dólares);
 * - nenhum intervalo aqui é intervalo de predição, e nada disso altera
 *   probabilidades, premissas de trading, contabilidade de caixa ou desfechos.
 */
import type { MonteCarloSummary, PropFirmPreset } from '../../types/quant.ts';
import type { PortfolioSurvivalSummary } from '../portfolioSurvivalEngine';

/** Nível de confiança único e declarado do produto. */
export const CONFIDENCE_LEVEL = 0.95;
/** z para 95% (usado por Wilson) — valor publicado padrão. */
const Z_95 = 1.959963984540054;

export type IntervalMethod = 'clopper_pearson' | 'wilson' | 'student_t' | 'wald_naive';

export interface Interval {
  lower: number;
  upper: number;
  level: number;
  method: IntervalMethod;
}

// ---------------------------------------------------------------------------
// Beta incompleta (base do Clopper–Pearson)
// ---------------------------------------------------------------------------

function logGamma(x: number): number {
  // Lanczos (g = 7, n = 9) — precisão ~1e-13 no domínio usado aqui.
  const cof = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let a = cof[0]!;
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += cof[i]! / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Fração continuada de Lentz para a beta incompleta (Numerical Recipes). */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const tiny = 1e-30;
  const maxIter = 500;
  const eps = 1e-15;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

/** Beta incompleta regularizada I_x(a, b). */
export function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnFront = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const front = Math.exp(lnFront);
  if (x < (a + 1) / (a + b + 2)) return (front * betaContinuedFraction(a, b, x)) / a;
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Quantil da Beta(a, b) por bisseção monotônica (tolerância 1e-12). */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (regularizedIncompleteBeta(a, b, mid) < p) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-12) break;
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------------------------------
// Intervalos de proporção
// ---------------------------------------------------------------------------

function assertCounts(successes: number, n: number): void {
  if (!Number.isInteger(successes) || !Number.isInteger(n)) {
    throw new Error(`Clopper–Pearson exige contagens inteiras (recebido ${successes}/${n})`);
  }
  if (n < 0 || successes < 0 || successes > n) {
    throw new Error(`Contagem inválida: ${successes} sucessos em ${n} tentativas`);
  }
}

/**
 * Intervalo binomial EXATO (Clopper–Pearson). Definido também em 0 sucessos
 * (`[0, 1 − (α/2)^(1/n)]`) e em n sucessos (`[(α/2)^(1/n), 1]`) — os dois casos
 * em que Wald devolve um ponto e finge certeza.
 */
export function clopperPearsonInterval(
  successes: number,
  n: number,
  level = CONFIDENCE_LEVEL
): Interval {
  assertCounts(successes, n);
  if (n === 0) return { lower: 0, upper: 1, level, method: 'clopper_pearson' };
  const alpha = 1 - level;
  const lower = successes === 0 ? 0 : betaQuantile(alpha / 2, successes, n - successes + 1);
  const upper = successes === n ? 1 : betaQuantile(1 - alpha / 2, successes + 1, n - successes);
  return { lower: Math.max(0, lower), upper: Math.min(1, upper), level, method: 'clopper_pearson' };
}

/** Intervalo escore de Wilson — mais estreito que o exato, não colapsa em 0/n. */
export function wilsonInterval(successes: number, n: number, level = CONFIDENCE_LEVEL): Interval {
  assertCounts(successes, n);
  if (n === 0) return { lower: 0, upper: 1, level, method: 'wilson' };
  const z = level === CONFIDENCE_LEVEL ? Z_95 : inverseNormal((1 + level) / 2);
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    lower: Math.max(0, center - half),
    upper: Math.min(1, center + half),
    level,
    method: 'wilson',
  };
}

/**
 * Wald (`p ± z·√(p(1−p)/n)`) — mantido SÓ para documentar/testar o defeito:
 * em 0/n e n/n o intervalo degenera em `[0,0]`/`[1,1]` e a cobertura cai bem
 * abaixo do nominal. Nunca é usado para publicar uma probabilidade.
 */
export function waldInterval(successes: number, n: number, level = CONFIDENCE_LEVEL): Interval {
  assertCounts(successes, n);
  if (n === 0) return { lower: 0, upper: 1, level, method: 'wald_naive' };
  const z = level === CONFIDENCE_LEVEL ? Z_95 : inverseNormal((1 + level) / 2);
  const p = successes / n;
  const half = z * Math.sqrt((p * (1 - p)) / n);
  return {
    lower: Math.max(0, p - half),
    upper: Math.min(1, p + half),
    level,
    method: 'wald_naive',
  };
}

/** Inversa da normal padrão (Acklam, precisão ~1e-9) — só para níveis ≠ 95%. */
function inverseNormal(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

// ---------------------------------------------------------------------------
// Relatório
// ---------------------------------------------------------------------------

export interface StatisticalRow {
  id: string;
  /** O que é medido, em uma linha. */
  label: string;
  kind: 'proportion' | 'mean';
  /** Estimando: a quantidade da população que o número estima. */
  estimand: string;
  /** População e denominador (quem entra na conta). */
  population: string;
  /** n usado pelo intervalo. */
  n: number;
  /** Contagens (proporções) — ausente em médias. */
  successes?: number;
  /** Ponto estimado na unidade do rótulo (fração 0–1 ou USD). */
  point: number;
  interval?: Interval;
  /** Motivo pelo qual NÃO existe intervalo defensável para esta linha. */
  unsupportedReason?: string;
  /** Ressalvas específicas (dependência, variância zero, censura…). */
  notes?: string[];
  /** Precisão que pode ser publicada para este número. */
  precision: 'centavos' | 'dólar' | 'dezena' | 'centena' | 'ponto_percentual';
}

export interface StatisticalReport {
  level: number;
  totalRuns: number;
  rows: StatisticalRow[];
  /** Regra explícita para misturar caminhos terminados/incompletos/inválidos. */
  pathAccounting: PathAccounting;
  /** Avisos transversais (ex.: dependência entre runs). */
  caveats: string[];
}

export interface PathAccounting {
  total: number;
  terminatedByStop: number;
  terminatedByPayout: number;
  atHorizon: number;
  incomplete: number;
  /** Caminhos com entrada inválida: impossíveis por R3.7 (fail-closed). */
  invalid: number;
  sumMatchesTotal: boolean;
  rule: string;
}

const PCT = (x: number) => `${(x * 100).toFixed(1)}%`;

function proportionRow(opts: {
  id: string;
  label: string;
  estimand: string;
  population: string;
  successes: number;
  n: number;
  notes?: string[];
}): StatisticalRow {
  const { successes, n } = opts;
  if (n <= 0) {
    return {
      id: opts.id,
      label: opts.label,
      kind: 'proportion',
      estimand: opts.estimand,
      population: opts.population,
      n,
      point: 0,
      unsupportedReason: 'sem denominador (nenhum caminho na população)',
      notes: opts.notes,
      precision: 'ponto_percentual',
    };
  }
  // Resumo inconsistente não derruba a UI nem gera IC: a linha é marcada.
  if (!Number.isInteger(successes) || successes < 0 || successes > n) {
    return {
      id: opts.id,
      label: opts.label,
      kind: 'proportion',
      estimand: opts.estimand,
      population: opts.population,
      n,
      successes,
      point: n > 0 ? successes / n : 0,
      unsupportedReason: `contagem inconsistente com o denominador (${successes} sucessos em ${n} tentativas): intervalo suprimido`,
      notes: opts.notes,
      precision: 'ponto_percentual',
    };
  }
  return {
    id: opts.id,
    label: opts.label,
    kind: 'proportion',
    estimand: opts.estimand,
    population: opts.population,
    n,
    successes,
    point: successes / n,
    interval: clopperPearsonInterval(successes, n),
    notes: opts.notes,
    precision: 'ponto_percentual',
  };
}

/**
 * Regra explícita de mistura de caminhos — a mesma população entra em
 * numerador, denominador, média e intervalo; nada é excluído sem rótulo.
 */
export function monteCarloPathAccounting(summary: MonteCarloSummary): PathAccounting {
  const terminatedByStop = summary.stopInEvalCount + summary.stopInFundedCount;
  const terminatedByPayout = 0; // o encerramento por saque é contado dentro de stopInFunded
  const atHorizon = summary.completedAtHorizonCount;
  const incomplete = summary.incompleteCount;
  const total = summary.numRuns;
  const sum = terminatedByStop + atHorizon + incomplete;
  return {
    total,
    terminatedByStop,
    terminatedByPayout,
    atHorizon,
    incomplete,
    invalid: 0,
    sumMatchesTotal: sum === total,
    rule:
      'todos os runs entram no denominador das probabilidades; a média/percentis usam a população divulgada ' +
      '(terminal_only em lifecycle; all_runs em first_payout, com censurados pelo valor interim). ' +
      'Caminhos com entrada inválida não existem: R3.7 bloqueia a simulação inteira.',
  };
}

export function buildMonteCarloStatisticalReport(summary: MonteCarloSummary): StatisticalReport {
  const n = summary.numRuns;
  const rows: StatisticalRow[] = [];

  rows.push(
    proportionRow({
      id: 'payout_first',
      label: 'Probabilidade de 1º payout (≥1 recebimento)',
      estimand: 'P(≥1 receipt de saque até o fim da jornada)',
      population: `todos os ${n} runs (denominador = runs, não eventos)`,
      successes: summary.payoutCount,
      n,
      notes: ['R3.5: sucesso ≡ ≥1 recebimento no ledger; elegibilidade sem recebimento não conta'],
    })
  );
  rows.push(
    proportionRow({
      id: 'payout_any',
      label: 'Probabilidade de qualquer payout',
      estimand: 'P(run com ≥1 payout creditado)',
      population: `todos os ${n} runs`,
      successes: summary.payoutCount,
      n,
      notes: [
        summary.journeyMode === 'first_payout'
          ? 'em first_payout o run encerra no 1º receipt: idêntico a payout_first por construção'
          : 'em lifecycle equivale a "≥1 payout na jornada" (o run continua após o saque)',
      ],
    })
  );
  rows.push(
    proportionRow({
      id: 'eval_pass',
      label: 'Probabilidade de passar a avaliação',
      estimand: 'P(aprovação na fase de avaliação)',
      population: `todos os ${n} runs`,
      successes: n - summary.stopInEvalCount,
      n,
    })
  );
  rows.push(
    proportionRow({
      id: 'stop_out',
      label: 'Probabilidade de stop (avaliação ou funded)',
      estimand: 'P(run encerrado por violação de regra)',
      population: `todos os ${n} runs`,
      successes: summary.stopInEvalCount + summary.stopInFundedCount,
      n,
      notes: ['inclui encerramentos causados pelo próprio saque (ver closed_by_payout)'],
    })
  );
  if (summary.closedByPayoutCount > 0) {
    rows.push(
      proportionRow({
        id: 'closed_by_payout',
        label: 'Contas encerradas pelo próprio saque',
        estimand: 'P(encerrado por saque | run)',
        population: `todos os ${n} runs; entre os ${summary.stopInFundedCount} stops na funded a fração é ${PCT(
          summary.stopInFundedCount > 0 ? summary.closedByPayoutCount / summary.stopInFundedCount : 0
        )}`,
        successes: summary.closedByPayoutCount,
        n,
      })
    );
  }
  if (summary.openAtHorizonCount !== undefined) {
    // R3.9 · conta aberta no horizonte: caixa realizado, valor terminal zero.
    rows.push(
      proportionRow({
        id: 'open_at_horizon',
        label: 'Contas ainda ABERTAS no horizonte (valor terminal zero)',
        estimand: 'P(run termina com a conta aberta)',
        population: `todos os ${n} runs`,
        successes: summary.openAtHorizonCount,
        n,
        notes: [
          'o caixa desses runs é apenas o realizado; nenhum valor de liquidação/continuação é atribuído',
          summary.openFundedAtHorizonCount !== undefined
            ? `${summary.openFundedAtHorizonCount} já estavam na funded · equity de trading médio ${(
                summary.avgOpenAccountTradingEquityUsd ?? 0
              ).toFixed(2)} (informativo)`
            : 'contagem por fase não registrada (resultado anterior a R3.9)',
        ],
      })
    );
  }
  if (summary.journeyMode === 'lifecycle') {
    rows.push(
      proportionRow({
        id: 'at_horizon',
        label: 'Jornada concluída no horizonte',
        estimand: 'P(run chega ao horizonte sem stop)',
        population: `todos os ${n} runs · horizonte ${summary.horizonDays}d`,
        successes: summary.completedAtHorizonCount,
        n,
      })
    );
  }
  for (const [id, label, point] of [
    ['negative_outcome', 'Resultado < $0', summary.negativeOutcomeRatePct],
    ['zero_outcome', 'Resultado = $0', summary.zeroOutcomeRatePct],
    ['positive_outcome', 'Resultado > $0', summary.positiveOutcomeRatePct],
  ] as const) {
    const successes = Math.round((point / 100) * summary.statSampleSize);
    rows.push(
      proportionRow({
        id,
        label,
        estimand: `P(líquido da jornada ${label.toLowerCase()})`,
        population: `população estatística: ${summary.statSampleSize} de ${n} runs (${summary.statPopulation})`,
        successes,
        n: summary.statSampleSize,
      })
    );
  }

  // Média do caixa consolidado — Student-t sobre a média amostral.
  const meanHalfWidth = (summary.meanCi95HighUsd - summary.meanCi95LowUsd) / 2;
  const meanRow: StatisticalRow = {
    id: 'mean_net_cash',
    label:
      summary.realizedCashIsHorizonBounded === true
        ? 'Caixa líquido REALIZADO até o horizonte (média)'
        : 'Caixa líquido consolidado por jornada (média)',
    kind: 'mean',
    estimand: 'E[caixa líquido consolidado de UMA jornada]',
    population: `${summary.statSampleSize} de ${n} runs (${summary.statPopulation})`,
    n: summary.statSampleSize,
    point: summary.expectedNetUsd,
    interval:
      summary.statSampleSize >= 2
        ? {
            lower: summary.meanCi95LowUsd,
            upper: summary.meanCi95HighUsd,
            level: CONFIDENCE_LEVEL,
            method: 'student_t',
          }
        : undefined,
    unsupportedReason:
      summary.statSampleSize >= 2 ? undefined : 'n < 2: nenhuma variância amostral estimável',
    notes: [
      `SEM ${summary.standardErrorUsd.toFixed(2)} · desvio amostral ${summary.sampleStdDevUsd.toFixed(2)}`,
      meanHalfWidth > Math.abs(summary.expectedNetUsd)
        ? 'semi-intervalo maior que a própria média: o sinal do resultado não está resolvido'
        : 'semi-intervalo menor que a média em módulo',
    ],
    precision: precisionForHalfWidth(meanHalfWidth),
  };
  if (summary.sampleStdDevUsd === 0 && summary.statSampleSize >= 2) {
    meanRow.notes!.push('variância amostral zero: intervalo degenerado no ponto (cenário determinístico)');
  }
  rows.push(meanRow);

  // Média condicional no 1º payout.
  rows.push({
    id: 'mean_at_first_payout',
    label: 'Caixa líquido no 1º payout (média condicional)',
    kind: 'mean',
    estimand: 'E[caixa no 1º saque | ≥1 saque]',
    population: `${summary.payoutCount} runs com ≥1 recebimento`,
    n: summary.payoutCount,
    point: summary.avgNetAtFirstPayoutUsd ?? 0,
    unsupportedReason:
      summary.payoutCount < 2
        ? 'menos de 2 runs com saque: nenhuma variância condicional estimável'
        : 'desvio condicional não exposto pelo resumo do motor — média condicional publicada sem IC',
    precision: 'dólar',
    notes: ['nunca substitui o caixa da jornada: é uma média condicional'],
  });

  // Métricas de contagem/tempo sem dispersão no resumo → não têm IC defensável.
  rows.push({
    id: 'expected_payout_count',
    label: 'Saques por jornada (média)',
    kind: 'mean',
    estimand: 'E[nº de payouts creditados por run]',
    population: `${n} runs`,
    n,
    point: summary.avgPayoutsPerRun,
    unsupportedReason: 'variância das contagens por run não é exposta pelo resumo do motor',
    precision: 'centavos',
  });
  rows.push({
    id: 'mean_days_to_finish',
    label: 'Dias até o desfecho (média)',
    kind: 'mean',
    estimand: 'E[dias até stop/horizonte]',
    population: `${summary.statSampleSize} de ${n} runs`,
    n: summary.statSampleSize,
    point: summary.avgDaysToFinish,
    unsupportedReason: 'desvio dos dias não é exposto pelo resumo do motor',
    precision: 'dólar',
  });

  const paths = monteCarloPathAccounting(summary);
  const caveats: string[] = [
    `nível de confiança ${PCT(CONFIDENCE_LEVEL)} · probabilidades por Clopper–Pearson (exato), médias por Student-t`,
    'intervalos descrevem incerteza amostral do simulador — não são intervalos de predição do seu resultado',
    'runs com `shared_stream` vêm de um único PRNG: independentes sob a hipótese de gerador válido; `per_run` torna a independência explícita',
    'IC de média supõe amostra aproximadamente simétrica; com caudas pesadas o Student-t fica otimista (bootstrap percentil disponível em `bootstrapCi95`)',
  ];
  // R3.10 · o pico intradiário é premissa sintética: entra nas ressalvas do relatório.
  if (summary.intradayPeakSource === 'synthetic_uniform_of_tp') {
    caveats.push(
      `pico intradiário SINTÉTICO em ${(summary.syntheticIntradayPeakDays ?? 0).toLocaleString(
        'pt-BR'
      )} dias-runs (U(0,25; 0,85)×TP, média ${(summary.avgSyntheticIntradayPeakOffsetUsd ?? 0).toFixed(
        2
      )}/dia): essa premissa sobe o piso trailing — não é dado observado e não há modelo intradiário do usuário nesta simulação`
    );
  }
  if (!paths.sumMatchesTotal) {
    caveats.push(
      `contagens de desfecho não fecham com o total (${paths.terminatedByStop}+${paths.atHorizon}+${paths.incomplete} ≠ ${paths.total}) — resumo inconsistente, intervalos não confiáveis`
    );
  }

  return { level: CONFIDENCE_LEVEL, totalRuns: n, rows, pathAccounting: paths, caveats };
}

/**
 * Relatório do portfólio: probabilidades de sobrevivência com intervalo exato.
 * O motor passa a publicar Clopper–Pearson em vez de Wald.
 */
export function buildPortfolioStatisticalReport(summary: PortfolioSurvivalSummary): StatisticalReport {
  const n = summary.iterations;
  const rows: StatisticalRow[] = [];
  const survivals = Math.round(summary.portfolioSurvivalProbability * n);
  rows.push(
    proportionRow({
      id: 'portfolio_survival',
      label: 'Sobrevivência do portfólio',
      estimand: 'P(portfólio sobrevive ao horizonte)',
      population: `${n} iterações do gerador conjunto (caminhos correlacionados dentro da iteração)`,
      successes: survivals,
      n,
      notes: ['as iterações são independentes entre si; as contas dentro de uma iteração NÃO são'],
    })
  );
  for (const [accountId, account] of Object.entries(summary.accountSurvival)) {
    rows.push(
      proportionRow({
        id: `account_survival:${accountId}`,
        label: `Sobrevivência da conta ${accountId}`,
        estimand: 'P(conta sobrevive ao horizonte)',
        population: `${n} iterações`,
        successes: Math.round(account.survivalProbability * n),
        n,
      })
    );
  }
  for (const [firmId, firm] of Object.entries(summary.firmSurvival)) {
    rows.push(
      proportionRow({
        id: `firm_all_survival:${firmId}`,
        label: `Sobrevivência de TODAS as contas · ${firmId}`,
        estimand: 'P(todas as contas da mesa sobrevivem)',
        population: `${n} iterações · ${firm.accountCount} contas`,
        successes: Math.round(firm.allAccountsSurvivalProbability * n),
        n,
      })
    );
    rows.push(
      proportionRow({
        id: `firm_any_survival:${firmId}`,
        label: `Sobrevivência de AO MENOS UMA conta · ${firmId}`,
        estimand: 'P(≥1 conta da mesa sobrevive)',
        population: `${n} iterações · ${firm.accountCount} contas`,
        successes: Math.round(firm.atLeastOneAccountSurvivalProbability * n),
        n,
      })
    );
  }
  rows.push({
    id: 'mean_periods_survived',
    label: 'Períodos sobrevividos (média)',
    kind: 'mean',
    estimand: 'E[períodos até a falha ou o horizonte]',
    population: `${n} iterações`,
    n,
    point: summary.meanPeriodsSurvived,
    unsupportedReason: 'desvio dos períodos não é exposto pelo resumo do motor',
    precision: 'dólar',
  });
  return {
    level: CONFIDENCE_LEVEL,
    totalRuns: n,
    rows,
    pathAccounting: {
      total: n,
      terminatedByStop: 0,
      terminatedByPayout: 0,
      atHorizon: n,
      incomplete: 0,
      invalid: 0,
      sumMatchesTotal: true,
      rule: 'cada iteração sobrevive ou falha; a falha é contada no período em que ocorre',
    },
    caveats: [
      `nível de confiança ${PCT(CONFIDENCE_LEVEL)} · probabilidades por Clopper–Pearson (exato)`,
      'contas dentro de uma iteração compartilham cenário: os intervalos valem para a probabilidade marginal, não conjunta',
    ],
  };
}

// ---------------------------------------------------------------------------
// Precisão justificada
// ---------------------------------------------------------------------------

/** Passo de arredondamento compatível com o semi-intervalo. */
export function precisionForHalfWidth(halfWidth: number): StatisticalRow['precision'] {
  const h = Math.abs(halfWidth);
  if (!Number.isFinite(h) || h <= 0) return 'dólar';
  if (h >= 1_000) return 'centena';
  if (h >= 100) return 'dezena';
  if (h >= 1) return 'dólar';
  return 'centavos';
}

export function stepForPrecision(precision: StatisticalRow['precision']): number {
  switch (precision) {
    case 'centavos':
      return 0.01;
    case 'dólar':
      return 1;
    case 'dezena':
      return 10;
    case 'centena':
      return 100;
    case 'ponto_percentual':
      return 0.001;
  }
}

/** Arredonda para o passo justificado (nunca "centavos" com semi-intervalo de milhares). */
export function roundToJustifiedPrecision(value: number, precision: StatisticalRow['precision']): number {
  const step = stepForPrecision(precision);
  return Math.round(value / step) * step;
}

/** Formata USD com a precisão que o intervalo sustenta. */
export function formatUsdJustified(value: number, precision: StatisticalRow['precision']): string {
  const rounded = roundToJustifiedPrecision(value, precision);
  const digits = precision === 'centavos' ? 2 : 0;
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.abs(rounded));
  if (rounded < 0) return `-$${formatted}`;
  return `$${formatted}`;
}

/** "36,7% – 50,0%" — 1 casa quando o intervalo permite, inteiro quando não. */
export function formatProportionInterval(interval: Interval, n: number): string {
  const halfWidthPct = ((interval.upper - interval.lower) / 2) * 100;
  const digits = halfWidthPct >= 5 || n < 100 ? 0 : 1;
  const fmt = (x: number) =>
    `${(x * 100).toLocaleString('pt-BR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}%`;
  return `${fmt(interval.lower)} – ${fmt(interval.upper)}`;
}

/** Rótulo único e honesto de uma linha (ponto + IC + n + método). */
export function describeRow(row: StatisticalRow): string {
  if (row.kind === 'proportion') {
    if (!row.interval) return `sem estimativa (${row.unsupportedReason ?? 'sem intervalo'})`;
    return `${PCT(row.point)} · IC ${formatProportionInterval(row.interval, row.n)} · n=${row.n} · Clopper–Pearson`;
  }
  if (!row.interval) return `${formatUsdJustified(row.point, row.precision)} · sem IC (${row.unsupportedReason ?? '—'})`;
  const half = (row.interval.upper - row.interval.lower) / 2;
  return `${formatUsdJustified(row.point, row.precision)} · IC ${formatUsdJustified(
    row.interval.lower,
    row.precision
  )} a ${formatUsdJustified(row.interval.upper, row.precision)} (semi-intervalo ≈ ${formatUsdJustified(
    half,
    row.precision
  )}) · n=${row.n} · Student-t`;
}

/** Descrição do contrato, para UI e documentação. */
export function statisticalMethodDisclosure(): string {
  return (
    'Probabilidades: intervalo binomial exato de Clopper–Pearson (definido em 0 e em n sucessos). ' +
    'Médias: IC 95% Student-t sobre a média amostral (n ≥ 2). ' +
    'Métricas sem dispersão no resumo são publicadas sem IC e assim rotuladas. ' +
    'Nenhum destes intervalos é um intervalo de predição.'
  );
}

/** Contexto de contrato para o rodapé (nunca promete validação empírica). */
export function statisticalCaveatForFirm(_firm: PropFirmPreset): string {
  return 'probabilidades e médias são propriedades do simulador, condicionadas às premissas declaradas — não do mercado';
}
