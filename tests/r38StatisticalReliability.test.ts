/**
 * R3.8 · Confiabilidade estatística e intervalos de confiança.
 *
 * DEFEITOS DO BASELINE:
 *  - probabilidades publicadas como pontos exatos (`43,3%`) sem n e sem IC;
 *  - o único IC das probabilidades de portfólio era Wald `p ± 1,96·SE`, que
 *    colapsa em `[0,0]`/`[1,1]` quando não há falhas e entrega cobertura
 *    empírica bem abaixo do nominal nesses casos (36/40 ≈ 90%);
 *  - o IC monetário era exibido em centavos mesmo com semi-intervalo de
 *    milhares de dólares — precisão que n não sustenta;
 *  - métricas sem dispersão publicada (saques por jornada, dias até o
 *    desfecho) apareciam com a mesma confiança das que têm IC.
 *
 * CONTRATO (src/utils/quant/statisticalReporting.ts): probabilidade ⇒
 * Clopper–Pearson exato (definido em 0 e n sucessos); média ⇒ Student-t sobre a
 * média amostral; cada linha declara estimand, população, denominador, n,
 * nível e método, ou é ROTULADA como sem IC. Nada é intervalo de predição e
 * nada aqui muda premissas de trading, probabilidades, caixa ou desfechos.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';
import type { ArbitrageInputs, MonteCarloSummary, PropFirmPreset } from '../src/types/quant.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import { runPortfolioSurvivalAnalysis } from '../src/utils/portfolioSurvivalEngine.ts';
import { createSeededPrng } from '../src/utils/quant/prng.ts';
import {
  CONFIDENCE_LEVEL,
  betaQuantile,
  buildMonteCarloStatisticalReport,
  buildPortfolioStatisticalReport,
  clopperPearsonInterval,
  describeRow,
  formatProportionInterval,
  formatUsdJustified,
  monteCarloPathAccounting,
  precisionForHalfWidth,
  regularizedIncompleteBeta,
  statisticalMethodDisclosure,
  waldInterval,
  wilsonInterval,
} from '../src/utils/quant/statisticalReporting.ts';
import { buildMonteCarloKpiDisplay } from '../src/components/monteCarlo/displayModel.ts';
import { StatisticalReportPanel } from '../src/components/monteCarlo/StatisticalReportPanel.tsx';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const firm = (): PropFirmPreset => {
  const f = withR9FundedRules(BASE_CATALOG.find((x) => x.id === 'ftmo-1step-50k-cfd')!);
  f.evaluationType = 'Instant';
  return f;
};

const arb = (): ArbitrageInputs => ({
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 5_000,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 2_500,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
});

const mc = (over: Record<string, unknown> = {}) =>
  runMonteCarloSimulation(firm(), arb(), 1.1, {
    numRuns: 300,
    seed: 424242,
    journeyMode: 'lifecycle',
    funded101Enabled: true,
    winRatePct: 58,
    rewardToRisk: 0.75,
    minDaysDivisor: 14,
    baseRiskUsd: 100,
    ...over,
  } as never);

/** Resumo sintético para fixar casos-limite (0/n, n/n, amostra constante). */
function syntheticSummary(over: Partial<MonteCarloSummary> = {}): MonteCarloSummary {
  const base = mc();
  return { ...base, ...over } as MonteCarloSummary;
}

const contains = (interval: { lower: number; upper: number }, point: number) =>
  interval.lower <= point + 1e-12 && point <= interval.upper + 1e-12;

// ---------------------------------------------------------------------------
// 1 · Intervalo binomial: exato vs Wald
// ---------------------------------------------------------------------------

test('R3.8-1 · Clopper–Pearson reproduz os valores tabelados e é definido em 0 e n', () => {
  const near = (a: number, b: number, tol = 5e-4) => Math.abs(a - b) <= tol;
  // Valores tabelados (Clopper–Pearson / R binom.test).
  const c0_10 = clopperPearsonInterval(0, 10);
  assert.equal(c0_10.lower, 0);
  assert.ok(near(c0_10.upper, 0.3085), `0/10 superior ${c0_10.upper}`);
  const c10_10 = clopperPearsonInterval(10, 10);
  assert.equal(c10_10.upper, 1);
  assert.ok(near(c10_10.lower, 0.6915), `10/10 inferior ${c10_10.lower}`);
  const c13_30 = clopperPearsonInterval(13, 30);
  assert.ok(near(c13_30.lower, 0.2546) && near(c13_30.upper, 0.6257), JSON.stringify(c13_30));
  const c0_300 = clopperPearsonInterval(0, 300);
  assert.equal(c0_300.lower, 0);
  assert.ok(near(c0_300.upper, 0.0122), `0/300 superior ${c0_300.upper}`);
  const c300_300 = clopperPearsonInterval(300, 300);
  assert.equal(c300_300.upper, 1);
  assert.ok(c300_300.lower > 0.98);

  // Contagens inválidas são erro, não intervalo silencioso.
  for (const [k, n] of [
    [5, 4],
    [-1, 10],
    [1.5, 10],
  ] as const) {
    assert.throws(() => clopperPearsonInterval(k, n), /Contagem inválida|inteiras/);
  }
  assert.deepEqual(clopperPearsonInterval(0, 0), {
    lower: 0,
    upper: 1,
    level: CONFIDENCE_LEVEL,
    method: 'clopper_pearson',
  });
});

test('R3.8-2 · Wald degenera nos extremos; o exato não', () => {
  const wald0 = waldInterval(0, 300);
  const waldN = waldInterval(300, 300);
  for (const bound of [wald0.lower, wald0.upper]) assert.ok(bound <= 1e-12, 'Wald 0/300 ≈ [0,0]');
  for (const bound of [waldN.lower, waldN.upper]) assert.ok(bound >= 1 - 1e-12, 'Wald 300/300 ≈ [1,1]');

  const cp0 = clopperPearsonInterval(0, 300);
  const cpN = clopperPearsonInterval(300, 300);
  assert.ok(cp0.upper > 0, 'com 0 sucessos ainda existe incerteza acima');
  assert.ok(cpN.lower < 1, 'com n sucessos ainda existe incerteza abaixo');

  // Wilson também sobrevive aos extremos (limite inferior 0, superior > 0).
  const wil0 = wilsonInterval(0, 300);
  assert.ok(wil0.lower < 1e-12, 'Wilson 0/300: inferior ≈ 0');
  assert.ok(wil0.upper > 0, 'Wilson também não colapsa em 0 sucessos');
  // No caso central o escore de Wilson é mais estreito que o exato.
  const wil13 = wilsonInterval(13, 30);
  const cp13 = clopperPearsonInterval(13, 30);
  assert.ok(
    wil13.upper - wil13.lower < cp13.upper - cp13.lower,
    'Wilson mais estreito que Clopper–Pearson no caso central'
  );

  // O exato contém o ponto e o Wald (quando o Wald existe) para o caso central.
  const p = 13 / 30;
  const cp = clopperPearsonInterval(13, 30);
  const wald = waldInterval(13, 30);
  assert.ok(contains(cp, p));
  assert.ok(cp.lower <= wald.lower && cp.upper >= wald.upper, 'exato é mais conservador');
});

test('R3.8-3 · cobertura empírica (sonda com semente): exato ≥ nominal, Wald não', () => {
  // Sonda SEEDADA e independente dos caminhos do motor: amostras binomiais
  // i.i.d. com p e n conhecidos. Limitação declarada: mede a cobertura do
  // intervalo binomial, não a estrutura de dependência dos runs do MC.
  const probe = (p: number, n: number, method: 'cp' | 'wald', replicates = 400) => {
    const { next } = createSeededPrng(20261227 + Math.round(p * 1000) * 31 + n);
    let covered = 0;
    for (let r = 0; r < replicates; r++) {
      let successes = 0;
      for (let i = 0; i < n; i++) if (next() < p) successes += 1;
      const interval = method === 'cp' ? clopperPearsonInterval(successes, n) : waldInterval(successes, n);
      if (contains(interval, p)) covered += 1;
    }
    return covered / replicates;
  };

  const cases: Array<[number, number]> = [
    [0.02, 30],
    [0.05, 60],
    [0.43, 300],
    [0.9, 60],
    [0.98, 30],
  ];
  for (const [p, n] of cases) {
    const cpCoverage = probe(p, n, 'cp');
    const waldCoverage = probe(p, n, 'wald');
    assert.ok(
      cpCoverage >= CONFIDENCE_LEVEL - 0.02,
      `cobertura exata p=${p} n=${n}: ${(cpCoverage * 100).toFixed(1)}%`
    );
    assert.ok(
      cpCoverage >= waldCoverage - 1e-12,
      `exato não pode ser pior que Wald (p=${p} n=${n}): ${cpCoverage} vs ${waldCoverage}`
    );
    if (p <= 0.05 || p >= 0.95) {
      assert.ok(
        waldCoverage < CONFIDENCE_LEVEL,
        `Wald deve falhar na fronteira (p=${p} n=${n}): ${(waldCoverage * 100).toFixed(1)}%`
      );
    }
  }
});

test('R3.8-4 · beta incompleta e quantil são consistentes (inversa um do outro)', () => {
  for (const [a, b] of [
    [1, 10],
    [4, 6],
    [14, 18],
  ] as const) {
    for (const q of [0.025, 0.5, 0.975]) {
      const x = betaQuantile(q, a, b);
      assert.ok(Math.abs(regularizedIncompleteBeta(a, b, x) - q) < 1e-6, `I_${x}(${a},${b}) ≈ ${q}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 2 · Relatório do Monte Carlo
// ---------------------------------------------------------------------------

test('R3.8-5 · toda probabilidade publicada carrega IC exato, n e população', () => {
  const summary = mc();
  const report = buildMonteCarloStatisticalReport(summary);
  const byId = new Map(report.rows.map((r) => [r.id, r]));

  for (const id of ['payout_first', 'payout_any', 'eval_pass', 'stop_out', 'at_horizon']) {
    const row = byId.get(id)!;
    assert.ok(row, `linha ${id} presente`);
    assert.equal(row.kind, 'proportion');
    assert.equal(row.interval?.method, 'clopper_pearson');
    assert.equal(row.interval?.level, CONFIDENCE_LEVEL);
    assert.ok(row.n > 0);
    assert.ok(contains(row.interval!, row.point), `${id}: IC contém o ponto`);
    assert.ok(row.estimand.length > 0 && row.population.length > 0);
  }
  // O denominador das probabilidades é o número de RUNS, não de eventos.
  assert.equal(byId.get('payout_first')!.n, summary.numRuns);
  assert.equal(byId.get('payout_first')!.successes, summary.payoutCount);
  // Ponto publicado = ponto do motor (nada é recalculado em outro lugar).
  // O resumo publica a taxa arredondada a 1 casa; a fração do relatório é a
  // mesma contagem dividida por n (diferença ≤ arredondamento de 0,05 p.p.).
  assert.ok(
    Math.abs(byId.get('payout_first')!.point * 100 - summary.payoutSuccessRatePct) <= 0.05 + 1e-9,
    `payoutSuccessRatePct (${summary.payoutSuccessRatePct}) é a mesma fração (${byId.get('payout_first')!.point * 100})`
  );
  // Probabilidades de resultado usam a população estatística divulgada.
  for (const id of ['negative_outcome', 'zero_outcome', 'positive_outcome']) {
    assert.equal(byId.get(id)!.n, summary.statSampleSize);
  }
});

test('R3.8-6 · 0 e n sucessos: o IC existe e não finge certeza', () => {
  // Nenhum payout: IC superior > 0.
  const none = buildMonteCarloStatisticalReport(
    syntheticSummary({ payoutCount: 0, payoutSuccessRatePct: 0, numRuns: 300 })
  );
  const zeroRow = none.rows.find((r) => r.id === 'payout_first')!;
  assert.equal(zeroRow.interval!.lower, 0);
  assert.ok(zeroRow.interval!.upper > 0, 'com 0 sucessos o IC não é [0,0]');

  // Todos os runs com payout: IC inferior < 1.
  const all = buildMonteCarloStatisticalReport(
    syntheticSummary({ payoutCount: 300, payoutSuccessRatePct: 100, numRuns: 300 })
  );
  const allRow = all.rows.find((r) => r.id === 'payout_first')!;
  assert.equal(allRow.interval!.upper, 1);
  assert.ok(allRow.interval!.lower < 1, 'com n sucessos o IC não é [1,1]');
});

test('R3.8-7 · média: Student-t com precisão justificada, nunca centavos falsos', () => {
  const summary = mc({ numRuns: 600 });
  const report = buildMonteCarloStatisticalReport(summary);
  const mean = report.rows.find((r) => r.id === 'mean_net_cash')!;
  assert.equal(mean.kind, 'mean');
  assert.equal(mean.interval?.method, 'student_t');
  assert.ok(contains(mean.interval!, summary.expectedNetUsd));
  const half = (mean.interval!.upper - mean.interval!.lower) / 2;
  assert.equal(mean.precision, precisionForHalfWidth(half));

  // A precisão publicada segue o semi-intervalo (não o gosto de quem formata).
  assert.equal(precisionForHalfWidth(12_000), 'centena');
  assert.equal(precisionForHalfWidth(450), 'dezena');
  assert.equal(precisionForHalfWidth(12), 'dólar');
  assert.equal(precisionForHalfWidth(0.4), 'centavos');
  assert.equal(formatUsdJustified(12_345.678, 'centena'), '$12.300');
  assert.equal(formatUsdJustified(-12_345.678, 'centena'), '-$12.300');
  assert.equal(formatUsdJustified(0.456, 'centavos'), '$0,46');

  // Amostra constante: intervalo degenerado no ponto, e isso é dito.
  const constant = buildMonteCarloStatisticalReport(
    syntheticSummary({
      expectedNetUsd: 0,
      sampleStdDevUsd: 0,
      standardErrorUsd: 0,
      meanCi95LowUsd: 0,
      meanCi95HighUsd: 0,
      statSampleSize: 300,
    })
  ).rows.find((r) => r.id === 'mean_net_cash')!;
  assert.ok(constant.notes?.some((n) => n.includes('variância amostral zero')));

  // n = 1: nenhum intervalo é defensável — a linha é marcada, não inventada.
  const single = buildMonteCarloStatisticalReport(
    syntheticSummary({ statSampleSize: 1, numRuns: 1, payoutCount: 0 })
  ).rows.find((r) => r.id === 'mean_net_cash')!;
  assert.equal(single.interval, undefined);
  assert.match(single.unsupportedReason ?? '', /n < 2/);

  // Resumo internamente inconsistente (k > n) NÃO derruba o relatório: a linha
  // sai marcada como sem IC, em vez de lançar exceção na UI.
  const inconsistent = buildMonteCarloStatisticalReport(
    syntheticSummary({ numRuns: 1, payoutCount: 300, statSampleSize: 1 })
  ).rows.find((r) => r.id === 'payout_first')!;
  assert.equal(inconsistent.interval, undefined);
  assert.match(inconsistent.unsupportedReason ?? '', /contagem inconsistente/);
});

test('R3.8-8 · métricas sem dispersão são rotuladas sem IC (não recebem IC falso)', () => {
  const report = buildMonteCarloStatisticalReport(mc());
  for (const id of ['expected_payout_count', 'mean_days_to_finish', 'mean_at_first_payout']) {
    const row = report.rows.find((r) => r.id === id)!;
    assert.ok(row, `${id} presente`);
    assert.equal(row.interval, undefined, `${id} não pode ter IC inventado`);
    assert.ok((row.unsupportedReason ?? '').length > 0, `${id} explica a ausência`);
    assert.match(describeRow(row), /sem IC/);
  }
});

test('R3.8-9 · regra explícita para caminhos mistos (terminado/horizonte/incompleto)', () => {
  const summary = mc({ numRuns: 300 });
  const paths = monteCarloPathAccounting(summary);
  assert.equal(paths.total, summary.numRuns);
  assert.equal(paths.terminatedByStop, summary.stopInEvalCount + summary.stopInFundedCount);
  assert.equal(paths.atHorizon, summary.completedAtHorizonCount);
  assert.equal(paths.incomplete, summary.incompleteCount);
  assert.equal(paths.invalid, 0, 'entrada inválida é impossível (R3.7)');
  assert.ok(paths.sumMatchesTotal, 'todo run termina em exatamente um desfecho');
  assert.match(paths.rule, /todos os runs entram no denominador/);
  const report = buildMonteCarloStatisticalReport(summary);
  assert.ok(report.caveats.some((c) => c.includes('não são intervalos de predição')));
  assert.ok(report.caveats.some((c) => c.includes('shared_stream')));
  assert.match(statisticalMethodDisclosure(), /Clopper–Pearson/);
  assert.match(statisticalMethodDisclosure(), /intervalo de predição/);
});

// ---------------------------------------------------------------------------
// 3 · Portfólio
// ---------------------------------------------------------------------------

test('R3.8-10 · portfólio: sobrevivência 100% publica IC exato (Wald colapsava em [1,1])', () => {
  const accounts = [
    { accountId: 'A-1', firmId: 'firm-a', maxLossUsd: 1_000 },
    { accountId: 'B-1', firmId: 'firm-b', maxLossUsd: 1_000 },
  ];
  const quiet = {
    scenarioId: 'quiet',
    probability: 1,
    marketEvent: 'quiet',
    outcomes: {
      'A-1': { grossPnlUsd: 10, outcomeType: 'win' as const, accountStatus: 'active' as const, payoutStatus: 'not_eligible' as const },
      'B-1': { grossPnlUsd: 10, outcomeType: 'win' as const, accountStatus: 'active' as const, payoutStatus: 'not_eligible' as const },
    },
  };
  const result = runPortfolioSurvivalAnalysis({
    accounts,
    scenarios: [quiet],
    iterations: 200,
    horizonPeriods: 2,
    seed: 11,
  });
  assert.equal(result.portfolioSurvivalProbability, 1);
  // Wald antigo: [1,1] — certeza que 200 iterações não sustentam.
  assert.deepEqual(
    [result.survivalWaldIntervalForComparison!.lower, result.survivalWaldIntervalForComparison!.upper],
    [1, 1]
  );
  // Publicado agora: exato, com margem inferior > 0.
  assert.equal(result.survivalInterval!.method, 'clopper_pearson');
  assert.equal(result.survivalInterval!.n, 200);
  assert.equal(result.survivalConfidenceInterval95.upper, 1);
  assert.ok(result.survivalConfidenceInterval95.lower > 0.97, 'inferior exato ≈ 0,982');
  assert.ok(result.survivalConfidenceInterval95.lower < 1, 'não publica certeza');

  const report = buildPortfolioStatisticalReport(result);
  const portfolioRow = report.rows.find((r) => r.id === 'portfolio_survival')!;
  assert.equal(portfolioRow.interval?.method, 'clopper_pearson');
  assert.ok(contains(portfolioRow.interval!, 1));
  assert.ok(report.rows.some((r) => r.id.startsWith('firm_all_survival:')));
  assert.ok(report.rows.some((r) => r.id.startsWith('account_survival:')));
  assert.equal(
    report.rows.find((r) => r.id === 'mean_periods_survived')!.interval,
    undefined,
    'média de períodos sem dispersão publicada é marcada sem IC'
  );
  assert.ok(report.caveats.some((c) => c.includes('compartilham cenário')));
});

// ---------------------------------------------------------------------------
// 4 · Apresentação
// ---------------------------------------------------------------------------

test('R3.8-11 · display do MC: probabilidades com IC e média sem centavos falsos', () => {
  const summary = mc({ numRuns: 600 });
  const kpi = buildMonteCarloKpiDisplay(summary);
  for (const ci of [kpi.payoutSuccessCi, kpi.evalPassCi, kpi.stopOutCi]) {
    assert.match(ci, /IC95/);
    assert.match(ci, /n=/);
  }
  assert.match(kpi.intervalMethodDisclosure, /Clopper–Pearson/);
  // A média usa precisão justificada: semi-intervalo grande ⇒ sem centavos.
  const half = (summary.meanCi95HighUsd - summary.meanCi95LowUsd) / 2;
  if (half >= 100) {
    assert.doesNotMatch(kpi.uncertaintyDisclosure, /,\d\d\b/, 'sem centavos com semi-intervalo grande');
  }
  assert.match(kpi.uncertaintyDisclosure, /nível 95%/);
  assert.match(kpi.uncertaintyDisclosure, /não predição/);
  // Percentuais com menos de 100 runs não ganham casa decimal falsa.
  assert.doesNotMatch(formatProportionInterval(clopperPearsonInterval(1, 20), 20), /,\d%/);
});

test('R3.8-12 · painel renderiza linhas, n, método e as métricas sem IC', () => {
  const report = buildMonteCarloStatisticalReport(mc());
  const html = renderToStaticMarkup(StatisticalReportPanel({ report }));
  assert.match(html, /data-testid="statistical-report"/);
  assert.match(html, /n = 300/);
  assert.match(html, /Clopper–Pearson/);
  assert.match(html, /data-id="payout_first"/);
  assert.match(html, /data-id="mean_net_cash"/);
  assert.match(html, /data-unsupported="true"/, 'métricas sem IC aparecem rotuladas');
  assert.match(html, /caminhos fecham/);
  assert.match(html, /não são intervalos de predição/);
  assert.doesNotMatch(html, /\bprevisão garantida\b/);
});
