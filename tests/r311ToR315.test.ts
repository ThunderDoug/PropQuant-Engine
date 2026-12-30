/**
 * R3.11–R3.15 · paridade de reset do ciclo, igualdade estrita do piso FTMO 1-Step,
 * Striking de 4 avisos (FundingPips pré-07/12/2026), correções Bulenox/UProfit
 * condicionadas à evidência e ciclo recorrente do Blue Guardian (não documentado).
 *
 * Caminhos sintéticos; regras e fontes em docs/audit/r311-r315-implementation.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { FP_ON_DEMAND_PRE_DEC07, FUNDING_PIPS_PAYOUT_CYCLES } from '../src/data/fundingPipsPayoutCycles.ts';
import { migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import { runContractualLifecycleSimulation, type LifecycleScenario } from '../src/utils/contractualLifecycleEngine.ts';
import { evaluatePayoutCycle, type PayoutCycleInput } from '../src/utils/quant/payoutCycle.ts';
import { captureSavedEvidence } from '../src/utils/quant/savedScenarioEvidence.ts';
import { evaluateFloorBreach } from '../src/utils/quant/daily.ts';
import { isClosedByPayout, runMonteCarloSimulation } from '../src/utils/quantEngine.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

const catalog = (id: string): PropFirmPreset => structuredClone(BASE_CATALOG.find((f) => f.id === id)!);
const funded = (id: string): PropFirmPreset => ({ ...catalog(id), evaluationType: 'Instant' });

/** Os 15 presets do R3.11 (14 divergências + Elite, ver auditoria R3.3 §F). */
const RESET15 = [
  'lucid-50k-flex', 'apex-50k', 'apex-50k-eod-pa', 'apex-25k-eod',
  'tradeify-select-flex-50k', 'tradeify-select-flex-25k', 'alpha-futures-zero-50k',
  'fff-premier-plus-eod-50k', 'fff-prime-50k', 'bulenox-momentum-50k', 'bulenox-momentum-25k',
  'fundednext-futures-flex-50k', 'fundednext-futures-flex-25k', 'ftmo-1step-50k-cfd',
  'elite-trader-1step-50k',
] as const;

// As PAs da Apex têm taxa de ativação desconhecida: seus metadados de reset são
// testados acima, mas não geramos evidência de saque sem inventar essa taxa.
const SIMULABLE_RESET15 = RESET15.filter(
  (id) => id !== 'apex-50k-eod-pa' && id !== 'apex-25k-eod'
);

/** Lifecycle que saca o que o contrato permite, no dia em que permite. */
function runLifecycle(firm: PropFirmPreset, path: number[]) {
  const receipts: (number | undefined)[] = [];
  const run = (length: number) => runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm, initialPhase: 'funded' }],
    scenarios: path.slice(0, length).map((pnl, i): LifecycleScenario => ({
      scenarioId: `d${i}`,
      accounts: {
        A: {
          outcome: { grossPnlUsd: pnl, outcomeType: pnl >= 0 ? 'win' : 'loss', accountStatus: 'active', payoutStatus: 'eligible' },
          path: { dailyPnlUsd: pnl, sessionId: `d${i}`, ...(receipts[i] ? { realizedPayoutUsd: receipts[i] } : {}) },
        },
      },
    })),
  });
  for (let i = 0; i < path.length; i += 1) {
    receipts[i] = run(i + 1).steps[i]?.contractualPayoutOpportunityUsd || undefined;
  }
  return run(path.length).steps.flatMap((s, i) => (s.realizedPayoutUsd ? [[i + 1, s.grossAccountDebitUsd]] as const : []));
}

const payoutDays = (payouts: readonly (readonly [number, number])[]) => payouts.map(([day]) => day);

// ---------------------------------------------------------------------------
// R3.11 · reset dos dias qualificados após saque aprovado (lifecycle)
// ---------------------------------------------------------------------------

test('R3.11: os 15 presets carregam resetQualifyingAfterPayout e nenhum outro', () => {
  assert.deepEqual(
    BASE_CATALOG.filter((f) => f.fundedRules.resetQualifyingAfterPayout).map((f) => f.id).sort(),
    [...RESET15].sort(),
  );
});

test('R3.2: Apex PA sem taxa de ativação não gera evidência de saque', () => {
  for (const id of ['apex-50k-eod-pa', 'apex-25k-eod'] as const) {
    assert.deepEqual(payoutDays(runLifecycle(funded(id), Array(45).fill(600))), [], id);
  }
});

test('R3.11: caminho constante — o 2º saque respeita o ciclo e os dias novos contam do zero', () => {
  for (const id of SIMULABLE_RESET15) {
    const firm = funded(id);
    const cycle = firm.fundedRules.payoutCycleDays.value!;
    const payouts = runLifecycle(firm, Array(45).fill(600));
    const days = payoutDays(payouts);
    assert.ok(days.length >= 2, `${id}: esperados ≥2 saques, houve ${days.length}`);
    for (let i = 1; i < days.length; i += 1) {
      assert.ok(days[i]! - days[i - 1]! >= cycle, `${id}: intervalo ${days[i]! - days[i - 1]!} < ciclo ${cycle}`);
    }
    // No dia seguinte ao 1º saque nunca há outro (dias mínimos ≥ 3 nestes presets).
    assert.notEqual(days[1], days[0]! + 1, id);
  }
});

test('R3.11: dia gigante logo após o saque bloqueia o 2º saque na janela de consistência reiniciada', () => {
  for (const id of SIMULABLE_RESET15) {
    const firm = funded(id);
    const cycle = firm.fundedRules.payoutCycleDays.value!;
    const consistency = firm.fundedRules.consistency.pct.value;
    const [first] = payoutDays(runLifecycle(firm, Array(45).fill(600)));
    const payouts = runLifecycle(firm, [...Array(first!).fill(600), 10_000, ...Array(50).fill(600)]);
    const days = payoutDays(payouts);
    assert.equal(days[0], first, id);
    assert.ok(days.length >= 2, `${id}: 2º saque não ocorreu dentro da janela estendida`);
    if (consistency !== null) {
      // A janela do ciclo recomeçou: o dia de US$ 10.000 domina o melhor dia do
      // ciclo novo e a consistência só volta a passar muito depois do ciclo.
      assert.ok(days[1]! > first! + cycle, `${id}: 2º saque em ${days[1]}, ciclo em ${first! + cycle}`);
    } else {
      // Sem consistência, quem governa é o timer: exatamente um ciclo depois.
      assert.equal(days[1], first! + cycle, id);
    }
  }
});

test('R3.11: Monte Carlo e lifecycle decidem os mesmos dias de saque nos caminhos do MC', () => {
  for (const id of ['ftmo-1step-50k-cfd', 'apex-50k', 'bulenox-momentum-50k'] as const) {
    const firm = funded(id);
    const summary = runMonteCarloSimulation(
      firm,
      {
        hedgeFactorMode: 'fee_only', drawdownUsd: firm.maxDrawdownUsd, evaluationFeeUsd: 0, activationFeeUsd: 0,
        additionalProfitUsd: 0, totalTargetUsd: 0, payoutGrossProfitUsd: 100,
        profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80, refundOnFirstPayout: false,
      },
      0,
      {
        numRuns: 30, maxDays: 45, seed: 7, runSeedStrategy: 'per_run', protectDoubleLoss: false,
        funded101Enabled: false, sizingMode: 'fixed_risk', baseRiskUsd: firm.maxDrawdownUsd * 0.15,
        rewardToRisk: 1.2, winRatePct: 60, collectRunLedgers: true,
      },
    );
    for (const [i, ledger] of summary.runLedgers!.entries()) {
      const mine = runLifecycle(firm, ledger.dailyPnlUsd);
      assert.deepEqual(payoutDays(mine), ledger.payouts.map((p) => p.day), `${id} · run ${i}`);
    }
  }
});

// ---------------------------------------------------------------------------
// R3.12 · FTMO 1-Step: viola só abaixo do piso ("drops below")
// ---------------------------------------------------------------------------

test('R3.12: evaluateFloorBreach estrito — um centavo acima e exatamente no piso seguem; abaixo encerra', () => {
  const base = {
    isIntradayMethodology: false, floorUsd: 45_000, floorBeforeUsd: 45_000,
    intradayWorstEquityUsd: 60_000, intradayAdverseOffsetUsd: 0,
  };
  assert.equal(evaluateFloorBreach({ ...base, nextEquityUsd: 45_000.01, strictBelowBreach: true }), false);
  assert.equal(evaluateFloorBreach({ ...base, nextEquityUsd: 45_000, strictBelowBreach: true }), false);
  assert.equal(evaluateFloorBreach({ ...base, nextEquityUsd: 44_999.99, strictBelowBreach: true }), true);
  // Sem a marca, tocar o piso continua encerrando (convenção dos demais programas).
  assert.equal(evaluateFloorBreach({ ...base, nextEquityUsd: 45_000 }), true);
  assert.equal(evaluateFloorBreach({ ...base, nextEquityUsd: 45_000.01 }), false);
});

test('R3.12: saque que deixa a conta exatamente no piso não a encerra; um centavo abaixo encerra', () => {
  assert.equal(isClosedByPayout(45_000.01, 45_000, true), false);
  assert.equal(isClosedByPayout(45_000, 45_000, true), false);
  assert.equal(isClosedByPayout(44_999.99, 45_000, true), true);
  assert.equal(isClosedByPayout(45_000, 45_000), true, 'sem a marca, tocar encerra como antes');
});

test('R3.12: strictBelowBreach existe só no FTMO 1-Step 50K (avaliação e funded), nunca por firma', () => {
  assert.deepEqual(
    BASE_CATALOG.filter((f) => f.fundedRules.maxDrawdown.strictBelowBreach || f.evaluationRules.maxDrawdown.strictBelowBreach).map((f) => f.id),
    ['ftmo-1step-50k-cfd'],
  );
  const ftmo = catalog('ftmo-1step-50k-cfd');
  assert.equal(ftmo.evaluationRules.maxDrawdown.strictBelowBreach, true);
  assert.equal(ftmo.fundedRules.maxDrawdown.strictBelowBreach, true);
  assert.equal(ftmo.fundedRules.maxDrawdown.resetAfterPayout, true, 'conta nova a cada saque preservada');
});

// ---------------------------------------------------------------------------
// R3.13 · FundingPips: Striking de 4 avisos (ciclos escolhidos antes de 07/12/2026)
// ---------------------------------------------------------------------------

const FP_INPUT: PayoutCycleInput = {
  netProfitUsd: 3500,
  balanceUsd: 100_000,
  fundedStepsNetUsd: [500, 500, 500, 500, 500, 500, 500],
  payoutsCount: 0,
};

test('R3.13: perfil pré-07/12/2026 existe e a tabela é registrar/metade/20%/encerra', () => {
  assert.ok(FUNDING_PIPS_PAYOUT_CYCLES.some((p) => p.id === FP_ON_DEMAND_PRE_DEC07.id));
  assert.deepEqual(FP_ON_DEMAND_PRE_DEC07.striking, {
    triggerPctOfBalance: 1, splitFactorByWarning: [1, 0.5, 0.2], breachAtWarning: 4,
  });
  const at = (strikeWarnings: number) => evaluatePayoutCycle(FP_ON_DEMAND_PRE_DEC07, { ...FP_INPUT, strikeWarnings });
  assert.equal(at(0).status, 'eligible');
  assert.equal(at(0).maxRequestUsd, 3500); // On Demand 100%
  assert.equal(at(1).status, 'eligible');
  assert.equal(at(1).maxRequestUsd, 3500, '1º aviso: só registro, split intacto');
  assert.equal(at(2).maxRequestUsd, 1750, '2º aviso: metade');
  assert.equal(at(3).maxRequestUsd, 700, '3º aviso: 20%');
  assert.equal(at(4).status, 'not_eligible', '4º aviso encerra a conta');
  assert.match(at(4).reason, /4º aviso/);
  assert.equal(at(5).status, 'not_eligible');
});

test('R3.13: avisos ausentes bloqueiam (nunca presumem zero); inválidos também', () => {
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND_PRE_DEC07, FP_INPUT).status, 'blocked_contractual_input');
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND_PRE_DEC07, { ...FP_INPUT, strikeWarnings: -1 }).status, 'blocked_contractual_input');
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND_PRE_DEC07, { ...FP_INPUT, strikeWarnings: 1.5 }).status, 'blocked_contractual_input');
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND_PRE_DEC07, { ...FP_INPUT, strikeWarnings: 0 }).status, 'eligible', 'zero declarado é avaliável');
});

test('R3.13: histórico declarado atravessa o salvamento; ausência continua ausência (nunca zero)', () => {
  const declared = captureSavedEvidence({
    mcContext: { payoutCycleHistory: { strikeWarnings: 2, bestDayBeforeCycleUsd: null } },
  });
  assert.deepEqual(
    (declared.mcContext as unknown as { payoutCycleHistory?: unknown }).payoutCycleHistory,
    { strikeWarnings: 2, bestDayBeforeCycleUsd: null },
  );
  const zero = captureSavedEvidence({
    mcContext: { payoutCycleHistory: { strikeWarnings: 0, bestDayBeforeCycleUsd: 0 } },
  });
  assert.deepEqual(
    (zero.mcContext as unknown as { payoutCycleHistory?: unknown }).payoutCycleHistory,
    { strikeWarnings: 0, bestDayBeforeCycleUsd: 0 },
    'zero declarado é preservado como zero',
  );
  const absent = captureSavedEvidence({ mcContext: { numRuns: 100 } });
  assert.equal(
    (absent.mcContext as unknown as { payoutCycleHistory?: unknown }).payoutCycleHistory,
    undefined,
    'não declarado continua ausente — o salvamento não inventa zero',
  );
});

test('R3.13: nenhum preset FundingPips Standard/Pro ganha teto de recompensa inventado', () => {
  for (const id of ['funding-pips-std-10k', 'funding-pips-std-25k', 'funding-pips-std-100k', 'funding-pips-pro-10k', 'funding-pips-pro-100k']) {
    const cap = catalog(id).fundedRules.maxPayoutUsd;
    assert.equal(cap.value, null, id);
    assert.equal(cap.status, 'unverified', id);
  }
});

// ---------------------------------------------------------------------------
// R3.14 · Bulenox e UProfit condicionados à evidência
// ---------------------------------------------------------------------------

test('R3.14 Bulenox: DLL da Option 2 na qualificação; Master sem DLL/DD inventados', () => {
  const m50 = catalog('bulenox-momentum-50k');
  assert.equal(m50.evaluationRules.dailyLossLimit.amountUsd.value, 1200);
  assert.equal(m50.evaluationRules.dailyLossLimit.amountUsd.status, 'verified');
  assert.match(m50.evaluationRules.dailyLossLimit.amountUsd.sourceUrl!, /bulenox\.com\/help-center\/momentum/);
  assert.equal(m50.fundedRules.dailyLossLimit.amountUsd.value, null);
  assert.equal(m50.fundedRules.dailyLossLimit.amountUsd.status, 'unverified', 'DLL da Master não publicada ≠ nenhuma');
  assert.equal(m50.fundedRules.minDailyProfitUsd.value, 150);

  const m25 = catalog('bulenox-momentum-25k');
  assert.equal(m25.evaluationRules.dailyLossLimit.amountUsd.value, 600);
  assert.equal(m25.fundedRules.dailyLossLimit.amountUsd.value, null);
  assert.equal(m25.fundedRules.dailyLossLimit.amountUsd.status, 'unverified');
  assert.equal(m25.fundedRules.minDailyProfitUsd.value, 110);
  // A tabela de US$ 1.000 continua só da avaliação; o DD da Master segue como estava.
  assert.equal(m25.fundedRules.maxDrawdown.amountUsd.value, 1500);
  assert.equal(m25.fundedRules.maxDrawdown.amountUsd.status, 'unverified');
});

test('R3.14 UProfit: DAY histórica com DLL/consistência de 2025 rotulados; 25K sem regra inventada', () => {
  const day = catalog('uprofit-day-eod-50k');
  for (const rules of [day.evaluationRules, day.fundedRules]) {
    assert.equal(rules.dailyLossLimit.amountUsd.value, 1100);
    assert.match(rules.dailyLossLimit.amountUsd.uncertainApplicability!.reason, /DAY 2\.0/);
  }
  assert.equal(day.fundedRules.consistency.pct.value, 30);
  assert.equal(day.fundedRules.consistency.pct.status, 'historical');
  assert.equal(day.fundedRules.maxDrawdown.amountUsd.value, 2000, 'piso histórico preservado');

  const k25 = catalog('uprofit-25k-eod');
  assert.equal(k25.fundedRules.maxDrawdown.amountUsd.value, null, 'sem plano 25K nas tabelas oficiais');
  assert.equal(k25.fundedRules.maxDrawdown.amountUsd.status, 'unverified');
  assert.equal(k25.fundedRules.consistency.pct.value, null);
  assert.equal(k25.fundedRules.consistency.pct.status, 'unverified');
  assert.equal(k25.fundedRules.dailyLossLimit.amountUsd.value, null);
  assert.equal(k25.fundedRules.dailyLossLimit.amountUsd.status, 'unverified');
});

test('R3.14: preset salvo/editado pelo usuário não é sobrescrito pela migração do catálogo', () => {
  const saved = JSON.parse(JSON.stringify(catalog('uprofit-25k-eod')));
  saved.verificationStatus = 'user_assumed';
  saved.fundedRules.maxDrawdown.amountUsd = { value: 1500, status: 'user_assumed', effectiveDate: '2026-11-01' };
  const { firms } = migrateFirmsCatalog([saved], '2026-nov-contractual-v4');
  assert.equal(firms[0]!.fundedRules.maxDrawdown.amountUsd.value, 1500, 'valor editado preservado');
});

// ---------------------------------------------------------------------------
// R3.15 · Blue Guardian: espera do 1º saque não é ciclo recorrente
// ---------------------------------------------------------------------------

test('R3.15: ciclo recorrente continua ausente (fail-closed) e o lifecycle recusa simular payout', () => {
  const bg = catalog('blue-guardian-50k');
  assert.equal(bg.fundedRules.payoutCycleDays.value, null);
  assert.equal(bg.fundedRules.payoutCycleDays.status, 'missing');
  assert.match(bg.fundedRules.payoutCycleDays.missingReason!, /não é ciclo recorrente/);
  assert.equal(bg.fundedRules.minProfitableDays.value, null);
  assert.throws(
    () => runLifecycle(funded('blue-guardian-50k'), Array(45).fill(600)),
    /payoutCycleDays is missing or invalid/,
  );
});
