import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleScenario,
} from '../src/utils/contractualLifecycleEngine.ts';
import {
  calculateArbitrage,
  computePhaseDrawdownFloor,
  evaluatePayoutEligibility,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant.ts';

// Regras conferidas em docs/audit/topstep-2026-12-auditoria.md.

function preset(id: string): PropFirmPreset {
  const found = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(found, `preset ausente: ${id}`);
  return found;
}

const standard = preset('topstep-50k');
const consistency = preset('topstep-combine-50k-xfa');

/** Cópia do preset sem os comportamentos novos (controle dos testes de motor). */
function withoutMllBehaviors(firm: PropFirmPreset): PropFirmPreset {
  const copy = structuredClone(firm);
  for (const rules of [copy.evaluationRules, copy.fundedRules]) {
    delete rules.maxDrawdown.realTimeBreach;
    delete rules.maxDrawdown.lockAfterFirstPayout;
  }
  delete copy.fundedRules.requireCycleNetProfit;
  return copy;
}

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 49,
  activationFeeUsd: 149,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 1000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

function days(...pnls: number[]): DailyTradeEntry[] {
  return pnls.map((mesaPnlUsd, i) => ({ id: `d${i + 1}`, mesaPnlUsd, intradayPeakOffsetUsd: 0 }));
}

test('os dois presets Topstep seguem as regras oficiais comuns', () => {
  for (const firm of [standard, consistency]) {
    for (const rules of [firm.evaluationRules, firm.fundedRules]) {
      assert.equal(rules.maxDrawdown.methodology, 'trailing_eod_locked');
      assert.equal(rules.maxDrawdown.lockOffsetUsd, 0);
      assert.equal(rules.maxDrawdown.realTimeBreach, true);
      assert.equal(rules.dailyLossLimit.methodology, 'none', 'DLL é opcional e vem desligado');
    }
    assert.equal(firm.fundedRules.maxDrawdown.lockAfterFirstPayout, true);
    assert.equal(firm.fundedRules.requireCycleNetProfit, true);
    assert.equal(firm.evaluationRules.minTradingDays.value, 2);
    assert.equal(firm.evaluationRules.consistency.methodology, 'best_day_over_net_profit');
    assert.equal(firm.evaluationRules.consistency.pct.value, 55);
    assert.equal(firm.evaluationRules.newsTradingRestricted, true);
    assert.equal(firm.fundedRules.minWithdrawalUsd.value, 125);
    assert.equal(firm.fundedRules.maxWithdrawalPct.value, 50);
  }
});

test('cada preset representa um caminho XFA', () => {
  const s = standard.fundedRules;
  assert.deepEqual(
    [s.minProfitableDays.value, s.minDailyProfitUsd.value, s.payoutCycleDays.value, s.maxPayoutUsd.value],
    [5, 150, 5, 2000]
  );
  assert.equal(s.consistency.methodology, 'none');

  const c = consistency.fundedRules;
  assert.deepEqual(
    [c.minProfitableDays.value, c.minDailyProfitUsd.value, c.payoutCycleDays.value, c.maxPayoutUsd.value],
    [3, 0, 3, 3000]
  );
  assert.equal(c.consistency.pct.value, 40);
});

test('status, viabilidade e avisos de validação não mudaram', () => {
  assert.equal(standard.verificationStatus, 'verified');
  assert.equal(consistency.verificationStatus, 'unverified');
  assert.equal(standard.viability, 'Moderada');
  assert.equal(consistency.viability, 'Moderada');
  assert.deepEqual(validateFirmContract(standard).unverifiedWarnings, []);
  assert.deepEqual(validateFirmContract(consistency).unverifiedWarnings, [
    'Consistência (Avaliação) pendente de verificação oficial',
  ]);
});

test('o piso trava no saldo inicial e, após saque, vai para lá mesmo com pico baixo', () => {
  const rule = standard.fundedRules.maxDrawdown;
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, rule, 51_000), 49_000);
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, rule, 55_000), 50_000);
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, rule, 51_000, true), 50_000);
  // Sem a flag, `hasPaidOut` não altera nada (demais firmas).
  const plain = withoutMllBehaviors(standard).fundedRules.maxDrawdown;
  assert.equal(computePhaseDrawdownFloor(50_000, 2000, plain, 51_000, true), 49_000);
});

test('daily sim: após o 1º saque, perder o saldo retido encerra a conta', () => {
  // Avaliação (2 × 1500), 5 dias de +200, saque intermediário e um dia de -600.
  const entries = days(1500, 1500, 200, 200, 200, 200, 200, -600);
  const run = (firm: PropFirmPreset) =>
    runDailySimulation(entries, firm, arb, 0.5, true, undefined, false, true);

  const result = run(standard);
  const payoutStep = result.steps[6]!;
  assert.equal(payoutStep.payoutExecutedUsd, 420); // 50% de 1000, split 90%, menos $30 de transferência
  assert.equal(result.steps[7]!.drawdownFloorUsd, 50_000);
  assert.equal(result.status, 'Reprovado (Stop)');

  const control = run(withoutMllBehaviors(standard));
  assert.equal(control.steps[7]!.drawdownFloorUsd, 49_000);
  assert.notEqual(control.status, 'Reprovado (Stop)');
});

test('daily sim: excursão intradiária até o MLL encerra mesmo com dia positivo', () => {
  const entries: DailyTradeEntry[] = [
    { id: 'd1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 2000 },
  ];
  assert.equal(runDailySimulation(entries, standard, arb, 0.5).status, 'Reprovado (Stop)');
  assert.notEqual(
    runDailySimulation(entries, withoutMllBehaviors(standard), arb, 0.5).status,
    'Reprovado (Stop)'
  );
});

test('Monte Carlo usa o MLL em tempo real e o piso pós-saque', () => {
  const mcArb = { ...arb, payoutGrossProfitUsd: 4000 };
  const hedge = calculateArbitrage(mcArb).hedgeFactor;
  const options = { numRuns: 1000, seed: 202611, fundedShortTargetUsd: 150 };

  const adverse = runMonteCarloSimulation(standard, mcArb, hedge, {
    ...options,
    intradayAdverseOffsetUsd: 2000,
  });
  assert.equal(adverse.stopInEvalCount, 1000);

  // Trava artificial em inicial + 1000: acima do saldo retido, logo ninguém
  // sobrevive ao 1º saque — no máximo um saque por jornada.
  const strict = structuredClone(standard);
  strict.fundedRules.maxDrawdown.lockOffsetUsd = 1000;
  strict.fundedRules.maxDrawdown.methodology = 'trailing_eod_locked';
  const strictRun = runMonteCarloSimulation(strict, mcArb, hedge, options);
  assert.ok(strictRun.payoutCount > 0);
  assert.equal(strictRun.avgPayoutsPerRun, strictRun.payoutCount / 1000);

  const relaxed = structuredClone(strict);
  delete relaxed.fundedRules.maxDrawdown.lockAfterFirstPayout;
  const relaxedRun = runMonteCarloSimulation(relaxed, mcArb, hedge, options);
  assert.ok(relaxedRun.avgPayoutsPerRun > relaxedRun.payoutCount / 1000);
});

test('consistência funded é medida no lucro do ciclo, que precisa ser positivo', () => {
  // Saldo acumulado +2000, mas o ciclo atual soma 900 com melhor dia de 500 (55,6%).
  const window = [500, 200, 200].map((netMesaPnlUsd) => ({ netMesaPnlUsd }));
  const strict = evaluatePayoutEligibility(52_000, window, consistency);
  assert.equal(strict.consistencyRatioPct, 55.56);
  assert.equal(strict.isEligible, false);
  const legacy = evaluatePayoutEligibility(52_000, window, withoutMllBehaviors(consistency));
  assert.equal(legacy.consistencyRatioPct, 25);
  assert.equal(legacy.isEligible, true);

  // Standard: 5 dias vencedores não bastam se o ciclo fechou no prejuízo.
  const losingCycle = [200, 200, 200, 200, 200, -1200].map((netMesaPnlUsd) => ({ netMesaPnlUsd }));
  const blocked = evaluatePayoutEligibility(51_000, losingCycle, standard);
  assert.equal(blocked.isEligible, false);
  assert.ok(blocked.blockedReasons.some((r) => r.includes('Ciclo de saque sem lucro líquido')));
});

function step(
  index: number,
  pnl: number,
  path: Partial<LifecycleScenario['accounts']['A']['path']> = {},
  payoutStatus: 'approved' | 'not_eligible' = 'not_eligible'
): LifecycleScenario {
  return {
    scenarioId: `s${index}`,
    accounts: {
      A: {
        outcome: {
          grossPnlUsd: pnl,
          outcomeType: pnl >= 0 ? 'win' : 'loss',
          accountStatus: 'active',
          payoutStatus,
        },
        path: { dailyPnlUsd: pnl, sessionId: `day-${index}`, ...path },
      },
    },
  };
}

function replay(firm: PropFirmPreset, scenarios: LifecycleScenario[]) {
  return runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm, initialPhase: 'funded' }],
    scenarios,
  });
}

test('lifecycle: MLL em tempo real', () => {
  const dip = [step(1, 100, { intradayAdversePnlUsd: -2000 })];
  assert.equal(replay(standard, dip).terminalAccounts.A!.status, 'breached');
  assert.equal(replay(withoutMllBehaviors(standard), dip).terminalAccounts.A!.status, 'active');
});

test('lifecycle: após o saque o MLL vai a $0 e o ciclo recomeça', () => {
  const firstCycle = [1, 2, 3, 4].map((i) => step(i, 200));
  firstCycle.push(step(5, 200, { realizedPayoutUsd: 420 }, 'approved'));

  const loss = [...firstCycle, step(6, -600)];
  assert.equal(replay(standard, loss).terminalAccounts.A!.status, 'breached');
  assert.equal(replay(withoutMllBehaviors(standard), loss).terminalAccounts.A!.status, 'active');

  // Só um dia >= $150 no novo ciclo: os 5 dias já pagos não contam de novo.
  const secondCycle = [200, 50, 50, 50, 50].map((pnl, i) => step(6 + i, pnl, {}, 'approved'));
  const last = replay(standard, [...firstCycle, ...secondCycle]).steps.at(-1)!;
  assert.equal(last.contractualPayoutOpportunityUsd, 0);
});

test('lifecycle: o dia do pedido de saque fica no ciclo pago, não no seguinte', () => {
  const paid = [1, 2, 3, 4].map((i) => step(i, 200));
  paid.push(step(5, 200, { realizedPayoutUsd: 420 }, 'approved'));
  const next = [6, 7, 8, 9, 10].map((i) => step(i, 200, {}, 'approved'));
  const opportunities = replay(standard, [...paid, ...next])
    .steps.slice(5)
    .map((s) => s.contractualPayoutOpportunityUsd > 0);
  // Se o dia 5 contasse de novo, o dia 9 já fecharia os 5 dias vencedores.
  assert.deepEqual(opportunities, [false, false, false, false, true]);
});
