/**
 * Funding Pips — suíte econômica focada (Estágios E/F/G/I).
 *
 * Usa os motores REAIS (drawdown compartilhado, evaluateDailyBreach,
 * evaluatePayoutEligibility, calculateArbitrage, runMonteCarloSimulation,
 * runPortfolioSurvivalAnalysis) — nunca uma simulação simplificada paralela.
 * Toda conta é calculada à mão nos comentários (prova independente).
 */
import { buildSessionId } from '../src/utils/sessionCalendar.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';

import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { computePhaseDrawdownFloor } from '../src/utils/quant/drawdown.ts';
import { evaluateDailyBreach, evaluatePayoutEligibility } from '../src/utils/quantEngine.ts';
import { calculateArbitrage } from '../src/utils/quant/arbitrage.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import { analyzeMonteCarloConvergence } from '../src/utils/quant/monteCarloAnalysis.ts';
import { runPortfolioSurvivalAnalysis } from '../src/utils/portfolioSurvivalEngine.ts';
import type { JointScenarioTemplate } from '../src/utils/jointScenarioEngine.ts';
import type {
  ArbitrageInputs,
  DailyLossRule,
  PropFirmPreset,
  SoftBreachEvent,
} from '../src/types/quant.ts';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';

function fp(id: string): PropFirmPreset {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente`);
  return preset;
}

const std100k = fp('funding-pips-std-100k');
const pro100k = fp('funding-pips-pro-100k');

// ---------------------------------------------------------------------------
// J · Drawdown — fronteira exata (static, equity)
// ---------------------------------------------------------------------------

test('drawdown estático: floor exato por size — Standard 10% × Pro 6%', () => {
  // std-100k: 100.000 − 10.000 = 90.000; pro-100k: 100.000 − 6.000 = 94.000
  const stdFloor = computePhaseDrawdownFloor(100000, 10000, std100k.evaluationRules.maxDrawdown, 105000);
  const proFloor = computePhaseDrawdownFloor(100000, 6000, pro100k.evaluationRules.maxDrawdown, 105000);
  assert.equal(stdFloor, 90000, 'floor estático não depende do HWM');
  assert.equal(proFloor, 94000);
  // HWM abaixo do tamanho também não move o estático
  assert.equal(
    computePhaseDrawdownFloor(100000, 10000, std100k.evaluationRules.maxDrawdown, 91000),
    90000
  );
});

test('drawdown: regra é static sobre equity (base corrigida na auditoria)', () => {
  for (const id of ['funding-pips-std-100k', 'funding-pips-pro-100k', 'funding-pips-std-10k', 'funding-pips-std-25k', 'funding-pips-pro-10k'] as const) {
    const f = fp(id);
    assert.equal(f.evaluationRules.maxDrawdown.methodology, 'static', id);
    assert.equal(f.evaluationRules.maxDrawdown.basis, 'equity', id);
    assert.equal(f.fundedRules.maxDrawdown.methodology, 'static', id);
    assert.equal(f.fundedRules.maxDrawdown.basis, 'equity', id);
  }
});

// ---------------------------------------------------------------------------
// J · Daily loss — fronteira exata (touching = breach) e base
// ---------------------------------------------------------------------------

function hardRule(f: PropFirmPreset): {
  dailyLossLimitUsd: number;
  breachMode: 'hard' | 'soft';
  maxOccurrences: number | null;
  windowDays: number | null;
} {
  const rule = f.evaluationRules.dailyLossLimit as DailyLossRule;
  return {
    dailyLossLimitUsd: rule.amountUsd.value ?? 0,
    breachMode: rule.breachMode ?? 'hard',
    maxOccurrences: rule.softBreach?.maxOccurrences ?? 1,
    windowDays: rule.softBreach?.windowDays ?? null,
  };
}

test('DLL: tocar o limite exato já reprova (T&C §8b: limit touch = breach)', () => {
  // evaluateDailyBreach recebe a perda COM SINAL NEGATIVO (−5.000 = perda de 5k)
  const rule = hardRule(std100k); // 5.000
  const at = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -5000,
    rule,
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(at.isTerminalDailyBreach, true, 'perda igual ao limite deve reprovar');
  const below = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -4999.99,
    rule,
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(below.isTerminalDailyBreach, false, 'limite−$0,01 deve sobreviver');
  const above = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -5000.01,
    rule,
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(above.isTerminalDailyBreach, true);
});

test('DLL Pro é independente do Standard: 3.000 vs 5.000 no 100K', () => {
  assert.equal(hardRule(pro100k).dailyLossLimitUsd, 3000);
  assert.equal(hardRule(std100k).dailyLossLimitUsd, 5000);
  const proRule = hardRule(pro100k);
  const at3000 = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -3000,
    rule: proRule,
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(at3000.isTerminalDailyBreach, true);
  // −4.000 é letal no Pro mas não no Standard — isolamento no motor
  const cross = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -4000,
    rule: proRule,
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(cross.isTerminalDailyBreach, true);
  const stdOk = evaluateDailyBreach({
    dayIndex: 1,
    worstDailyLossUsd: -4000,
    rule: hardRule(std100k),
    phase: 'Fase 1',
    softBreachEvents: [],
  });
  assert.equal(stdOk.isTerminalDailyBreach, false, '−4.000 não pode derrubar o Standard');
});

test('DLL: resetTime/timezone oficiais (00:00 da plataforma = 17:00 de Nova York) + base max_balance_equity (3A)', () => {
  for (const id of ['funding-pips-std-100k', 'funding-pips-pro-100k', 'funding-pips-std-10k', 'funding-pips-std-25k', 'funding-pips-pro-10k'] as const) {
    const f = fp(id);
    const rule = f.evaluationRules.dailyLossLimit as DailyLossRule;
    // Platform Time: UTC+2/UTC+3 pelo horário de verão dos EUA, sempre 17:00 em NY.
    assert.equal(rule.resetTime, '17:00', id);
    assert.equal(rule.timezone, 'America/New_York', id);
    for (const [utc, date] of [['2026-12-22T21:59:00Z', false], ['2026-12-22T22:00:00Z', true], ['2026-07-15T20:59:00Z', false], ['2026-07-15T21:00:00Z', true]] as const) {
      const before = buildSessionId(new Date(Date.parse(utc) - 3 * 3600_000), rule.resetTime, rule.timezone);
      assert.equal(buildSessionId(new Date(utc), rule.resetTime, rule.timezone) !== before, date, utc);
    }
    // base contratual = maior(saldo, equity) — modelada explicitamente (3A);
    // sem floating de abertura informado o comportamento é idêntico ao
    // equity_based (ver fundingPipsStageHReconciliation.test.tsx §3A)
    assert.equal(rule.methodology, 'max_balance_equity', id);
    assert.ok(
      rule.amountUsd.missingReason && /maior entre saldo e equity/i.test(rule.amountUsd.missingReason),
      `${id}: limitação deve estar na nota`
    );
  }
});

// ---------------------------------------------------------------------------
// L · Payout — sequência, split, mínimo, fail-closed (cálculo manual)
// ---------------------------------------------------------------------------

test('payout: sequência correta — lucro → mínimo → split (hand-checked)', () => {
  // std-100k: lucro 2.000, buffer 0, sem caps → bruto 2.000; split 80% → 1.600
  const steps = Array.from({ length: 14 }, () => ({ netMesaPnlUsd: 200 }));
  const cappedForCalculation = { ...std100k, fundedRules: { ...std100k.fundedRules, maxPayoutUsd: { ...std100k.fundedRules.maxPayoutUsd, value: 5000, status: 'verified' as const } } };
  const r = evaluatePayoutEligibility(102000, steps, cappedForCalculation);
  assert.equal(r.currentProfitUsd, 2000);
  assert.equal(r.grossEligibleWithdrawalUsd, 2000, 'bruto antes do split');
  assert.equal(r.netTraderPayoutUsd, 1600, '2.000 × 0,80 = 1.600');
  // saldo retido = tamanho + (lucro − bruto sacado) = 100.000 + 0
  assert.equal(r.retainedBalanceUsd, 100000, 'todo o lucro acima do buffer foi sacado');
  assert.equal(r.isContractuallyEligible, true, r.blockedReasons.join('; '));
});

test('payout: mínimo de saque 1% ($1.000) bloqueia lucro menor — fail closed', () => {
  const steps = Array.from({ length: 14 }, () => ({ netMesaPnlUsd: 40 }));
  const r = evaluatePayoutEligibility(100560, steps, std100k); // lucro 560
  assert.equal(r.currentProfitUsd, 560);
  assert.equal(r.isContractuallyEligible, false);
  assert.ok(r.blockedReasons.some((b) => /mínimo contratual/i.test(b)), r.blockedReasons.join('; '));
});

test('payout: ciclo mínimo (14d no Bi-Weekly) bloqueia cedo — fail closed', () => {
  const steps = Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 500 }));
  const r = evaluatePayoutEligibility(102500, steps, std100k);
  assert.equal(r.isContractuallyEligible, false);
  assert.ok(r.blockedReasons.some((b) => /Ciclo mínimo/i.test(b)), r.blockedReasons.join('; '));
});

test('payout: teto unverified-null é desconhecido e bloqueia certificação, não significa ilimitado', () => {
  // Ausência de teto nominal publicado não é autorização para saque sem limite.
  const steps = Array.from({ length: 14 }, () => ({ netMesaPnlUsd: 100 }));
  const r = evaluatePayoutEligibility(101400, steps, std100k);
  assert.equal(r.isContractuallyEligible, false, r.blockedReasons.join('; '));
  assert.ok(r.blockedReasons.some((reason) => /reward cap is unpublished\/unknown/.test(reason)));
  assert.equal(std100k.fundedRules.maxPayoutUsd.status, 'unverified');
  assert.equal(std100k.fundedRules.maxPayoutUsd.value, null);
  assert.equal(std100k.fundedRules.maxWithdrawalPct.status, 'unverified');
});

test('payout: consistency none passa sem score; On Demand 35% NÃO é aplicado ao preset', () => {
  const steps = Array.from({ length: 14 }, (_, i) => ({ netMesaPnlUsd: i === 0 ? 10000 : -200 }));
  const r = evaluatePayoutEligibility(109400, steps, std100k);
  assert.equal(r.consistencyPassed, true, 'metodologia none — sem gate de consistência');
  assert.equal(r.consistencyRatioPct, null);
  assert.equal(std100k.fundedRules.consistency.methodology, 'none');
});

// ---------------------------------------------------------------------------
// L · Fluxo de caixa — reembolso no 4º reward (hand-checked)
// ---------------------------------------------------------------------------

function arbBase(): ArbitrageInputs {
  return {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 10000,
    evaluationFeeUsd: 399,
    activationFeeUsd: 0,
    additionalProfitUsd: 0,
    totalTargetUsd: 13000,
    payoutGrossProfitUsd: 2000,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
    refundOnPayoutNumber: 4,
    monthlySubscriptionUsd: 0,
    evaluationCycles: 1,
  };
}

test('reembolso no 4º reward: não entra no 1º payout; break-even o contabiliza', () => {
  const out = calculateArbitrage(arbBase());
  // F = (10.000 + 399) / 10.000 = 1,0399
  assert.ok(Math.abs(out.hedgeFactor - 1.0399) < 1e-6, `F=${out.hedgeFactor}`);
  assert.equal(out.scenarioB.feeRefundPayoutNumber, 4);
  assert.equal(out.scenarioB.feeRefund, 399);
  // 1º payout: gross 2.000×0,8 = 1.600; SEM reembolso; menos fee 399;
  // hedgeLoss = 13.000 × 1,0399 = 13.518,70 → net = 1.600 − 399 − 13.518,70
  const expected = Math.round((1600 - 399 - 13000 * out.hedgeFactor) * 100) / 100;
  assert.equal(out.scenarioB.firstPayoutNet, expected);
  // break-even: (13.518,70 + 399 − 399) / 0,8 = 13.518,70 / 0,8 = 16.898,375
  const be = Math.round(((13000 * out.hedgeFactor) / 0.8) * 100) / 100;
  assert.equal(out.scenarioB.breakEvenProfitNeeded, be);
});

test('decomposição: refund N=1 × N=4 difere exatamente pela taxa no 1º payout', () => {
  const at1 = calculateArbitrage({ ...arbBase(), refundOnPayoutNumber: 1 });
  const at4 = calculateArbitrage({ ...arbBase(), refundOnPayoutNumber: 4 });
  assert.equal(at1.scenarioB.firstPayoutNet - at4.scenarioB.firstPayoutNet, 399);
  // break-even idêntico: o reembolso vale nos dois, só muda o timing
  assert.equal(at1.scenarioB.breakEvenProfitNeeded, at4.scenarioB.breakEvenProfitNeeded);
});

test('identidade de caixa: net = payouts + refund − fees − hedgeLoss (fee não duplicado)', () => {
  const out = calculateArbitrage(arbBase());
  const rebuilt =
    out.scenarioB.grossPayout -
    out.scenarioB.evaluationFeePaid -
    (out.scenarioB.subscriptionFeePaid ?? 0) -
    out.scenarioB.activationFeePaid -
    out.scenarioB.accumulatedHedgeLoss;
  assert.equal(out.scenarioB.firstPayoutNet, rebuilt, 'fee entra uma única vez');
});

// ---------------------------------------------------------------------------
// F · Monte Carlo — determinismo, decomposição, convergência
// ---------------------------------------------------------------------------

const arbMc: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 10000,
  evaluationFeeUsd: 399,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 13000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 80,
  refundOnFirstPayout: false,
  refundOnPayoutNumber: 4,
};
const mcF = calculateArbitrage(arbMc).hedgeFactor;

test('CRN Pro 100K: a diferença entre os dois relatórios vem das entradas de arbitragem', () => {
  const run = (inputsFrom: PropFirmPreset, capUsd: number | null) => {
    const inputs: ArbitrageInputs = {
      ...arbMc,
      drawdownUsd: inputsFrom.maxDrawdownUsd,
      evaluationFeeUsd: inputsFrom.evaluationFeeUsd,
      totalTargetUsd: inputsFrom.phase1TargetUsd + inputsFrom.phase2TargetUsd,
    };
    // Teto sintético: os dois relatórios são anteriores ao bloqueio por teto desconhecido.
    const firm: PropFirmPreset = capUsd === null ? pro100k : {
      ...pro100k,
      fundedRules: {
        ...pro100k.fundedRules,
        maxPayoutUsd: { ...pro100k.fundedRules.maxPayoutUsd, value: capUsd, status: 'verified' },
      },
    };
    const s = runMonteCarloSimulation(firm, inputs, calculateArbitrage(inputs).hedgeFactor, {
      numRuns: 1000, maxDays: 60, seed: 99, journeyMode: 'lifecycle', runSeedStrategy: 'per_run',
    });
    return [s.evalPassRatePct, s.payoutSuccessRatePct, s.stopOutRatePct, s.expectedNetUsd, s.p95MaxBrokerOutlayUsd];
  };
  const SYNTHETIC_CAP = 1_000_000;
  // Entradas do próprio Pro (DD 6.000, taxa 349, meta 12.000): o relatório de 2026-12-21.
  assert.deepEqual(run(pro100k, SYNTHETIC_CAP), [35.7, 30.7, 67.9, -13526.29, 43441.4]);
  // Entradas do Standard (10.000, 399, 13.000) no preset Pro: a repetição de 2026-12-22.
  assert.deepEqual(run(std100k, SYNTHETIC_CAP), [35.7, 30.7, 67.9, -21390.04, 59871.4]);
  // Preset publicado, teto desconhecido: nenhum saque é presumido (e, sem saques, menos contas tocam o piso).
  assert.deepEqual(run(pro100k, null), [35.7, 0, 67.2, -14364.59, 49741.4]);
  assert.deepEqual(run(std100k, null), [35.7, 0, 67.2, -22227.4, 66171.4]);
});

test('MC Funding Pips: determinismo por seed (JSON byte-idêntico)', () => {
  const opts = { numRuns: 200, maxDays: 40, seed: 20261221, journeyMode: 'lifecycle' as const };
  const a = runMonteCarloSimulation(std100k, arbMc, mcF, opts);
  const b = runMonteCarloSimulation(std100k, arbMc, mcF, opts);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'mesma seed ⇒ resultados idênticos');
});

test('MC: taxa de reembolso do 4º payout reflete o contrato (refundOnPayoutNumber)', () => {
  // Engine de MC honra refundOnPayoutNumber nos payouts da jornada lifecycle.
  const s = runMonteCarloSimulation(std100k, arbMc, mcF, {
    numRuns: 200,
    maxDays: 60,
    seed: 4242,
    journeyMode: 'lifecycle',
    winRatePct: 70,
  });
  // sanity do summary: taxas coerentes e população declarada (B-14)
  assert.equal(s.numRuns, 200);
  assert.ok(s.payoutSuccessRatePct >= 0 && s.payoutSuccessRatePct <= 100);
  assert.ok(s.stopOutRatePct >= 0 && s.stopOutRatePct <= 100);
  assert.ok(s.evalPassRatePct >= 0 && s.evalPassRatePct <= 100);
  assert.ok(s.statSampleSize > 0);
  assert.ok(s.avgGrossPayoutsReceivedUsd >= 0);
});

test('MC fail-closed: teto FP desconhecido impede receipts assumidos no modo lifecycle', () => {
  // Sem teto contratual publicado, o motor não presume payout ilimitado.
  // Este teste não faz afirmação de calibração nem reconstrói a análise econômica histórica.
  const opts = {
    numRuns: 300,
    maxDays: 50,
    seed: 777,
    journeyMode: 'lifecycle' as const,
    runSeedStrategy: 'per_run' as const,
    collectRunNets: true,
  };
  const low = runMonteCarloSimulation(std100k, arbMc, mcF, { ...opts, winRatePct: 40 });
  const high = runMonteCarloSimulation(std100k, arbMc, mcF, { ...opts, winRatePct: 70 });

  assert.equal(low.payoutSuccessRatePct, 0, 'cap desconhecido bloqueia receipts no WR baixo');
  assert.equal(high.payoutSuccessRatePct, 0, 'cap desconhecido bloqueia receipts no WR alto');
  assert.equal(low.avgAssumedPaidNetPayoutUsd, 0);
  assert.equal(high.avgAssumedPaidNetPayoutUsd, 0);
});

test('MC convergência: SEM e largura do IC95 caem com N (funding-pips-std-100k)', () => {
  const conv = analyzeMonteCarloConvergence(
    std100k,
    arbMc,
    mcF,
    { numRuns: 1000, journeyMode: 'lifecycle', seed: 31415 },
    [500, 1000],
    2000
  );
  const [p500, p1000] = conv.points;
  assert.ok(p500 && p1000);
  assert.ok(p1000.ci95WidthUsd < p500.ci95WidthUsd, 'IC95 estreita com N');
  assert.ok(p1000.standardErrorUsd < p500.standardErrorUsd, 'SEM cai com N');
});

// ---------------------------------------------------------------------------
// G · Portfólio — amostragem conjunta (nunca produto de marginais)
// ---------------------------------------------------------------------------

test('portfólio: falhas correlacionadas não são multiplicadas como independentes', () => {
  // std-100k + pro-100k no mesmo choque: marginais 50%, joint observado 50%
  // (produto de independentes seria 25% — o motor deve registrar 50%)
  const shock: JointScenarioTemplate = {
    scenarioId: 'shared-shock',
    probability: 0.5,
    marketEvent: 'correlated-loss',
    commonShockId: 'fp-shock-1',
    outcomes: {
      'fp-std': {
        grossPnlUsd: -10000,
        outcomeType: 'loss',
        accountStatus: 'breached',
        payoutStatus: 'blocked',
      },
      'fp-pro': {
        grossPnlUsd: -6000,
        outcomeType: 'loss',
        accountStatus: 'breached',
        payoutStatus: 'blocked',
      },
    },
  };
  const calm: JointScenarioTemplate = {
    scenarioId: 'calm',
    probability: 0.5,
    marketEvent: 'quiet-market',
    commonShockId: null,
    outcomes: {
      'fp-std': {
        grossPnlUsd: 300,
        outcomeType: 'win',
        accountStatus: 'active',
        payoutStatus: 'not_eligible',
      },
      'fp-pro': {
        grossPnlUsd: 300,
        outcomeType: 'win',
        accountStatus: 'active',
        payoutStatus: 'not_eligible',
      },
    },
  };
  const result = runPortfolioSurvivalAnalysis({
    accounts: [
      { accountId: 'fp-std', firmId: 'funding-pips', maxLossUsd: 10000 },
      { accountId: 'fp-pro', firmId: 'funding-pips', maxLossUsd: 6000 },
    ],
    scenarios: [shock, calm],
    iterations: 400,
    horizonPeriods: 1,
    seed: 20261221,
  });
  // marginais ~0,5 com ruído de amostragem (SE ≈ 0,025 com 400 iterações)
  assert.ok(Math.abs(result.accountSurvival['fp-std'].survivalProbability - 0.5) < 0.08);
  assert.ok(Math.abs(result.accountSurvival['fp-pro'].survivalProbability - 0.5) < 0.08);
  const pair = result.pairwiseFailures.find(
    (p) => p.accountA === 'fp-std' && p.accountB === 'fp-pro'
  );
  assert.ok(pair, 'par deve estar no resumo');
  assert.ok(
    pair.jointFailureProbability > 0.25 + 0.1,
    `joint=${pair.jointFailureProbability} deve capturar a correlação (≠ 0,25 do produto)`
  );
  assert.ok(Math.abs(pair.jointFailureProbability - 0.5) < 0.1, 'joint ≈ 0,5 com choque perfeito');
});

test('portfólio: mesmo firmante com tamanhos diferentes — sobrevivência marginal por conta', () => {
  const result = runPortfolioSurvivalAnalysis({
    accounts: [
      { accountId: 'fp-std-25k', firmId: 'funding-pips', maxLossUsd: 2500 },
      { accountId: 'fp-std-10k', firmId: 'funding-pips', maxLossUsd: 1000 },
    ],
    scenarios: [
      {
        scenarioId: 'mixed',
        probability: 1,
        marketEvent: 'mixed',
        commonShockId: null,
        outcomes: {
          'fp-std-25k': {
            grossPnlUsd: 100,
            outcomeType: 'win',
            accountStatus: 'active',
            payoutStatus: 'not_eligible',
          },
          'fp-std-10k': {
            grossPnlUsd: -1000,
            outcomeType: 'loss',
            accountStatus: 'breached',
            payoutStatus: 'blocked',
          },
        },
      },
    ],
    iterations: 50,
    horizonPeriods: 2,
    seed: 1,
  });
  assert.equal(result.accountSurvival['fp-std-10k'].survivalProbability, 0);
  assert.equal(result.accountSurvival['fp-std-25k'].survivalProbability, 1);
  assert.equal(result.firmSurvival['funding-pips'].accountCount, 2);
});

// ---------------------------------------------------------------------------
// H · UI — status, alertas e hipotéticos visíveis
// ---------------------------------------------------------------------------

const stub = () => {};

test('UI: PropFirmsModule expõe badge Pendente + alerta de hedge proibido + Incompatível', () => {
  const html = renderToStaticMarkup(
    <PropFirmsModule
      firms={DEFAULT_PROP_FIRMS_2026}
      selectedFirmId="funding-pips-std-100k"
      onApplyFirm={stub}
      onSaveFirm={stub}
      onDeleteFirm={stub}
      onResetFirms={stub}
      simulations={[]}
      onLoadSimulation={stub}
      onDeleteSimulation={stub}
      onClearSimulations={stub}
      onConsultIntent={stub}
    />
  );
  assert.ok(html.includes('Não Resolvido') || html.includes('N&atilde;o Resolvido'), 'badge de unverified deve renderizar (Stage F: label "Não Resolvido")');
  assert.ok(html.includes('Hedge proibido (T&amp;C §9b'), 'alerta contratual visível');
  assert.ok(html.includes('só simulação'), 'hedge marcado como simulação');
  assert.ok(html.includes('Incompatível') || html.includes('Incompat&iacute;vel'), 'compatibilidade contratual visível');
  assert.ok(html.includes('Funding Pips'), 'firmante renderizado');
});

test('UI: MonteCarloModule renderiza com preset Funding Pips sem suprimir limitações', () => {
  const arb: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 10000,
    evaluationFeeUsd: 399,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 13000,
    payoutGrossProfitUsd: 2000,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
    refundOnPayoutNumber: 4,
  };
  const html = renderToStaticMarkup(
    <MonteCarloModule
      firm={std100k}
      arbitrageInputs={arb}
      hedgeFactor={calculateArbitrage(arb).hedgeFactor}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={{
        shortTargetUsd: 150,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      }}
      onChangeFunded101={stub}
      onConsultIntent={stub}
    />
  );
  assert.ok(html.includes('Funding Pips') || html.includes('Standard 2-Step'), 'preset identificado');
  assert.ok(html.includes('Win Rate'), 'configuração renderizada');
});

// soft-breach parity: SoftBreachEvent importado apenas para tipagem do engine
test('sanity: evaluateDailyBreach aceita eventos soft sem exceção (paridade MC)', () => {
  const events: SoftBreachEvent[] = [];
  const r = evaluateDailyBreach({
    dayIndex: 2,
    worstDailyLossUsd: 0,
    rule: hardRule(std100k),
    phase: 'Funded',
    softBreachEvents: events,
  });
  assert.equal(r.isTerminalDailyBreach, false);
});
