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
import {
  buildAccountContractBadge,
  buildPhase11KpiDisplay,
  extractModelingNotes,
  formatPct,
} from '../src/components/portfolioQuant/displayModel.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import {
  runPathDependentPortfolioMonteCarlo,
  type PathDependentJointScenario,
  type PathDependentPortfolioAccount,
} from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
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
      journeyMode: 'first_payout', // R1: golden de display do modo legado
    });
    const kpi = buildMonteCarloKpiDisplay(summary);

    // Golden congelado (mesma seed do teste de determinismo do engine):
    // payout 53 → '53.0%' etc. — número do engine → string exibida.
    assert.equal(kpi.payoutSuccessPct, '53.0%');
    assert.equal(kpi.evalPassPct, '63.0%');
    assert.equal(kpi.stopOutPct, '47.0%');
    // R1 · rebaseline de valores (contabilidade corrigida — ver
    // docs/audit/r1-economic-result-semantics-and-correction.md);
    // classificações idênticas às pré-R1.
    assert.equal(kpi.expectedNet, '-$2.887,10');
    assert.equal(kpi.negativeOutcomePct, '63.0%');
    assert.equal(kpi.p95Outlay, '$6.415,47');
    assert.equal(kpi.avgDays, '6.6d');

    // Invariante: o display é sempre o formato do valor do engine.
    assert.equal(kpi.payoutSuccessPct, `${summary.payoutSuccessRatePct.toFixed(1)}%`);
    assert.equal(kpi.evalPassPct, `${summary.evalPassRatePct.toFixed(1)}%`);
    assert.equal(kpi.expectedNet, formatUsd(summary.expectedNetUsd, true));
    assert.equal(kpi.medianNet, formatUsd(summary.medianNetUsd, true));
    assert.equal(kpi.p95Outlay, formatUsd(summary.p95MaxBrokerOutlayUsd));
    assert.equal(kpi.expectedNetIsPositive, summary.expectedNetUsd >= 0);
    assert.equal(kpi.negativeOutcomeIsLow, summary.negativeOutcomeRatePct <= 5);
    // Ciclo F · B: rótulo honesto (sem EV enganoso) + divulgação da população.
    // R1: o rótulo do modo legado passa a nomear "1º Payout" — nenhum número
    // é exibido sem dizer QUAL estimativa ele representa.
    // R3.5: em 'first_payout' a média usa TODOS os runs (mesmo denominador da
    // taxa de sucesso) — o rótulo e a divulgação dizem isso, e não prometem
    // mais "runs terminais" nem "censurados excluídos".
    assert.equal(kpi.expectedNetLabel, 'Média do Líquido (1º Payout · todos os runs)');
    assert.match(kpi.statDisclosure, /200 de 200 runs \(todos incluídos/);
    assert.match(kpi.statDisclosure, /sem payout no horizonte/);
    assert.doesNotMatch(kpi.statDisclosure, /censurados excluídos/);
    assert.match(kpi.payoutSuccessPct, /^\d+\.\d%$/);
    assert.match(kpi.avgDays, /^\d+\.\dd$/);
  });

  it('flags de contrato (unverifiedWarnings) viram os avisos corretos', () => {
    // UProfit DAY: warning real (SafetyNet sem confirmação para a DAY 2.0).
    const uprofit = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'uprofit-day-eod-50k');
    assert.ok(uprofit);
    const validation = validateFirmContract(uprofit);
    assert.ok(validation.unverifiedWarnings.length > 0, 'uprofit deve ter warnings');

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

    // Contrato completo mas com warnings (uprofit, SafetyNet) → banner de estimativas.
    const uprofit = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'uprofit-day-eod-50k');
    assert.ok(uprofit);
    const unverified = buildArbitrageContractNotices(validateFirmContract(uprofit));
    assert.equal(unverified.unverified.show, true);
    assert.ok(
      unverified.unverified.message.endsWith(
        'confirme as regras no site do firmante antes de operar.'
      )
    );
    assert.equal(unverified.missing.show, false, 'uprofit não tem campos críticos ausentes');
  });

  it('B-13: aviso de hedge perfeito é sempre exibido (Q-06)', () => {
    const none = buildArbitrageContractNotices(null);
    assert.equal(none.hedgePerfect.show, true);
    assert.match(none.hedgePerfect.message, /hedge perfeito/i);
    assert.match(none.hedgePerfect.message, /espelho exato/i);
    // Não depende de validação de contrato — sempre visível.
    const fxify = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fxify-futures-expert-50k');
    assert.ok(fxify);
    const withValidation = buildArbitrageContractNotices(validateFirmContract(fxify));
    assert.equal(withValidation.hedgePerfect.show, true);
  });
});

describe('B-07 · PortfolioQuant displayModel (puro — KPI Fase 11)', () => {
  it('engine → display: números da Fase 11 aparecem formatados no KPI strip', () => {
    // Setup mínimo espelhando tests/pathDependentPortfolioMonteCarloEngine.test.ts.
    const original = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
    assert.ok(original);
    const firm = {
      ...original,
      evaluationRules: {
        ...original.evaluationRules,
        phase1TargetUsd: { ...original.evaluationRules.phase1TargetUsd, value: 1000, status: 'verified' as const },
        minTradingDays: { ...original.evaluationRules.minTradingDays, value: 1, status: 'verified' as const },
        consistency: { ...original.evaluationRules.consistency, methodology: 'none' as const },
        dailyLossLimit: { ...original.evaluationRules.dailyLossLimit, methodology: 'none' as const },
        maxDrawdown: {
          ...original.evaluationRules.maxDrawdown,
          methodology: 'static' as const,
          amountUsd: { ...original.evaluationRules.maxDrawdown.amountUsd, value: 1000, status: 'verified' as const },
          basis: 'balance' as const,
        },
      },
      fundedRules: {
        ...original.fundedRules,
        dailyLossLimit: { ...original.fundedRules.dailyLossLimit, methodology: 'none' as const },
        maxDrawdown: {
          ...original.fundedRules.maxDrawdown,
          methodology: 'static' as const,
          amountUsd: { ...original.fundedRules.maxDrawdown.amountUsd, value: 1000, status: 'verified' as const },
          basis: 'balance' as const,
        },
      },
    };
    const account: PathDependentPortfolioAccount = {
      accountId: 'A-1',
      firm,
      initialPhase: 'evaluation_phase_1',
      hedgeRatio: 1,
    };
    const scenario: PathDependentJointScenario = {
      scenarioId: 'up-day',
      probability: 1,
      marketEvent: 'single test market event',
      outcomes: {
        'A-1': {
          grossPnlUsd: 25,
          outcomeType: 'win',
          accountStatus: 'active',
          payoutStatus: 'not_eligible',
        },
      },
      accountPaths: { 'A-1': { sessionId: 'session-1' } },
    };
    const data = runPathDependentPortfolioMonteCarlo({
      accounts: [account],
      scenarios: [scenario],
      iterations: 20,
      horizonPeriods: 3,
      seed: 12345,
      availableCashUsd: 100,
    });

    const kpi = buildPhase11KpiDisplay(data, { horizonPeriods: 3, availableCashUsd: 100 });

    // Golden do engine (seed 12345): sobrevivência 1 → '100.0%'.
    assert.equal(data.portfolioSurvivalProbability, 1);
    assert.equal(kpi.survivalPct, '100.0%');
    assert.equal(kpi.stopPct, formatPct(data.portfolioStopProbability));

    // Invariante: display == formato do número do engine.
    assert.equal(kpi.externalP95, formatUsd(data.externalCapitalRequiredP95Usd));
    assert.equal(kpi.externalP50, formatUsd(data.externalCapitalRequiredP50Usd));
    assert.equal(kpi.externalMax, formatUsd(data.maximumExternalCapitalRequiredUsd));
    assert.equal(kpi.endingCashP50, formatUsd(data.endingCashBalanceP50Usd));
    // B-08: headline = pico; cumulativa em detalhe (o campo antigo continua
    // existindo como alias da cumulativa no engine).
    assert.equal(kpi.payoutOpportunityPeak, formatUsd(data.expectedPeakContractualPayoutOpportunityUsd));
    assert.equal(
      kpi.payoutOpportunityCumulative,
      formatUsd(data.expectedCumulativeContractualPayoutOpportunityUsd)
    );
    assert.equal(
      data.expectedContractualPayoutOpportunityUsd,
      data.expectedCumulativeContractualPayoutOpportunityUsd
    );
    assert.equal(kpi.opportunityProbability, formatPct(data.payoutOpportunityProbability));
    assert.equal(kpi.realizedPayout, formatUsd(data.expectedRealizedPayoutUsd));
    assert.equal(kpi.avgPeriods, data.averagePeriodsSimulated.toFixed(1));
    assert.equal(kpi.endingCashIsHealthy, data.endingCashBalanceP50Usd >= 100);
    assert.match(kpi.survivalPct, /^\d+\.\d%$/);
  });
});

describe('B-07 · PortfolioQuant badge (flag de contrato → aviso)', () => {
  it('isCompleteForSimulation=false vira o badge Contrato incompleto', () => {
    const base = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
    assert.ok(base);

    // Contrato completo → badge escondido, rótulo vazio.
    const complete = buildAccountContractBadge(validateFirmContract(base));
    assert.equal(complete.show, false);
    assert.equal(complete.label, '');

    // Contrato incompleto (DDL de avaliação ausente) → badge visível.
    const incomplete = buildFirmPreset({
      ...base,
      evaluationRules: {
        ...base.evaluationRules,
        dailyLossLimit: makeDailyLossRule(null, 'unknown', 'missing'),
      },
    });
    const badge = buildAccountContractBadge(validateFirmContract(incomplete));
    assert.equal(badge.show, true);
    assert.equal(badge.label, 'Contrato incompleto');
  });
});

describe('B-24 · modelingNotes extraídas para apresentação', () => {
  it('extrai as notas de um resultado shape-compatible (fixtures dos 3 engines)', () => {
    const lifecycleNotes = [
      'Scenario order is chronological and deterministic; no Monte Carlo sampling is performed by this lifecycle replay.',
      'A payout opportunity is not cash. Only explicit realizedPayoutUsd is recorded as received and deducted from account balance.',
    ];
    assert.deepEqual(extractModelingNotes({ modelingNotes: lifecycleNotes }), lifecycleNotes);
    assert.deepEqual(extractModelingNotes({ modelingNotes: ['única'] }), ['única']);
  });

  it('ausente, não-array ou membros sujos → [] ou filtrado (fail-safe de apresentação)', () => {
    assert.deepEqual(extractModelingNotes(null), []);
    assert.deepEqual(extractModelingNotes(undefined), []);
    assert.deepEqual(extractModelingNotes({}), []);
    assert.deepEqual(extractModelingNotes({ modelingNotes: 'nope' }), []);
    assert.deepEqual(extractModelingNotes({ modelingNotes: 42 }), []);
    assert.deepEqual(
      extractModelingNotes({ modelingNotes: ['ok', 42, '   ', null, 'também ok'] }),
      ['ok', 'também ok']
    );
  });

  it('resultado REAL do Phase 11 (pathDependent) tem notas não vazias', () => {
    const firm = DEFAULT_PROP_FIRMS_2026[0]!;
    const account: PathDependentPortfolioAccount = {
      accountId: 'A-1',
      firm,
      initialPhase: 'evaluation_phase_1',
      hedgeRatio: 1,
    };
    const scenario: PathDependentJointScenario = {
      scenarioId: 'up-day',
      probability: 1,
      marketEvent: 'single test market event',
      outcomes: {
        'A-1': {
          grossPnlUsd: 25,
          outcomeType: 'win',
          accountStatus: 'active',
          payoutStatus: 'not_eligible',
        },
      },
      accountPaths: { 'A-1': { sessionId: 'session-1' } },
    };
    const data = runPathDependentPortfolioMonteCarlo({
      accounts: [account],
      scenarios: [scenario],
      iterations: 5,
      horizonPeriods: 2,
      seed: 12345,
      availableCashUsd: 100,
    });
    const notes = extractModelingNotes(data);
    assert.ok(notes.length >= 5, `esperava notas do engine, veio ${notes.length}`);
    for (const note of notes) assert.equal(typeof note, 'string');
  });
});
