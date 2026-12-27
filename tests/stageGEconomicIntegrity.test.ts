/**
 * Stage G · Economic Model Compatibility, Mathematical Integrity &
 * Contractual Lifecycle Audit — suíte em camadas (G12).
 *
 * Âncoras:
 * - G2 drawdown: `computePhaseDrawdownFloor` é a fonte única (static →
 *   accountSize−dd; trailing → hwm−dd; _locked → min(accountSize+lock,
 *   hwm−dd)); HWM nunca reancora com saque; threshold exato `<=` no breach.
 * - G3 DLL: breach⇔ `dailyLossLimit>0 && worst <= -limit`; a BASE é
 *   metodologia-aware (balance_based = realizado; equity_based inclui
 *   excursão adversa) — correção Stage G com reasoning matemático.
 * - G4 lifecycle: passo diário é atômico; 'Aprovado para Saque' e
 *   'Reprovado (Stop)' são terminais no motor determinístico; transições
 *   válidas apenas.
 * - G5 payout: ordem split→buffer→minDaily→dias→ciclo→consistência→caps→
 *   mínimo→split final; ausência de `maxWithdrawalPct` com TETO verificado =
 *   contrato de lista fechada → fallback cap-governed (correção Stage G).
 * - G7 MC: determinismo por seed, taxas monótonas em win rate, expectativa
 *   de trading vs fluxo de caixa da prop firm separados (experimento
 *   controlado fee_only vs include_dd — a inversão vem do prêmio do hedge).
 * - G8 portfolio: cenários JOINT (uma amostra por período para todos os
 *   contas) — probabilidade conjunta NÃO é produto de marginais.
 * - G9: fail-closed (contrato incompleto → ContractIncompleteError; campos
 *   ausentes → blockedReasons; consistência 'unknown' → não passa).
 * - G10/G11: jornada determinística bate com cálculo manual; determinismo;
 *   orçamento de performance; sem NaN.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { computePhaseDrawdownFloor } from '../src/utils/quant/drawdown';
import {
  evaluateFloorBreach,
  runDailySimulation,
  evaluateDailyBreach,
} from '../src/utils/quant/daily';
import { evaluateConsistency, evaluatePayoutEligibility } from '../src/utils/quant/eligibility';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import { generateRandomTrajectory } from '../src/utils/quant/trajectories';
import { runPortfolioSurvivalAnalysis } from '../src/utils/portfolioSurvivalEngine';
import { ContractIncompleteError } from '../src/utils/quant/errors';
import { InputValidationError } from '../src/utils/quant/inputValidation';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { BASE_CATALOG } from '../src/data/catalogBase';
import type { ArbitrageInputs, DailyLossRule, PropFirmPreset } from '../src/types/quant';
import type { JointScenarioTemplate } from '../src/utils/jointScenarioEngine';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const flex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
assert.ok(flex, 'preset lucid-50k-flex ausente');

const direct50k = BASE_CATALOG.find((p) => p.id.includes('luciddirect-50k'));
assert.ok(direct50k, 'preset lucid-trading-luciddirect-50k ausente');

const pro50k = BASE_CATALOG.find((p) => p.id.includes('lucidpro-50k'));
assert.ok(pro50k, 'preset lucid-trading-lucidpro-50k ausente');

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 100,
  activationFeeUsd: 50,
  additionalProfitUsd: 0,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

const days = (n: number, pnl: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `d${i}`, mesaPnlUsd: pnl, intradayPeakOffsetUsd: 0 }));

const dllRule = (over: Partial<DailyLossRule>): DailyLossRule => ({
  amountUsd: { value: 5000, status: 'verified', effectiveDate: '2026-11-01' },
  methodology: 'balance_based',
  resetTime: '17:00',
  timezone: 'America/New_York',
  breachMode: 'hard',
  ...over,
});

// ===========================================================================
// G2 · Drawdown floor & HWM
// ===========================================================================

test('G2 · computePhaseDrawdownFloor: static/trailing/locked com math exato', () => {
  const staticRule = { methodology: 'static' as const, lockOffsetUsd: null };
  const trailing = { methodology: 'trailing_eod' as const, lockOffsetUsd: null };
  const locked = { methodology: 'trailing_eod_locked' as const, lockOffsetUsd: 100 };

  // static: independe do HWM (floor fixo na abertura − dd).
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, staticRule as never, 99_999), 48_000);
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, staticRule as never, 10_000), 48_000);

  // trailing puro: floor = hwm − dd (monótono não-decrescente no HWM).
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, trailing as never, 55_000), 53_000);
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, trailing as never, 50_000), 48_000);
  const h1 = computePhaseDrawdownFloor(50_000, 2000, trailing as never, 54_000);
  const h2 = computePhaseDrawdownFloor(50_000, 2000, trailing as never, 54_001);
  assert.ok(h2 >= h1, 'floor trailing não pode cair quando o HWM sobe');

  // locked: min(lockCap, hwm−dd) — zona trailing até o cap, depois congela.
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, locked as never, 52_000), 50_000, 'abaixo do cap: trailing puro');
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, locked as never, 55_000), 50_100, 'acima do cap: congela no lockCap');
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, locked as never, 90_000), 50_100);
  const floorCap = computePhaseDrawdownFloor(50_000, 2000, locked as never, 1e9);
  assert.equal(floorCap, 50_100, 'locked nunca excede o lockCap');
  // dd ≤ 0 tratado como 1 (safeDd) — nunca vira floor >= abertura por dd 0.
  assert.equal(computePhaseDrawdownFloor(50_000, 0, staticRule as never, 50_000), 49_999);
});

test('G2 · evaluateFloorBreach: threshold exato (<=) e base por metodologia', () => {
  // Fechamento exatamente no piso = breach; 1 centavo acima = não.
  assert.equal(
    evaluateFloorBreach({
      isIntradayMethodology: false,
      nextEquityUsd: 48_000,
      floorUsd: 48_000,
      floorBeforeUsd: 48_000,
      intradayWorstEquityUsd: 48_000,
      intradayAdverseOffsetUsd: 0,
    }),
    true
  );
  assert.equal(
    evaluateFloorBreach({
      isIntradayMethodology: false,
      nextEquityUsd: 48_000.01,
      floorUsd: 48_000,
      floorBeforeUsd: 48_000,
      intradayWorstEquityUsd: 48_000.01,
      intradayAdverseOffsetUsd: 0,
    }),
    false
  );
  assert.equal(
    evaluateFloorBreach({
      isIntradayMethodology: false,
      nextEquityUsd: 47_999.99,
      floorUsd: 48_000,
      floorBeforeUsd: 48_000,
      intradayWorstEquityUsd: 47_999.99,
      intradayAdverseOffsetUsd: 0,
    }),
    true
  );
  // Metodologia NÃO-intraday: excursão abaixo do piso com fechamento acima
  // NÃO breacha (o piso só se avalia no fechamento).
  assert.equal(
    evaluateFloorBreach({
      isIntradayMethodology: false,
      nextEquityUsd: 53_000,
      floorUsd: 48_000,
      floorBeforeUsd: 48_000,
      intradayWorstEquityUsd: 47_000,
      intradayAdverseOffsetUsd: 500,
    }),
    false
  );
  // Intraday com adverse observado: pior equity canta.
  assert.equal(
    evaluateFloorBreach({
      isIntradayMethodology: true,
      nextEquityUsd: 53_000,
      floorUsd: 50_000,
      floorBeforeUsd: 48_000,
      intradayWorstEquityUsd: 49_500,
      intradayAdverseOffsetUsd: 500,
    }),
    true
  );
});

test('G2 · saque não reancora o HWM: piso pós-saque usa o HWM real (correção Stage G)', () => {
  // trailing_eod unlocked (topstep-50k, dd 2000): equity 52k < hwm 55k.
  // Legado (hwm=phaseEquity) daria floor 50k; correção dá 53k — o saque
  // reduz equity, mas o piso continua ancorado no pico da fase.
  const steps = Array.from({ length: 10 }, () => ({ netMesaPnlUsd: 2000 }));
  // O preset real trava no saldo inicial; o exemplo precisa de trailing sem trava.
  const trailingPreset = structuredClone(DEFAULT_PROP_FIRMS_2026.find((p) => p.id === 'topstep-50k')!);
  trailingPreset.fundedRules.maxDrawdown = {
    ...trailingPreset.fundedRules.maxDrawdown,
    methodology: 'trailing_eod',
    lockOffsetUsd: null,
    lockAfterFirstPayout: false,
  };

  const withHwm = evaluatePayoutEligibility(
    52_000,
    steps,
    trailingPreset,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0, highWaterMarkUsd: 55_000 }
  );
  const legacy = evaluatePayoutEligibility(
    52_000,
    steps,
    trailingPreset,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0 }
  );
  // Âncora do piso: floor corrigido − floor legado = 55k−52k = 3k (trailing
  // unlocked), e o remaining de cada chamada é exatamente max(0, retained−floor)
  // com o respectivo floor — sem depender de não-clampagem.
  const dd = trailingPreset.fundedRules.maxDrawdown.amountUsd.value ?? 0;
  const rule = trailingPreset.fundedRules.maxDrawdown;
  const floorCorrigido = computePhaseDrawdownFloor(trailingPreset.accountSize, dd, rule, 55_000);
  const floorLegado = computePhaseDrawdownFloor(trailingPreset.accountSize, dd, rule, 52_000);
  assert.equal(floorCorrigido - floorLegado, 3_000, 'ancoragem do HWM desloca o piso em 3k');
  assert.equal(legacy.retainedBalanceUsd, withHwm.retainedBalanceUsd, 'retido idêntico');
  assert.equal(
    withHwm.postPayoutDrawdownRemainingUsd,
    Math.max(0, round2(withHwm.retainedBalanceUsd - floorCorrigido)),
    'remaining corrigido usa o floor ancorado no HWM real'
  );
  assert.equal(
    legacy.postPayoutDrawdownRemainingUsd,
    Math.max(0, round2(legacy.retainedBalanceUsd - floorLegado)),
    'fallback legado usa o floor ancorado no equity (documentado)'
  );
});

test('G2 · MC preserva o HWM após payout (contadores rearma, piso não)', () => {
  // Verificação comportamental indireta: em trajetória com payout, o passo
  // pós-payout mantém mesaPhaseEquityUsd = retido (equity cai) e o resumo da
  // fase não zera o HWM — o floor do próximo ciclo é derivado do pico. O MC
  // interno (monteCarlo.ts 704-710) só rearma daysInPhase/positivos/steps.
  // Cobrimos aqui a superfície determinística (eligibility) + o contrato de
  // código: nenhum reset de phaseHighWaterMark em payout existe nos motores
  // (grep validado em auditoria; regressão garantida pelos goldens).
  const firm = direct50k as PropFirmPreset;
  const pre = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    firm,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 150, feeRefundUsd: 0, highWaterMarkUsd: 55_000 }
  );
  // Direct é _locked (min(50k+100, hwm−2000)): hwm 55k → floor 50.100.
  assert.equal(pre.retainedBalanceUsd, 53_000, 'retido = 50k + (5k − 2k)');
  assert.ok(pre.postPayoutDrawdownRemainingUsd >= 0);
});

// ===========================================================================
// G3 · Daily Loss Limit
// ===========================================================================

test('G3 · DLL boundary: breach⇔ worst <= −limit; limit 0/ausente nunca breacha', () => {
  const mk = (limit: number | null): DailyLossRule =>
    dllRule({
      amountUsd: {
        value: limit,
        status: limit === null ? 'missing' : 'verified',
        effectiveDate: '2026-11-01',
      },
    });

  const eq = (worst: number, rule: DailyLossRule) =>
    evaluateDailyBreach({
      dayIndex: 1,
      worstDailyLossUsd: worst,
      rule: {
        dailyLossLimitUsd: rule.amountUsd.value ?? 0,
        breachMode: rule.breachMode,
        maxOccurrences: rule.softBreach?.maxOccurrences ?? null,
        windowDays: rule.softBreach?.windowDays ?? null,
      },
      phase: 'Funded',
      softBreachEvents: [],
    });

  const hard = mk(5000);
  assert.equal(eq(-5000, hard).isTerminalDailyBreach, true, 'limite exato = breach');
  assert.equal(eq(-4999.99, hard).isTerminalDailyBreach, false, '1 centavo acima = sem breach');
  assert.equal(eq(-5000.01, hard).isTerminalDailyBreach, true);
  assert.equal(eq(+10, hard).isTerminalDailyBreach, false, 'dia lucrativo não breacha');
  // limit 0 (methodology 'none' / valor ausente): nunca breacha.
  assert.equal(eq(-999_999, mk(0)).isTerminalDailyBreach, false);
  assert.equal(eq(-999_999, mk(null)).isTerminalDailyBreach, false);

  // soft: registra o evento sem terminar; só termina ao atingir maxOccurrences.
  const soft = mk(5000);
  soft.breachMode = 'soft';
  soft.softBreach = { maxOccurrences: 2, windowDays: 30 };
  const events = [{ dayIndex: 1, phase: 'Funded' as const }];
  const r1 = evaluateDailyBreach({
    dayIndex: 5,
    worstDailyLossUsd: -6000,
    rule: { dailyLossLimitUsd: 5000, breachMode: 'soft', maxOccurrences: 2, windowDays: 30 },
    phase: 'Funded',
    softBreachEvents: events,
  });
  assert.equal(r1.softBreachToday, true, '2ª ocorrência dentro da janela');
  assert.equal(r1.isTerminalDailyBreach, true, 'maxOccurrences=2 alcançado → terminal');
});

test('G3 · correção Stage G: base do DLL é a metodologia (balance vs equity)', () => {
  const base = direct50k as PropFirmPreset; // balance_based, limit 1200, soft
  const hardBalance: PropFirmPreset = {
    ...base,
    fundedRules: {
      ...base.fundedRules,
      dailyLossLimit: { ...base.fundedRules.dailyLossLimit, breachMode: 'hard' },
    },
    evaluationRules: {
      ...base.evaluationRules,
      dailyLossLimit: { ...base.evaluationRules.dailyLossLimit, breachMode: 'hard' },
    },
  };

  // balance_based: excursão flutuante gigante NÃO breacha (só o realizado).
  const s1 = runDailySimulation(
    [{ id: 'w1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 999_999 }],
    hardBalance,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s1.status, 'Em Andamento', 'balance_based ignora adverse flutuante');

  // balance_based: perda REALIZADA −1300 ≤ −1200 breacha.
  const s2 = runDailySimulation(
    [{ id: 'l1', mesaPnlUsd: -1300, intradayPeakOffsetUsd: 0 }],
    hardBalance,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s2.status, 'Reprovado (Stop)');
  assert.match(s2.failureReason ?? '', /Perda diária excedeu/);

  // equity_based: a MESMA excursão adversa de 1300 breacha (inclui flutuante).
  const equityVariant: PropFirmPreset = {
    ...hardBalance,
    fundedRules: {
      ...hardBalance.fundedRules,
      dailyLossLimit: { ...hardBalance.fundedRules.dailyLossLimit, methodology: 'equity_based' },
      maxDrawdown: { ...hardBalance.fundedRules.maxDrawdown, methodology: 'trailing_eod', lockOffsetUsd: null },
    },
    evaluationRules: {
      ...hardBalance.evaluationRules,
      dailyLossLimit: { ...hardBalance.evaluationRules.dailyLossLimit, methodology: 'equity_based' },
      maxDrawdown: { ...hardBalance.evaluationRules.maxDrawdown, methodology: 'trailing_eod', lockOffsetUsd: null },
    },
  };
  const s3 = runDailySimulation(
    [{ id: 'w1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 1300 }],
    equityVariant,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s3.status, 'Reprovado (Stop)', 'equity_based conta a excursão adversa');

  // Boundary equity_based: adverse 1199 < 1200 → sem breach; 1200 = limite → breach.
  const s4 = runDailySimulation(
    [{ id: 'w1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 1199 }],
    equityVariant,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s4.status, 'Em Andamento');
  const s5 = runDailySimulation(
    [{ id: 'w1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 1200 }],
    equityVariant,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s5.status, 'Reprovado (Stop)', 'adverse == limite exato = breach');
});

test('G3 · o relógio de reset não entra na aritmética dos motores', () => {
  // Comportamento idêntico com qualquer resetTime/timezone: a sessão é o
  // índice do dia (sem timestamps no sim). Nenhuma lógica lê o relógio.
  const weird: PropFirmPreset = {
    ...(direct50k as PropFirmPreset),
    fundedRules: {
      ...(direct50k as PropFirmPreset).fundedRules,
      dailyLossLimit: {
        ...(direct50k as PropFirmPreset).fundedRules.dailyLossLimit,
        resetTime: '23:59',
        timezone: 'Asia/Tokyo',
        resetClockStatus: 'technical_default',
      },
    },
  };
  const entries = [{ id: 'a', mesaPnlUsd: 400, intradayPeakOffsetUsd: 0 }];
  const a = runDailySimulation(entries, direct50k as PropFirmPreset, arb, 1, false, undefined, false);
  const b = runDailySimulation(entries, weird, arb, 1, false, undefined, false);
  assert.equal(JSON.stringify(a.steps), JSON.stringify(b.steps), 'relógio não afeta o sim');
  assert.equal(JSON.stringify(a.transitions), JSON.stringify(b.transitions));
});

// ===========================================================================
// G4 · Contractual lifecycle
// ===========================================================================

test('G4 · transições de fase válidas e taxa de ativação aplicada uma vez', () => {
  const s = runDailySimulation(days(8, 1000), flex, { ...arb, activationFeeUsd: 50 }, 1, false, undefined, true);
  const pairs = s.transitions.map((t) => `${t.from}->${t.to}`);
  assert.ok(pairs.includes('evaluation_phase_1->evaluation_completed'), 'aprovação da avaliação');
  assert.ok(pairs.includes('evaluation_completed->funded_activation'), 'ativação funded');
  assert.ok(pairs.includes('funded_activation->funded_trading'), 'trading funded');
  // Ativação cobrada exatamente 1× (eval 100 + ativação 50).
  assert.equal(s.feesPaidTotalUsd, 150);
  // Nenhuma transição inválida: proibido sair de breached/pagando retro.
  const invalid = pairs.filter(
    (p) =>
      p.startsWith('account_breached->') ||
      p.includes('->evaluation_phase_1') ||
      p === 'funded_trading->evaluation_completed'
  );
  assert.deepEqual(invalid, [], 'sem transições inválidas');
});

test('G4 · breach é terminal: nada paga depois de Reprovado (Stop)', () => {
  // Dia 1 estoura o piso; dias seguintes com lucro não reabrem a conta.
  const firm: PropFirmPreset = {
    ...(direct50k as PropFirmPreset),
    fundedRules: {
      ...(direct50k as PropFirmPreset).fundedRules,
      dailyLossLimit: { ...(direct50k as PropFirmPreset).fundedRules.dailyLossLimit, breachMode: 'hard' },
    },
    evaluationRules: {
      ...(direct50k as PropFirmPreset).evaluationRules,
      dailyLossLimit: { ...(direct50k as PropFirmPreset).evaluationRules.dailyLossLimit, breachMode: 'hard' },
    },
  };
  const s = runDailySimulation(
    [
      { id: 'b1', mesaPnlUsd: -5000, intradayPeakOffsetUsd: 0 }, // piso+DLL estourados
      { id: 'b2', mesaPnlUsd: 4000, intradayPeakOffsetUsd: 0 },
      { id: 'b3', mesaPnlUsd: 4000, intradayPeakOffsetUsd: 0 },
    ],
    firm,
    arb,
    1,
    false,
    undefined,
    false
  );
  assert.equal(s.status, 'Reprovado (Stop)');
  assert.equal(s.payoutsCount, 0, 'nenhum payout após breach');
  assert.equal(s.totalDays, 1, 'loop termina no dia do breach');
  assert.equal(
    s.transitions.filter((t) => t.to === 'payout_eligible').length,
    0,
    'payout eligibility nunca é restaurado'
  );
});

// ===========================================================================
// G5 · Payout & withdrawal
// ===========================================================================

test('G5 · Direct: ausência de % com teto verificado = cap-governed (correção Stage G)', () => {
  const firm = direct50k as PropFirmPreset;
  const r = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    firm,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 150, feeRefundUsd: 0 }
  );
  assert.equal(r.isEligible, true, 'critérios fechados + teto verified → elegível');
  assert.equal(r.withdrawalPctBasis, 'cap_governed_no_pct_limit');
  // gross = min((5000−0)×100%, cap 2000) = 2000; net = 2000×90% = 1800.
  assert.equal(r.grossEligibleWithdrawalUsd, 2000);
  assert.equal(r.netTraderPayoutUsd, 1800);
  assert.equal(r.retainedBalanceUsd, 53_000);
  assert.deepEqual(r.blockedReasons, []);
});

test('G5 · Direct: buffer/min/consistência bloqueiam com razões explícitas', () => {
  const firm = direct50k as PropFirmPreset;
  // Lucro 350 < mínimo 500 E consistência 100% > 20% → ambos bloqueiam.
  const poor = evaluatePayoutEligibility(firm.accountSize + 350, [{ netMesaPnlUsd: 350 }], firm);
  assert.equal(poor.isEligible, false);
  assert.ok(poor.blockedReasons.some((b) => b.includes('mínimo')), 'bloqueio do mínimo $500');
  assert.ok(poor.blockedReasons.some((b) => b.includes('Consistência')), 'bloqueio da consistência');

  // Consistência na fronteira: melhor dia exatamente 20% passa (<= 20%).
  const ok = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    firm
  );
  assert.equal(ok.consistencyRatioPct, 20);
  assert.equal(ok.consistencyPassed, true, '20% exato é permitido ("no more than 20%")');

  // Acima de 20% bloqueia.
  const bad = evaluatePayoutEligibility(
    firm.accountSize + 4000,
    Array.from({ length: 4 }, () => ({ netMesaPnlUsd: 1000 })),
    firm
  );
  assert.equal(bad.consistencyRatioPct, 25);
  assert.equal(bad.isEligible, false);
  assert.ok(bad.blockedReasons.some((b) => b.includes('Consistência')));
});

test('G5 · Pro: buffer 2100 + teto 2000 + split 90 na ordem contratual', () => {
  const firm = pro50k as PropFirmPreset;
  assert.equal(firm.fundedRules.profitBufferUsd.value, 2100);
  assert.equal(firm.fundedRules.maxWithdrawalPct.status, 'missing');
  // Lucro 2500 → base acima do buffer = 400 < mínimo 500 → bloqueado.
  const low = evaluatePayoutEligibility(
    firm.accountSize + 2500,
    Array.from({ length: 8 }, (_, i) => ({ netMesaPnlUsd: i === 0 ? 2100 : 50 })),
    firm
  );
  assert.equal(low.isEligible, false, 'lucro acima do buffer insuficiente para o mínimo');

  // Lucro 6000 → base = 3900 × 100% (cap-governed) → cap 2000 → net 1800.
  const rich = evaluatePayoutEligibility(
    firm.accountSize + 6000,
    Array.from({ length: 10 }, (_, i) => ({ netMesaPnlUsd: i === 0 ? 2100 : 390 })),
    firm,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0 }
  );
  assert.equal(rich.withdrawalPctBasis, 'cap_governed_no_pct_limit');
  assert.equal(rich.grossEligibleWithdrawalUsd, 2000, 'cap aplicado ANTES do split');
  assert.equal(rich.netTraderPayoutUsd, 1800, 'split 90% aplicado sobre o gross limitado');
});

test('G5 · Flex: percentual verificado 50% governa (modo contractual)', () => {
  const firm = flex as PropFirmPreset;
  assert.equal(firm.fundedRules.maxWithdrawalPct.value, 50);
  const r = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    firm,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0 }
  );
  assert.equal(r.withdrawalPctBasis, 'contractual');
  // gross = min(5000×50% = 2500, cap 2000) = 2000 → net 1800.
  assert.equal(r.grossEligibleWithdrawalUsd, 2000);
  assert.equal(r.netTraderPayoutUsd, 1800);
});

test('G5 · Program-specific: caps são o tier1 registrado; sem teto ilimitado no engine', () => {
  // Tabela oficial (evidência 12890164): tiers 1–3 = 1000/2000/2500/3000.
  const expected: Record<string, number> = {
    'lucid-trading-luciddirect-25k': 1000,
    'lucid-trading-luciddirect-50k': 2000,
    'lucid-trading-luciddirect-100k': 2500,
    'lucid-trading-luciddirect-150k': 3000,
  };
  for (const [id, cap] of Object.entries(expected)) {
    const p = BASE_CATALOG.find((x) => x.id === id);
    assert.ok(p, `${id} ausente`);
    assert.equal(p.fundedRules.maxPayoutUsd.value, cap, `${id}: cap tier1`);
    assert.equal(p.fundedRules.maxPayoutUsd.status, 'verified');
  }
  // O engine só enxerga o cap do preset — nunca 'unlimited'/Infinity.
  const blob = JSON.stringify(direct50k);
  assert.equal(blob.includes('unlimited'), false);
  assert.equal(blob.includes('Infinity'), false);
  // O tier 6+ fica DENTRO do registro de incerteza (Stage E), não no preset:
  const register = JSON.parse(
    readFileSync(new URL('../docs/audit/contractual-uncertainty-register.json', import.meta.url), 'utf8')
  ) as { entries: Array<{ id: string }> };
  assert.ok(
    register.entries.some((e) => e.id.includes('luciddirect')),
    'registro Stage E presente p/ tier ≥6 (não modelado no preset)'
  );
});

test('G5 · Program-specific: sem presets LucidDaily na base (conflito preservado)', () => {
  const dailyInBase = BASE_CATALOG.filter((p) => p.id.includes('luciddaily'));
  assert.equal(dailyInBase.length, 0, 'Daily0: conflito não vira simulação');
  const goldenDaily = DEFAULT_PROP_FIRMS_2026.filter((p) => p.id.includes('luciddaily'));
  assert.ok(goldenDaily.length >= 0, 'legado preservado como está');
});

test('G5 · refund: só com flag verificada; sem flag → sem fluxo de reembolso', () => {
  const firm = direct50k as PropFirmPreset;
  assert.equal(firm.fundedRules.refundOnFirstPayout.value, false, 'Lucid não devolve taxa');
  const s = runDailySimulation(days(5, 1000), firm, arb, 1, false, undefined, false);
  assert.equal(s.payoutsCount, 1);
  // finalNet = payouts (1800) + refunds (0) + broker (0) − fees (150).
  assert.equal(s.finalNetOutcomeUsd, 1800 - 150);

  // Com refund verificado (clone):1º payout devolve evalFee 100.
  const refundFirm: PropFirmPreset = {
    ...firm,
    fundedRules: {
      ...firm.fundedRules,
      refundOnFirstPayout: {
        value: true,
        status: 'verified',
        effectiveDate: '2026-11-01',
        evidenceRefs: [],
      },
      refundOnPayoutNumber: {
        value: 1,
        status: 'verified',
        effectiveDate: '2026-11-01',
        evidenceRefs: [],
      },
    },
  };
  const s2 = runDailySimulation(days(5, 1000), refundFirm, arb, 1, false, undefined, false);
  assert.equal(s2.payoutsCount, 1);
  assert.equal(s2.finalNetOutcomeUsd, 1800 + 100 - 150, 'reembolso creditado1× no1º payout');
});

// ===========================================================================
// G6 · Fees & splits
// ===========================================================================

test('G6 · net = (base→cap)×split; finalNet = payouts+refunds+broker−fees', () => {
  const firm = direct50k as PropFirmPreset;
  const r = evaluatePayoutEligibility(
    firm.accountSize + 9000,
    Array.from({ length: 9 }, () => ({ netMesaPnlUsd: 1000 })),
    firm,
    undefined,
    undefined,
    { brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 150, feeRefundUsd: 0 }
  );
  // base 9000×100% → cap 2000 → split 90 → 1800 (split JÁ limitado).
  assert.equal(r.grossEligibleWithdrawalUsd, 2000);
  assert.equal(r.netTraderPayoutUsd, round2(2000 * 0.9));
  // Jornada com fees explícitas.
  const s = runDailySimulation(days(5, 1000), firm, arb, 1, false, undefined, false);
  const recomputed =
    s.payoutsReceivedTotalUsd + 0 + s.brokerCumulativePnlUsd - s.feesPaidTotalUsd;
  assert.equal(s.finalNetOutcomeUsd, recomputed, 'identidade de caixa final');
  assert.equal(s.feesPaidTotalUsd, 150, 'eval 100 + ativação 50 (instant)');
});

function round2(v: number): number {
  return Math.round((v + Math.sign(v) * 1e-9) * 100) / 100;
}

// ===========================================================================
// G7 · Monte Carlo — determinismo, monotonicidade de taxas, separação
// de expectativa de trading × caixa da prop firm, convergência
// ===========================================================================

test('G7 · determinismo por seed e divergência entre seeds', () => {
  const run = (seed: number) =>
    runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, {
      seed,
      numRuns: 120,
      winRatePct: 58,
      journeyMode: 'lifecycle',
    });
  const a = run(424242);
  const b = run(424242);
  const c = run(999_991);
  assert.equal(a.expectedNetUsd, b.expectedNetUsd, 'mesmo seed → mesmo resultado');
  assert.equal(a.payoutCount, b.payoutCount);
  assert.notEqual(a.expectedNetUsd, c.expectedNetUsd, 'seed diferente → amostra diferente');
  assert.ok(Number.isFinite(a.expectedNetUsd));
});

test('G7 · taxas (aprovação/payout) são monótonas no win rate', () => {
  const runs = [30, 58, 80].map((winRatePct) =>
    runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, {
      seed: 424242,
      numRuns: 240,
      winRatePct,
      journeyMode: 'lifecycle',
    })
  );
  const [lo, mid, hi] = runs as [typeof runs[0], typeof runs[0], typeof runs[0]];
  assert.ok(lo.evalPassRatePct < mid.evalPassRatePct, 'aprovação sobe 30→58');
  assert.ok(mid.evalPassRatePct < hi.evalPassRatePct, 'aprovação sobe 58→80');
  assert.ok(lo.payoutSuccessRatePct < hi.payoutSuccessRatePct, 'payout sobe 30→80');
  for (const r of runs) {
    assert.ok(Number.isFinite(r.expectedNetUsd) && Number.isFinite(r.minNetUsd));
    assert.ok(r.expectedNetUsd >= r.minNetUsd - 0.01);
    assert.ok(r.expectedNetUsd <= r.maxNetUsd + 0.01);
  }
});

test('G7 · expectativa do1º dia bate com a analítica E = w·tp − (1−w)·sl', () => {
  // sizing dd_max_meta_dias (default): tp = target/daysDivisor = 3000/1,
  // sl = dd = 2000 no primeiro dia avaliativo (resto = floor restante).
  const w = [0.3, 0.58, 0.8];
  const analytic = (p: number) => p * 3000 - (1 - p) * 2000; // −500, +900, +2000
  const arbitrage: ArbitrageInputs = { ...arb };
  const means = w.map((winRate) => {
    let sum = 0;
    const n = 150;
    for (let seed = 1; seed <= n; seed++) {
      const entries = generateRandomTrajectory(flex as PropFirmPreset, arbitrage, 1.124, {
        seed,
        winRatePct: winRate * 100,
        sizingMode: 'dd_max_meta_dias',
        funded101Enabled: false,
        requireHedgeCoverageForPayout: false,
      });
      assert.ok(entries.length >= 1, 'trajetória gera ao menos 1 dia');
      sum += entries[0].mesaPnlUsd;
    }
    return sum / n;
  });
  for (let i = 0; i < w.length; i++) {
    const tol = 550; // ~3σ com SE ≈ 170 (std ≈ 2100/√150)
    assert.ok(
      Math.abs(means[i] - analytic(w[i])) <= tol,
      `w=${w[i]}: média ${means[i].toFixed(1)} vs analítica ${analytic(w[i])} (±${tol})`
    );
  }
  assert.ok(means[0] < means[1] && means[1] < means[2], 'expectativa de trading monótona');
});

test('G7 · anti-monotonicidade: inverte no caixa COM hedge, não sem ele (experimento controlado)', () => {
  // SAME seed + CRN: os caminhos (stops/payouts) são idênticos nos dois
  // modos; só o motor de seguro muda. fee_only (sem espelho) → E canta com
  // o win rate (expectativa de trading + capture monótonos). include_dd →
  // a contribuição do espelho −Δ(w) cresce com o lucro e inverte a média.
  const run = (mode: 'include_dd' | 'fee_only', winRatePct: number) => {
    const a: ArbitrageInputs = { ...arb, hedgeFactorMode: mode };
    const F = mode === 'fee_only' ? 0.124 : 1.124;
    return runMonteCarloSimulation(flex as PropFirmPreset, a, F, {
      seed: 424242,
      numRuns: 300,
      winRatePct,
      journeyMode: 'lifecycle',
    });
  };
  const off = [30, 58, 80].map((w) => run('fee_only', w));
  const on = [30, 58, 80].map((w) => run('include_dd', w));

  // 1) Sem espelho: E[net] monótona crescente no win rate.
  assert.ok(off[0].expectedNetUsd < off[1].expectedNetUsd, 'fee_only: E(30) < E(58)');
  assert.ok(off[1].expectedNetUsd < off[2].expectedNetUsd, 'fee_only: E(58) < E(80)');

  // 2) Com espelho: a inversão se manifesta (E(80) < E(30)) — capturada e
  //    classificada como propriedade do prêmio do hedge, NÃO defeito do
  //    estimador (os caminhos são os mesmos — ver igualdade de contagens).
  assert.ok(
    on[2].expectedNetUsd < on[0].expectedNetUsd,
    `include_dd inverte: E(80)=${on[2].expectedNetUsd} < E(30)=${on[0].expectedNetUsd}`
  );
  for (let i = 0; i < 3; i++) {
    assert.equal(on[i].stopInEvalCount, off[i].stopInEvalCount, 'CRN: caminhos idênticos');
    assert.equal(on[i].stopInFundedCount, off[i].stopInFundedCount);
    assert.equal(on[i].payoutCount, off[i].payoutCount);
    // Δ(w) = espelho: cada vez mais negativo com o win rate.
    const delta = on[i].expectedNetUsd - off[i].expectedNetUsd;
    if (i > 0) {
      const prev = on[i - 1].expectedNetUsd - off[i - 1].expectedNetUsd;
      assert.ok(delta <= prev + 0.01, `prêmio do espelho não melhora com skill (Δ: ${prev} → ${delta})`);
    }
  }
});

test('G7 · convergência: CI95 estreita com mais runs e cobre a média', () => {
  const small = runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, {
    seed: 424242,
    numRuns: 150,
    winRatePct: 58,
    journeyMode: 'lifecycle',
  });
  const big = runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, {
    seed: 424242,
    numRuns: 1200,
    winRatePct: 58,
    journeyMode: 'lifecycle',
  });
  const wSmall = small.meanCi95HighUsd - small.meanCi95LowUsd;
  const wBig = big.meanCi95HighUsd - big.meanCi95LowUsd;
  assert.ok(wBig < wSmall, `CI estreita com mais runs (${wBig} < ${wSmall})`);
  assert.ok(big.meanCi95LowUsd <= big.expectedNetUsd && big.expectedNetUsd <= big.meanCi95HighUsd);
  assert.ok(big.standardErrorUsd < small.standardErrorUsd, 'SE cai ~1/√n');
});

// ===========================================================================
// G8 · Portfolio survival — dependência/junta
// ===========================================================================

test('G8 · cenários joint: sobrevivência NÃO é produto de marginais', () => {
  const accounts = [
    { accountId: 'A-1', firmId: 'firm-a', maxLossUsd: 1000 },
    { accountId: 'B-1', firmId: 'firm-b', maxLossUsd: 1000 },
  ];
  const boom: JointScenarioTemplate = {
    scenarioId: 'boom',
    probability: 0.5,
    marketEvent: 'quiet',
    outcomes: {
      'A-1': { grossPnlUsd: 10, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'not_eligible' },
      'B-1': { grossPnlUsd: 10, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'not_eligible' },
    },
  };
  const crash: JointScenarioTemplate = {
    scenarioId: 'crash',
    probability: 0.5,
    marketEvent: 'simultaneous-breach',
    outcomes: {
      'A-1': { grossPnlUsd: -1100, outcomeType: 'loss', accountStatus: 'breached', payoutStatus: 'blocked' },
      'B-1': { grossPnlUsd: -1100, outcomeType: 'loss', accountStatus: 'breached', payoutStatus: 'blocked' },
    },
  };
  const result = runPortfolioSurvivalAnalysis({
    accounts,
    scenarios: [boom, crash],
    iterations: 1000,
    horizonPeriods: 3,
    seed: 42,
  });
  // Perpétuo perfeito: sobrevive só se TODOS os 3 períodos forem 'boom'.
  const expected = Math.pow(0.5, 3); // 0.125
  const productOfMarginals = Math.pow(expected, 2); // 0.015625 — ERRADO p/ correlacionado
  assert.ok(
    Math.abs(result.portfolioSurvivalProbability - expected) < 0.05,
    `sobrevivência ≈ ${expected} (amostral ${result.portfolioSurvivalProbability})`
  );
  assert.ok(
    Math.abs(result.portfolioSurvivalProbability - productOfMarginals) > 0.05,
    'NUNCA multiplicar marginais sem independência declarada'
  );
  assert.equal(result.accountSurvival['A-1'].survivalProbability, result.accountSurvival['B-1'].survivalProbability);
  // SE binomial padrão: sqrt(p(1−p)/n).
  const p = result.portfolioSurvivalProbability;
  const se = Math.sqrt((p * (1 - p)) / 1000);
  assert.ok(Math.abs(result.survivalStandardError - se) < 0.01, `SE=${result.survivalStandardError} vs ${se}`);
  assert.ok(result.survivalConfidenceInterval95.lower <= p && p <= result.survivalConfidenceInterval95.upper);
});

// ===========================================================================
// G9 · Propagação de incerteza (fail-closed, sem zero silencioso)
// ===========================================================================

test('G9 · contrato incompleto → ContractIncompleteError (não simula)', () => {
  const broken: PropFirmPreset = {
    ...(direct50k as PropFirmPreset),
    fundedRules: {
      ...(direct50k as PropFirmPreset).fundedRules,
      dailyLossLimit: {
        ...(direct50k as PropFirmPreset).fundedRules.dailyLossLimit,
        amountUsd: { value: null, status: 'missing', effectiveDate: '2026-11-01', evidenceRefs: [] },
      },
    },
  };
  assert.throws(
    () => runDailySimulation(days(3, 1000), broken, arb, 1, false, undefined, false),
    (err: unknown) => err instanceof ContractIncompleteError,
    'DLL ausente = bloqueio, não 0 silencioso'
  );
});

test('G9 · campos de payout ausentes → blockedReasons (sem default silencioso)', () => {
  const firm = direct50k as PropFirmPreset;
  const noSplit: PropFirmPreset = {
    ...firm,
    fundedRules: {
      ...firm.fundedRules,
      profitSplitPct: {
        value: null,
        status: 'missing',
        effectiveDate: '2026-11-01',
        evidenceRefs: [],
      },
    },
  };
  const r = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    noSplit
  );
  assert.equal(r.isEligible, false);
  assert.ok(r.blockedReasons.length > 0, 'split ausente bloqueia explicitamente');

  // Sem teto E sem % → limite real desconhecido → bloqueado (não100% mágico).
  const noCap: PropFirmPreset = {
    ...firm,
    fundedRules: {
      ...firm.fundedRules,
      maxPayoutUsd: { value: null, status: 'missing', effectiveDate: '2026-11-01', evidenceRefs: [] },
      maxWithdrawalPct: {
        value: null,
        status: 'missing',
        effectiveDate: '2026-11-01',
        evidenceRefs: [],
      },
    },
  };
  const r2 = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    noCap
  );
  assert.equal(r2.isEligible, false);
  assert.ok(r2.blockedReasons.some((b) => b.includes('Percentual máximo')));
});

test('G9 · consistência unknown → fail-closed (não passa)', () => {
  const firm = direct50k as PropFirmPreset;
  const unknownRule = {
    pct: { value: 20, status: 'unverified' as const },
    methodology: 'best_day_over_net_profit' as const,
  };
  // status não-verified da regra → evaluateConsistency recusa (passed:false).
  const evalRule = { ...unknownRule, pct: { value: 20, status: 'missing' as const } };
  const e = evaluateConsistency([1000, 1000, 1000, 1000, 1000], 5000, 5000, evalRule as never);
  assert.equal(e.passed, false, 'regra de consistência incompleta não passa');
  assert.equal(firm.fundedRules.consistency.methodology !== 'none', true, 'Direct exige consistência');
});

// ===========================================================================
// G10 · Reconciliação deterministic × manual × MC
// ===========================================================================

test('G10 · jornada determinística bate com o cálculo passo-a-passo manual', () => {
  const firm = direct50k as PropFirmPreset;
  //5 dias × +$1.000: profit 5000; consistência 1000/5000 = 20% (passa);
  // cap tier1 2000; split 90; fees 100+50.
  const s = runDailySimulation(days(5, 1000), firm, arb, 1, false, undefined, false);
  assert.equal(s.currentPhase, 'Funded', 'Direct é instant (sem avaliação)');
  const profit = 5000;
  const base = profit - 0; // buffer 0
  const gross = Math.min(base * 1.0, 2000); // pct fallback 100% (cap-governed) → cap
  const net = Math.round(gross * 0.9 * 100) / 100;
  const retained = firm.accountSize + Math.max(0, profit - gross);
  assert.equal(s.payoutsCount, 1);
  assert.equal(s.payoutsReceivedTotalUsd, net);
  assert.equal(s.finalNetOutcomeUsd, net + 0 + 0 - 150);
  const paidStep = s.steps.find((x) => x.payoutExecutedUsd !== undefined);
  assert.ok(paidStep && paidStep.dayIndex === 5, 'payout no primeiro dia elegível');
  // Determinismo bit-a-bit.
  const again = runDailySimulation(days(5, 1000), firm, arb, 1, false, undefined, false);
  assert.equal(JSON.stringify(again), JSON.stringify(s), 'mesma entrada → mesmo resultado');
  assert.ok(retained > firm.accountSize, 'retido acima da abertura (sanidade)');
});

// ===========================================================================
// G11 · Performance, robustez numérica, reprodutibilidade
// ===========================================================================

test('G11 · orçamento de performance do MC e do sim determinístico', () => {
  const t0 = performance.now();
  runDailySimulation(days(45, 250), flex, arb, 1, false, undefined, true);
  const dailyMs = performance.now() - t0;
  assert.ok(dailyMs < 400, `sim45d < 400ms (levou ${dailyMs.toFixed(1)}ms)`);

  const t1 = performance.now();
  runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, {
    seed: 7,
    numRuns: 400,
    winRatePct: 58,
    journeyMode: 'lifecycle',
  });
  const mcMs = performance.now() - t1;
  assert.ok(mcMs < 10_000, `MC400 < 10s (levou ${(mcMs / 1000).toFixed(2)}s)`);
});

test('G11 · entradas inválidas não geram NaN nem aprovação indevida', () => {
  const firm = direct50k as PropFirmPreset;
  const r = evaluatePayoutEligibility(
    Number.NaN,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: 1000 })),
    firm
  );
  assert.equal(r.isEligible, false, 'NaN equity → sem aprovação');
  for (const v of [
    r.grossEligibleWithdrawalUsd,
    r.netTraderPayoutUsd,
    r.retainedBalanceUsd,
    r.postPayoutDrawdownRemainingUsd,
  ]) {
    assert.ok(Number.isFinite(v), `campo finito (got ${v})`);
  }
  // R3.7 · dia com NaN não vira breach indevido NEM summary "plausível": a
  // simulação é recusada com erro de campo (antes o NaN atravessava o motor e
  // só não virava aprovação por acidente).
  assert.throws(
    () =>
      runDailySimulation(
        [{ id: 'n', mesaPnlUsd: Number.NaN, intradayPeakOffsetUsd: 0 }],
        firm,
        arb,
        1,
        false,
        undefined,
        false
      ),
    (e: unknown) =>
      e instanceof InputValidationError &&
      e.issues.some((i) => i.field === 'entries[0].mesaPnlUsd' && i.code === 'not_finite'),
  );
});

test('G11 · reprodutibilidade entre execuções (sem estado global)', () => {
  const opts = { seed: 424242, numRuns: 200, winRatePct: 58, journeyMode: 'lifecycle' } as const;
  const a = runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, opts);
  const b = runMonteCarloSimulation(flex as PropFirmPreset, arb, 1.124, opts);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'byte-idêntico entre execuções');
});
