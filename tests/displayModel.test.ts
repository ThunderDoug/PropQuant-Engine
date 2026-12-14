import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildMonteCarloKpiDisplay } from '../src/components/monteCarlo/displayModel.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import {
  ArbitrageInputs,
} from '../src/types/quant.ts';
import {
  calculateArbitrage,
  formatUsd,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

// ---------------------------------------------------------------------------
// B-07 · Testes de UI: displayModels puros (sem DOM — o repo não tem jsdom).
// Critério: um número vindo do engine aparece formatado no valor exibido.
// ---------------------------------------------------------------------------
describe('B-07 · MonteCarlo displayModel (puro)', () => {
  it('engine → display: números do MC aparecem formatados no KPI strip', () => {
    const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(firm);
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
    const out = calculateArbitrage(arb);
    const summary = runMonteCarloSimulation(firm, arb, out.hedgeFactor, {
      numRuns: 200,
      seed: 424242,
      funded101Enabled: true,
      fundedShortTargetUsd: 200,
      fundedStopMaxUsd: 1500,
    });
    const kpi = buildMonteCarloKpiDisplay(summary);

    // Golden congelado (mesma seed do teste de determinismo do engine):
    // payout 53 → '53.0%' etc. — número do engine → string exibida.
    assert.equal(kpi.payoutSuccessPct, '53.0%');
    assert.equal(kpi.evalPassPct, '63.0%');
    assert.equal(kpi.stopOutPct, '47.0%');
    assert.equal(kpi.expectedNet, '-$2.540,08');
    assert.equal(kpi.negativeOutcomePct, '38.0%');
    assert.equal(kpi.p95Outlay, '$8.358,11');
    assert.equal(kpi.avgDays, '6.6d');

    // Invariante: o display é sempre o formato do valor do engine.
    assert.equal(kpi.payoutSuccessPct, `${summary.payoutSuccessRatePct.toFixed(1)}%`);
    assert.equal(kpi.evalPassPct, `${summary.evalPassRatePct.toFixed(1)}%`);
    assert.equal(kpi.expectedNet, formatUsd(summary.expectedNetUsd, true));
    assert.equal(kpi.medianNet, formatUsd(summary.medianNetUsd, true));
    assert.equal(kpi.p95Outlay, formatUsd(summary.p95MaxBrokerOutlayUsd));
    assert.equal(kpi.expectedNetIsPositive, summary.expectedNetUsd >= 0);
    assert.equal(kpi.negativeOutcomeIsLow, summary.negativeOutcomeRatePct <= 5);
    assert.match(kpi.payoutSuccessPct, /^\d+\.\d%$/);
    assert.match(kpi.avgDays, /^\d+\.\dd$/);
  });
});
