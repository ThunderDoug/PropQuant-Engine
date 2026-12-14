import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildArbitrageContractNotices,
  buildArbitrageScenarioDisplay,
} from '../src/components/arbitrage/displayModel.ts';
import {
  buildContractWarningDisplay,
  buildMonteCarloKpiDisplay,
} from '../src/components/monteCarlo/displayModel.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import {
  ArbitrageInputs,
} from '../src/types/quant.ts';
import {
  buildFirmPreset,
  makeDailyLossRule,
  validateFirmContract,
} from '../src/utils/contractual.ts';
import {
  calculateArbitrage,
  formatUsd,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

// ---------------------------------------------------------------------------
// B-07 · Testes de UI: displayModels puros (sem DOM — o repo não tem jsdom).
// Critério: um número vindo do engine aparece formatado no valor exibido.
// ---------------------------------------------------------------------------
const testArb: ArbitrageInputs = {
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

  it('flags de contrato (unverifiedWarnings) viram os avisos corretos', () => {
    // Fxify Expert: warning real (base do teto não verificada — B-04/Q-09).
    const fxify = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fxify-futures-expert-50k');
    assert.ok(fxify);
    const validation = validateFirmContract(fxify);
    assert.ok(validation.unverifiedWarnings.length > 0, 'fxify deve ter warnings');

    const disp = buildContractWarningDisplay(validation.unverifiedWarnings);
    assert.equal(disp.show, true);
    assert.ok(disp.message.includes(validation.unverifiedWarnings[0]!));
    assert.ok(
      disp.message.endsWith('Os resultados são estimativas — confirme as regras no site do firmante.')
    );
    // Junção de múltiplos warnings (lista sintética — nem todo firm tem 2+).
    const multi = buildContractWarningDisplay(['aviso um', 'aviso dois']);
    assert.equal(multi.show, true);
    assert.ok(multi.message.startsWith('aviso um · aviso dois'));

    // Lista vazia → aviso escondido e mensagem vazia (sem JSX fantasma).
    const empty = buildContractWarningDisplay([]);
    assert.equal(empty.show, false);
    assert.equal(empty.message, '');
  });
});

describe('B-07 · Arbitrage displayModel (puro)', () => {
  it('engine → display: números dos Cenários A/B aparecem formatados', () => {
    const outputs = calculateArbitrage(testArb);
    const d = buildArbitrageScenarioDisplay(outputs, false);

    // Golden congelado (arbitragem fixa): número do engine → string exibida.
    assert.equal(d.scenarioA.propFirmLoss, '-$2.000,00');
    assert.equal(d.scenarioA.feeCost, '-$98,00');
    assert.equal(d.scenarioA.brokerGain, '+$2.248,00');
    assert.equal(d.scenarioA.netResult, '+$150,00');
    assert.equal(d.scenarioB.accumulatedHedgeLoss, '-$3.372,00');
    assert.equal(d.scenarioB.grossPayout, '+$1.800,00');
    assert.equal(d.scenarioB.feeRefund, '$0,00');
    assert.equal(d.scenarioB.firstPayoutNet, '-$1.670,00');
    assert.equal(d.scenarioB.firstPayoutNetIsNegative, true);
    assert.equal(d.scenarioB.subsequentPayoutNet, '+$1.800,00');
    assert.equal(d.scenarioB.breakEvenProfitNeeded, '$3.855,56');
    assert.equal(d.scenarioB.showActivationFee, false); // activationFee 0

    // fee_only força $0,00 no lugar da perda da mesa.
    const feeOnly = buildArbitrageScenarioDisplay(outputs, true);
    assert.equal(feeOnly.scenarioA.propFirmLoss, '$0,00');

    // Invariante: display == formato do número do engine.
    assert.equal(d.scenarioA.netResult, formatUsd(outputs.scenarioA.netResult, true));
    assert.equal(
      d.scenarioB.firstPayoutNet,
      formatUsd(outputs.scenarioB.firstPayoutNet, true)
    );
  });
});

describe('B-07 · Arbitrage notices (flags de contrato → banners)', () => {
  it('validação ausente/incompleta/verificável vira o banner correto', () => {
    // Sem validação → nenhum banner (não há JSX fantasma).
    const none = buildArbitrageContractNotices(null);
    assert.equal(none.missing.show, false);
    assert.equal(none.missing.message, '');
    assert.equal(none.unverified.show, false);
    assert.equal(none.unverified.message, '');

    // Contrato incompleto (buffer ausente, fail-closed) → banner vermelho/âmbar.
    const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(base);
    const incomplete = buildFirmPreset({
      ...base,
      evaluationRules: {
        ...base.evaluationRules,
        dailyLossLimit: makeDailyLossRule(null, 'unknown', 'missing'),
      },
    });
    const missing = buildArbitrageContractNotices(validateFirmContract(incomplete));
    assert.equal(missing.missing.show, true);
    assert.ok(missing.missing.message.includes('Daily Loss na Avaliação'));
    assert.ok(missing.missing.message.includes('Revise os valores manualmente'));

    // Contrato completo mas com warnings (fxify, B-04) → banner de estimativas.
    const fxify = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fxify-futures-expert-50k');
    assert.ok(fxify);
    const unverified = buildArbitrageContractNotices(validateFirmContract(fxify));
    assert.equal(unverified.unverified.show, true);
    assert.ok(
      unverified.unverified.message.endsWith(
        'confirme as regras no site do firmante antes de operar.'
      )
    );
    assert.equal(unverified.missing.show, false, 'fxify não tem campos críticos ausentes');
  });
});
