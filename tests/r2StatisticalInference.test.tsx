/**
 * R2 · Validação independente da inferência estatística (15 itens do
 * docs/audit/r2-monte-carlo-statistical-uncertainty-and-convergence.md §7).
 *
 * Estratégia: unidades com amostras SINTÉTICAS de valor conhecido (cálculo
 * hand-checked, sem depender do motor) + integrações com o motor real para
 * populações/determinismo/superfícies. Reproduzir números à mão é a prova
 * independente — um verde no suite sozinho não basta.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  quantile,
  sampleMean,
  sampleVariance,
  sampleStdDev,
  standardError,
  studentTCritical975,
  studentTCi95,
  bootstrapCi95,
  welchCi95Diff,
  pairedCi95Diff,
} from '../src/utils/quant/statistics';
import {
  analyzeMultiSeedStability,
  analyzeMonteCarloConvergence,
  compareWinRateScenarios,
} from '../src/utils/quant/monteCarloAnalysis';
import { aggregateMonteCarloRuns, runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { buildMonteCarloKpiDisplay } from '../src/components/monteCarlo/displayModel';
import { MonteCarloModule } from '../src/components/MonteCarloModule';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant';
import type { MonteCarloRunOutcome } from '../src/utils/quant/monteCarlo';

const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
assert.ok(firm, 'preset lucid ausente');

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 98,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};
const F = calculateArbitrage(arb).hedgeFactor;

/** Outcome sintético para exercer o aggregate sem o motor. */
function mkOutcome(finalNetUsd: number, i: number): MonteCarloRunOutcome {
  return {
    id: i,
    status: 'Reprovado (Stop)',
    stoppedInEval: false,
    stoppedInFunded: true,
    passedEval: true,
    finalNetUsd,
    daysTaken: 10,
    maxBrokerOutlayUsd: 100,
    series: [finalNetUsd],
  };
}

describe('R2-1/2 · média, variância e erro padrão em amostra conhecida', () => {
  it('[10,20,30,40,50]: mean=30, var=250 (ddof 1), sd=√250, sem=sd/√5', () => {
    const xs = [10, 20, 30, 40, 50];
    assert.equal(sampleMean(xs), 30);
    assert.equal(sampleVariance(xs), 250); // ss = 1000; 1000/4 = 250
    assert.ok(Math.abs(sampleStdDev(xs) - Math.sqrt(250)) < 1e-12);
    assert.ok(Math.abs(standardError(xs) - Math.sqrt(250) / Math.sqrt(5)) < 1e-12);
    // n=1 não tem dispersão
    assert.equal(sampleVariance([42]), 0);
    assert.equal(standardError([42]), 0);
  });
});

describe('R2-3 · construção do IC95 (Student-t)', () => {
  it('críticos t batem com a tabela; CI = mean ± t·sem em amostra de n=5', () => {
    assert.ok(Math.abs(studentTCritical975(1) - 12.7062) < 1e-4);
    assert.ok(Math.abs(studentTCritical975(4) - 2.7764) < 1e-4);
    assert.ok(Math.abs(studentTCritical975(5) - 2.5706) < 1e-4);
    assert.ok(Math.abs(studentTCritical975(30) - 2.0423) < 1e-4);
    // expansão assintótica p/ df grande: t(100) ≈ 1.9840
    assert.ok(Math.abs(studentTCritical975(100) - 1.984) < 0.001);
    assert.ok(Math.abs(studentTCritical975(1000) - 1.962) < 0.002);

    const xs = [10, 20, 30, 40, 50];
    const ci = studentTCi95(xs);
    assert.ok(ci);
    // 30 ± 2.7764 × 7.071068 = 30 ± 19.63211 = [10.36789, 49.63211]
    assert.ok(Math.abs(ci.low - 10.36789) < 1e-4, `low=${ci.low}`);
    assert.ok(Math.abs(ci.high - 49.63211) < 1e-4, `high=${ci.high}`);
    assert.equal(ci.n, 5);
    assert.equal(ci.df, 4);
    // n<2 → null
    assert.equal(studentTCi95([7]), null);
  });

  it('bootstrap percentil concorda com o IC t numa amostra simétrica', () => {
    const xs = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const t = studentTCi95(xs)!;
    const b = bootstrapCi95(xs, { resamples: 2000, seed: 7 })!;
    // ambos contêm a média e se sobrepõem (mesma ordem de grandeza)
    assert.ok(b.low <= 55 && b.high >= 55);
    assert.ok(b.low < t.high && b.high > t.low, 'intervalos sobrepostos');
    // determinístico com a mesma seed
    const b2 = bootstrapCi95(xs, { resamples: 2000, seed: 7 })!;
    assert.deepEqual(b, b2);
  });
});

describe('R2-4 · quantis (tipo-7)', () => {
  it('[0,10,...,100]: p25=25, p50=50, p75=75 (interpolação linear exata)', () => {
    const xs = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    assert.equal(quantile(xs, 0.25), 25);
    assert.equal(quantile(xs, 0.5), 50);
    assert.equal(quantile(xs, 0.75), 75);
    assert.equal(quantile(xs, 0), 0);
    assert.equal(quantile(xs, 1), 100);
    assert.equal(quantile([], 0.5), 0);
  });
});

describe('R2-5 · probabilidades de resultado negativo/positivo/zero', () => {
  it('amostra [-100,-50,0,25,100]: 40% neg · 40% pos · 20% zero (exato)', () => {
    const agg = aggregateMonteCarloRuns(
      [-100, -50, 0, 25, 100].map((v, i) => mkOutcome(v, i)),
      { numRuns: 5, longestDay: 1, journeyMode: 'first_payout' }
    );
    // população = todos terminais (stops) → média = (-100-50+0+25+100)/5 = -5
    assert.equal(agg.expectedNetUsd, -5);
    assert.equal(agg.negativeOutcomeCount, 2);
    assert.equal(agg.positiveOutcomeCount, 2);
    assert.equal(agg.zeroOutcomeCount, 1);
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      journeyMode: 'lifecycle',
    });
    const sum =
      s.negativeOutcomeRatePct + s.positiveOutcomeRatePct + s.zeroOutcomeRatePct;
    assert.ok(Math.abs(sum - 100) <= 0.06, `soma=${sum}`); // arredondamento a 2 casas
  });
});

describe('R2-6 · estabilidade multi-seed (reprodutibilidade)', () => {
  it('mesmos seeds ⇒ análise idêntica; seeds distintos ⇒ médias distintas', () => {
    const opts = { numRuns: 300, journeyMode: 'lifecycle' as const, seed: 1 };
    const a = analyzeMultiSeedStability(
      firm as PropFirmPreset, arb, F, opts, [424242, 7]
    );
    const b = analyzeMultiSeedStability(
      firm as PropFirmPreset, arb, F, opts, [424242, 7]
    );
    assert.equal(JSON.stringify(a), JSON.stringify(b), 'determinismo da análise');
    const c = analyzeMultiSeedStability(
      firm as PropFirmPreset, arb, F, opts, [424242, 999983]
    );
    assert.notEqual(JSON.stringify(a), JSON.stringify(c), 'seeds diferentes mudam o resultado');
    assert.equal(a.numSeeds, 2);
    assert.ok(a.grandCi95LowUsd <= a.grandMeanUsd && a.grandMeanUsd <= a.grandCi95HighUsd);
    assert.ok(a.seedMeanSdUsd >= 0);
    // ≥2 seeds obrigatório
    assert.throws(() =>
      analyzeMultiSeedStability(firm as PropFirmPreset, arb, F, opts, [1])
    );
  });
});

describe('R2-7 · comportamento de convergência', () => {
  it('IC estreita e SEM caem com n; Δ vs referência dentro do limiar no estável', () => {
    const opts = { numRuns: 1000, journeyMode: 'lifecycle' as const, seed: 424242 };
    const conv = analyzeMonteCarloConvergence(
      firm as PropFirmPreset, arb, F, opts, [500, 1000], 2000
    );
    const [p500, p1000] = conv.points;
    assert.ok(p500 && p1000);
    assert.ok(p1000.ci95WidthUsd < p500.ci95WidthUsd, 'largura do IC cai com n');
    assert.ok(p1000.standardErrorUsd < p500.standardErrorUsd, 'SEM cai com n');
    // critério independente: igualdade de médias |Δ| ≤ 1.96·√(semN²+semRef²)
    assert.ok(conv.referenceSemUsd > 0);
    if (conv.stableAtSize !== null) {
      const stablePoint = conv.points.find((p) => p.numRuns === conv.stableAtSize)!;
      const threshold =
        1.96 * Math.sqrt(stablePoint.standardErrorUsd ** 2 + conv.referenceSemUsd ** 2);
      assert.ok(
        Math.abs(stablePoint.meanDeltaVsRefUsd) <= threshold,
        `ponto estável respeita o critério (${stablePoint.meanDeltaVsRefUsd} vs ${threshold})`
      );
      // e todos os maiores também
      for (const p of conv.points.filter((q) => q.numRuns >= conv.stableAtSize!)) {
        const th = 1.96 * Math.sqrt(p.standardErrorUsd ** 2 + conv.referenceSemUsd ** 2);
        assert.ok(Math.abs(p.meanDeltaVsRefUsd) <= th, `N=${p.numRuns} estável`);
      }
    }
    // prefixo aninhado: mesmo seed ⇒ o subsample de 500 É prefixo do de 1000
    const s500 = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      ...opts, numRuns: 500, collectRunNets: true,
    });
    const s1000 = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      ...opts, numRuns: 1000, collectRunNets: true,
    });
    assert.deepEqual(
      s1000.runNets!.slice(0, 500),
      s500.runNets!,
      'convergência só é válida com prefixo exato (shared_stream)'
    );
  });
});

describe('R2-8 · comparação pareada de cenários', () => {
  it('CI pareado em amostras sintéticas bate com cálculo manual', () => {
    const a = [1, 2, 3, 4];
    const b = [2, 4, 6, 8];
    const p = pairedCi95Diff(a, b);
    assert.ok(p);
    // diffs = [-1,-2,-3,-4]: mean=-2.5, var=5/3, se²=5/12, t(3)=3.1824
    assert.equal(p.diff, -2.5);
    assert.ok(Math.abs(p.varianceOfDiff - 5 / 12) < 1e-12);
    const se = Math.sqrt(5 / 12);
    assert.ok(Math.abs(p.low - (-2.5 - 3.1824 * se)) < 1e-3);
    assert.ok(Math.abs(p.high - (-2.5 + 3.1824 * se)) < 1e-3);
    assert.equal(p.method, 'paired');
    // Welch na mesma amostra: contém a mesma diferença
    const w = welchCi95Diff(a, b)!;
    assert.equal(w.diff, -2.5);
    assert.ok(w.low <= -2.5 && -2.5 <= w.high);
    assert.equal(w.method, 'welch');
  });
});

describe('R2-9 · comportamento dos números aleatórios comuns (CRN)', () => {
  it("'per_run' é determinístico, difere do legado e reduz a variação vs Welch", () => {
    const base = { numRuns: 1000, journeyMode: 'lifecycle' as const, seed: 424242 };
    const optsPer = { ...base, runSeedStrategy: 'per_run' as const };

    const a = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, optsPer);
    const b = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, optsPer);
    assert.equal(JSON.stringify(a), JSON.stringify(b), 'per_run determinístico');
    const shared = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, base);
    assert.notEqual(a.expectedNetUsd, shared.expectedNetUsd, 'estratégias produzem amostras distintas');

    // CRN: variância da diferença de médias (se²) do pareado < Welch
    const cmp = compareWinRateScenarios(
      firm as PropFirmPreset, arb, F, optsPer, [30, 50]
    );
    const entry = cmp.comparisons[0]!;
    assert.ok(entry.paired, 'pareado presente com per_run');
    assert.ok(
      entry.paired!.varianceOfDiff < entry.welch.varianceOfDiff,
      `CRN deve reduzir se²: pareado=${entry.paired!.varianceOfDiff} welch=${entry.welch.varianceOfDiff}`
    );
    // ganho medido ≥ 1.5× (observado ~3.7× em N=2000 no relatório)
    assert.ok(
      entry.welch.varianceOfDiff / entry.paired!.varianceOfDiff >= 1.5,
      'ganho de variância do CRN ≥ 1.5×'
    );
    // sem per_run, comparison NÃO retorna pareado
    const cmpShared = compareWinRateScenarios(
      firm as PropFirmPreset, arb, F, base, [30, 50]
    );
    assert.equal(cmpShared.comparisons[0]!.paired, null);
    assert.equal(cmp.runSeedStrategy, 'per_run');
  });
});

describe('R2-10/11 · caudas pesadas e sensibilidade a outliers', () => {
  it('outlier puxa a média e alarga o IC; mediana permanece robusta', () => {
    const base = [1, 2, 3, 4, 5];
    const withOutlier = [...base, 1_000_000];
    assert.equal(sampleMean(base), 3);
    assert.ok(Math.abs(sampleMean(withOutlier) - 1000015 / 6) < 1e-9);
    // mediana: 3 → 3.5 (quase não se move)
    const med = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);
    assert.equal(med(base), 3);
    assert.equal(med(withOutlier), 3.5);
    assert.ok(Math.abs(med(withOutlier) - med(base)) < Math.abs(sampleMean(withOutlier) - sampleMean(base)) / 1000);

    // cauda pesada: ambos os ICs contêm a média e o IC t explode em largura
    const heavy = [-100_000, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    const t = studentTCi95(heavy)!;
    const b = bootstrapCi95(heavy, { resamples: 2000, seed: 3 })!;
    const m = sampleMean(heavy);
    assert.ok(t.low <= m && m <= t.high, 'IC t contém a média');
    assert.ok(b.low <= m && m <= b.high, 'bootstrap contém a média');
    assert.ok(t.high - t.low > 10_000, 'IC largo sob cauda pesada');
  });
});

describe('R2-12 · amostras pequenas', () => {
  it('n=3 usa t(2)=4.3027 exato; n<2 devolve null', () => {
    const xs = [1, 2, 3];
    const ci = studentTCi95(xs)!;
    // mean=2, sd=1, sem=1/√3; 2 ± 4.3027×0.57735 = [-0.4841, 4.4841]
    assert.ok(Math.abs(ci.low - -0.4841) < 1e-3, `low=${ci.low}`);
    assert.ok(Math.abs(ci.high - 4.4841) < 1e-3, `high=${ci.high}`);
    assert.equal(studentTCi95([5]), null);
    assert.equal(studentTCi95([]), null);
    assert.equal(bootstrapCi95([5]), null);
    assert.equal(welchCi95Diff([1], [2, 3]), null);
    assert.equal(pairedCi95Diff([1], [2, 3]), null);
  });
});

describe('R2-13 · população da jornada lifecycle', () => {
  it('zero censuras, amostra completa e CI sobre a jornada inteira', () => {
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      journeyMode: 'lifecycle',
    });
    assert.equal(s.incompleteCount, 0);
    assert.equal(s.statSampleSize, s.numRuns, 'CI/média sobre TODAS as jornadas');
    assert.equal(s.statPopulation, 'terminal_only');
    assert.ok(s.standardErrorUsd > 0, 'SEM positiva');
    assert.ok(s.meanCi95LowUsd < s.expectedNetUsd);
    assert.ok(s.expectedNetUsd < s.meanCi95HighUsd);
    assert.equal(s.independentSeeds, 1);
    assert.equal(s.runSeedStrategy, 'shared_stream');
    // modo legado mantém divulgação de censuras
    const legacy = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242, numRuns: 600, journeyMode: 'first_payout', maxDays: 25,
    });
    assert.equal(
      legacy.payoutCount + legacy.stopInEvalCount + legacy.stopInFundedCount + legacy.incompleteCount,
      legacy.numRuns
    );
  });
});

describe('R2-14 · consistência UI/IA/display da estatística', () => {
  it('displayModel e markup usam os MESMOS campos do summary (IC95, P25/P75, positivas)', () => {
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242, numRuns: 600, journeyMode: 'lifecycle',
    });
    const kpi = buildMonteCarloKpiDisplay(s);
    assert.ok(kpi.uncertaintyDisclosure.includes('IC95'));
    assert.ok(kpi.uncertaintyDisclosure.includes('Student-t'));
    assert.ok(kpi.uncertaintyDisclosure.includes(`n=${s.statSampleSize}`));
    assert.ok(kpi.uncertaintyDisclosure.includes(`seed ${s.seedUsed}`));
    assert.ok(kpi.uncertaintyDisclosure.length > 20);
    assert.equal(kpi.p25Net.length > 0, true);
    assert.equal(kpi.p75Net.length > 0, true);
    assert.equal(kpi.positiveOutcomePct, `${s.positiveOutcomeRatePct.toFixed(1)}%`);
    // prompt IA do módulo inclui a incerteza no markup renderizado
    const stub = () => {};
    const html = renderToStaticMarkup(
      <MonteCarloModule
        firm={firm as PropFirmPreset}
        arbitrageInputs={arb}
        hedgeFactor={F}
        desiredRiskUsd={100}
        hedgeDuringFunded={false}
        onToggleHedgeDuringFunded={stub}
        protectDoubleLoss
        onToggleProtectDoubleLoss={stub}
        requireHedgeCoverageForPayout={false}
        onToggleRequireHedgeCoverageForPayout={stub}
        funded101Enabled={false}
        onToggleFunded101={stub}
        funded101Inputs={{ shortTargetUsd: 150, remainingDrawdownUsd: 1500, stopLossPoints: 100, activeDaysTarget: 5, statisticalWinRatePct: 92 }}
        onChangeFunded101={stub}
        onConsultIntent={stub}
      />
    );
    assert.ok(html.includes('IC95'), 'linha de IC95 ausente no markup');
    assert.ok(html.includes('Student-t'), 'método do IC ausente no markup');
    assert.ok(html.includes('P25 — P75'), 'quartis ausentes no markup');
    assert.ok(html.includes('data-testid="mc-uncertainty"'), 'âncora de teste da incerteza ausente');
    // positivas > $0 presentes
    assert.ok(html.includes('positivas'), 'taxa positiva ausente no markup');
  });
});

describe('R2-15 · preservação dos cálculos econômicos do R1', () => {
  it('golden B-06 byte-exato e campos R1 intactos com os novos campos R2', () => {
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      numRuns: 200, seed: 424242, funded101Enabled: true,
      fundedShortTargetUsd: 200, fundedStopMaxUsd: 1500, journeyMode: 'first_payout',
    });
    // econômico: inalterado pelo R2
    assert.equal(s.expectedNetUsd, -2887.1, 'headline R1 byte-exato');
    assert.equal(s.stopInEvalCount, 74);
    assert.equal(s.stopInFundedCount, 20);
    assert.equal(s.payoutCount, 106);
    assert.equal(s.medianNetUsd, -4518.65);
    assert.equal(s.avgNetAtFirstPayoutUsd, s.avgPayoutNetUsd, 'campos R1 coerentes');
    // R2 apenas ADICIONA
    assert.ok(s.meanCi95LowUsd < s.expectedNetUsd);
    assert.ok(s.expectedNetUsd < s.meanCi95HighUsd);
    assert.equal(s.p25NetUsd <= s.medianNetUsd, true);
    assert.equal(s.medianNetUsd <= s.p75NetUsd, true);
    // sem collectRunNets o campo não existe (JSON legado intacto)
    assert.equal(s.runNets, undefined);
  });
});
