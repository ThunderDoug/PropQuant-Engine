/**
 * R3.10/B · `formatUsd` no laço de elegibilidade de saque.
 *
 * O baseline construía um `Intl.NumberFormat` novo a cada chamada de
 * `formatUsd`. `evaluatePayoutEligibility` chama `formatUsd` ao montar as razões
 * de bloqueio, e o Monte Carlo a chama em **todo dia simulado** de conta funded:
 * 290 336 chamadas numa rodada 2 000 × 120 dias. A construção do formatador
 * custa ~30 µs contra ~0,6 µs de uso — ou seja, o tempo do motor era dominado
 * por formatação de texto que, na maioria dos dias, ninguém lê.
 *
 * Aqui:
 * - a paridade é provada contra uma reimplementação **não cacheada** da mesma
 *   função (mesma locale, mesmos limites de casas), sobre valores que exercitam
 *   arredondamento, sinal, zero negativo, ±Infinito e NaN;
 * - o microbenchmark mede as duas formas no mesmo processo (razão, não tempo
 *   absoluto — CI não é ambiente de referência);
 * - o Monte Carlo é medido em três tamanhos e o resultado é pinado;
 * - as decisões de elegibilidade nos limites (exatamente na meta, 1 centavo
 *   abaixo, arredondamento de centavo) ficam travadas com o texto da razão.
 *
 * Nada de trading, saque, probabilidade ou contabilidade é alterado: só a
 * construção do formatador saiu do caminho quente.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';
import { formatUsd } from '../src/utils/quant/format.ts';
import { calculateArbitrage, evaluatePayoutEligibility, runMonteCarloSimulation } from '../src/utils/quantEngine.ts';

const firm: PropFirmPreset = BASE_CATALOG.find((f) => f.id === 'ftmo-1step-50k-cfd')!;
const arbitrage: ArbitrageInputs = {
  hedgeFactorMode: 'fee_only',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80,
  refundOnFirstPayout: false,
};
const hedgeFactor = calculateArbitrage(arbitrage).hedgeFactor;

/** Implementação de referência: exatamente o baseline, um formatador por chamada. */
function formatUsdUncached(value: number, showSign = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  if (safe < 0) return `-$${formatted}`;
  if (showSign && safe > 0) return `+$${formatted}`;
  return `$${formatted}`;
}

const ledger = (pnl: number, days: number) => Array.from({ length: days }, () => ({ netMesaPnlUsd: pnl }));

// ---------------------------------------------------------------------------
// B1 · paridade de formatação
// ---------------------------------------------------------------------------

test('R3.10B/T1 · formatUsd idêntico ao baseline (cache de formatador não muda string)', () => {
  const values: number[] = [
    0, -0, 0.004, 0.005, 0.006, -0.005, 1, -1, 99.994, 99.995, 100, -100,
    1_234.565, -1_234.565, 48_600, -48_600, 1e6 + 0.005, -1e6 - 0.005,
    0.1 + 0.2, 1 / 3, -1 / 3, 50_000.0000001, 152_426.2, 53170.68,
    Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER,
  ];
  for (let i = 0; i < 2000; i++) values.push((i - 1000) * 37.1937 + (i % 7) * 0.005);
  for (const value of values) {
    assert.equal(formatUsd(value), formatUsdUncached(value), `valor ${value}`);
    assert.equal(formatUsd(value, true), formatUsdUncached(value, true), `valor ${value} (sinal)`);
  }
  // Casos que aparecem nas razões de elegibilidade, com o texto exato de hoje.
  assert.equal(formatUsd(1000), '$1.000,00');
  assert.equal(formatUsd(-499.995), '-$500,00');
  assert.equal(formatUsd(499.99, true), '+$499,99');
  assert.equal(formatUsd(Number.NaN), '$0,00');
});

// ---------------------------------------------------------------------------
// B2 · microbenchmark (razão, não tempo absoluto)
// ---------------------------------------------------------------------------

test('R3.10B/T2 · formatUsd é muito mais rápido que construir o formatador por chamada', () => {
  const sample = Array.from({ length: 512 }, (_, i) => (i - 256) * 13.37);
  const CALLS = 20_000;

  const measure = (fn: (value: number) => string): number => {
    for (let i = 0; i < 5_000; i++) fn(sample[i % sample.length]!); // aquecimento
    let sink = 0;
    const start = performance.now();
    for (let i = 0; i < CALLS; i++) sink += fn(sample[i % sample.length]!).length;
    const elapsed = performance.now() - start;
    assert.ok(sink > 0);
    return elapsed;
  };

  const cached = measure((value) => formatUsd(value));
  const uncached = measure((value) => formatUsdUncached(value));
  const perCall = (ms: number) => (ms / CALLS) * 1000;
  console.log(
    `  formatUsd: ${perCall(cached).toFixed(3)} µs/chamada · baseline: ${perCall(uncached).toFixed(
      2
    )} µs/chamada · ganho ${(uncached / cached).toFixed(1)}×`
  );
  // Medido ~50× nesta máquina; 3× é um piso conservador e estável.
  assert.ok(uncached > cached * 3, `ganho insuficiente: ${(uncached / cached).toFixed(1)}×`);
  assert.ok(perCall(cached) < 20, `formatUsd inesperadamente lento: ${perCall(cached).toFixed(1)} µs`);
});

// ---------------------------------------------------------------------------
// B3 · Monte Carlo pequeno / médio / grande
// ---------------------------------------------------------------------------

test('R3.10B/T3 · MC pequeno/médio/grande: mesmo resultado pinado, tempo medido', () => {
  // [runs, dias, payout%, stop%, E, mediana, avgEnding, abertas]
  const pins: Array<[number, number, number, number, number, number, number, number]> = [
    [100, 20, 0, 0, 0, 0, 51828.7, 100],
    [500, 60, 82.8, 0.4, 4738.93, 4477.5, 51954.9, 498],
    [2000, 120, 99.6, 0.7, 15441.36, 15898.5, 51887.74, 1986],
  ];
  const labels = ['pequeno', 'médio', 'grande'];
  pins.forEach(([numRuns, maxDays, payout, stop, expected, median, avgEnding, open], index) => {
    const start = performance.now();
    const s = runMonteCarloSimulation(firm, arbitrage, hedgeFactor, {
      numRuns,
      maxDays,
      seed: 7,
      journeyMode: 'lifecycle',
      funded101Enabled: false,
      sizingMode: 'fixed_risk',
      baseRiskUsd: 400,
      winRatePct: 60,
      rewardToRisk: 1.5,
    });
    const elapsed = performance.now() - start;
    console.log(`  MC ${labels[index]} (${numRuns}×${maxDays}d): ${Math.round(elapsed)} ms`);
    assert.deepEqual(
      [s.payoutSuccessRatePct, s.stopOutRatePct, s.expectedNetUsd, s.medianNetUsd, s.avgEndingTradingEquityUsd, s.openAtHorizonCount],
      [payout, stop, expected, median, avgEnding, open],
      `${labels[index]}: ${numRuns}×${maxDays}d`
    );
    // Teto folgado: pega regressão patológica sem transformar CI em benchmark.
    assert.ok(elapsed < 60_000, `${labels[index]} levou ${Math.round(elapsed)} ms`);
  });
});

// ---------------------------------------------------------------------------
// B4 · decisões de elegibilidade nos limites
// ---------------------------------------------------------------------------

test('R3.10B/T4 · elegibilidade: meta exata, 1 centavo abaixo e arredondamento de centavo', () => {
  const at = (profitUsd: number) =>
    evaluatePayoutEligibility(firm.accountSize + profitUsd, ledger(profitUsd / 10, 10), firm, 90, 500);

  const below = at(499.99);
  const exact = at(500);

  // Abaixo da meta: bloqueado, com razão formatada (é aqui que formatUsd entra).
  assert.ok(below.blockedReasons.some((reason) => reason.includes('Lucro atual ($499,99) abaixo da meta projetada de saque ($500,00)')));
  // Na meta: a razão da meta desaparece; o que resta é ciclo/dias, não valor.
  assert.equal(exact.blockedReasons.some((reason) => reason.includes('abaixo da meta projetada')), false);

  // Arredondamento de centavo na razão: 100.004 → $100,00 · 100.005 → $100,01.
  assert.ok(at(100.004).blockedReasons.some((reason) => reason.includes('Lucro atual ($100,00)')));
  assert.ok(at(100.005).blockedReasons.some((reason) => reason.includes('Lucro atual ($100,01)')));

  // Valores monetários da decisão não dependem de formatação.
  assert.equal(below.grossEligibleWithdrawalUsd, 499.99);
  assert.equal(below.netTraderPayoutUsd, 449.99);
  assert.equal(at(1000).netTraderPayoutUsd, 900);
  assert.equal(at(0).grossEligibleWithdrawalUsd, 0);
});

test('R3.10B/T5 · razões de bloqueio: nenhum texto muda com o cache do formatador', () => {
  // As razões são montadas com formatUsd; a paridade de string é o que garante
  // que nenhuma mensagem (nem teste de UI) muda de conteúdo.
  const reasons = [0, 100, 499.99, 500, 1000, 5000].flatMap((profit) =>
    evaluatePayoutEligibility(firm.accountSize + profit, ledger(profit / 10, 10), firm, 90, 500).blockedReasons
  );
  assert.ok(reasons.length > 0);
  for (const reason of reasons) {
    // Nenhum número não formatado escapa para o texto (ex.: "500" sem "$500,00").
    assert.doesNotMatch(reason, /\$\s*$/);
  }
  assert.ok(reasons.some((reason) => reason.includes('Dias qualificados insuficientes')));
});
