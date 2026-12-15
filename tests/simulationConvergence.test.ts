import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleAccountConfig,
  type LifecycleScenario,
} from '../src/utils/contractualLifecycleEngine.ts';
import {
  runPathDependentPortfolioMonteCarlo,
  type PathDependentJointScenario,
  type PathDependentPortfolioAccount,
} from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import { makeDailyLossRule } from '../src/utils/contractual.ts';
import { calculateArbitrage, runDailySimulation } from '../src/utils/quantEngine.ts';

// ---------------------------------------------------------------------------
// B-10 · Teste de convergência entre caminhos de simulação.
//
// Cenário determinístico de 1 conta (mesmos trades/estado) → resultados
// exatamente iguais onde o contrato é o mesmo (piso, breach). Onde as
// construções diferem (estocástico vs determinístico), comparamos invariantes.
// A matriz de semânticas completa vive em
// docs/audit/simulation-semantics-matrix.md.
// ---------------------------------------------------------------------------

const base = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(base);

const trailingDd = {
  ...base.fundedRules.maxDrawdown,
  methodology: 'trailing_eod' as const,
  basis: 'equity' as const,
  amountUsd: { ...base.fundedRules.maxDrawdown.amountUsd, value: 2000, status: 'verified' as const },
  lockOffsetUsd: null,
};

// Mesma regra de piso em avaliação e funded → fases trocam sem efeito no piso.
const firm: PropFirmPreset = {
  ...base,
  evaluationRules: {
    ...base.evaluationRules,
    maxDrawdown: trailingDd,
  },
  fundedRules: {
    ...base.fundedRules,
    maxDrawdown: trailingDd,
  },
};

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};
const hedgeFactor = calculateArbitrage(arb).hedgeFactor;

function entries(pnls: number[]): DailyTradeEntry[] {
  return pnls.map((mesaPnlUsd, index) => ({
    id: `d${index + 1}`,
    mesaPnlUsd,
    intradayPeakOffsetUsd: 0,
  }));
}

function lifecyclePaths(pnls: number[]): LifecycleScenario[] {
  return pnls.map((dailyPnlUsd, index) => ({
    scenarioId: `d${index + 1}`,
    accounts: {
      'A-1': {
        outcome: {
          grossPnlUsd: dailyPnlUsd,
          outcomeType: dailyPnlUsd >= 0 ? 'win' : 'loss',
          accountStatus: 'active',
          payoutStatus: 'not_eligible',
        },
        path: {
          dailyPnlUsd,
          sessionId: `session-${index + 1}`,
          intradayPeakPnlUsd: Math.max(0, dailyPnlUsd),
          intradayAdversePnlUsd: Math.min(0, dailyPnlUsd),
        },
      },
    },
  }));
}

const lifecycleAccount: LifecycleAccountConfig = {
  accountId: 'A-1',
  firm,
  initialPhase: 'evaluation_phase_1',
};

test('B-10: piso, breach e saldo finais idênticos — daily vs lifecycle (determinístico)', () => {
  // Trailing EOD $2.000 (equity): hwm sobe com fechamentos; dia 5 fecha em
  // 48.900 <= piso 49.000 (hwm 51.000 − 2.000) → breach nos dois motores.
  const pnls = [500, 300, -200, 400, -2100];

  const daily = runDailySimulation(entries(pnls), firm, arb, hedgeFactor);
  const lifecycle = runContractualLifecycleSimulation({
    accounts: [lifecycleAccount],
    scenarios: lifecyclePaths(pnls),
  });

  // Mesma sequência de pisos dia a dia (fonte única computePhaseDrawdownFloor).
  const dailyFloors = daily.steps.map((step) => step.drawdownFloorUsd);
  const lifecycleFloors = lifecycle.steps.map((step) => step.drawdownFloorUsd);
  assert.deepEqual(dailyFloors, lifecycleFloors, 'piso diário divergente');
  assert.deepEqual(dailyFloors, [48500, 48800, 48800, 49000, 49000]);

  // Mesma decisão de breach no mesmo dia.
  assert.equal(daily.status, 'Reprovado (Stop)');
  assert.ok(daily.steps[4]!.violationReason, 'daily sem motivo de breach no dia 5');
  assert.equal(lifecycle.terminalAccounts['A-1']!.status, 'breached');
  assert.ok(lifecycle.steps[4]!.violationReason, 'lifecycle sem motivo de breach no dia 5');

  // Mesmo saldo final (breach-day P&L é retido nos dois motores).
  const dailyFinalEquity = daily.steps[4]!.mesaPhaseEquityUsd;
  assert.equal(dailyFinalEquity, 48900);
  assert.equal(lifecycle.terminalAccounts['A-1']!.balanceUsd, 48900);
});

test('B-10: soft daily loss 3x/30d encerra no mesmo dia — daily vs lifecycle', () => {
  const softFirm: PropFirmPreset = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: makeDailyLossRule(500, 'balance_based', 'verified', '17:00', 'America/New_York', '2026-11-01', undefined, {
        mode: 'soft',
        maxOccurrences: 3,
        windowDays: 30,
      }),
    },
    fundedRules: {
      ...firm.fundedRules,
      dailyLossLimit: makeDailyLossRule(500, 'balance_based', 'verified', '17:00', 'America/New_York', '2026-11-01', undefined, {
        mode: 'soft',
        maxOccurrences: 3,
        windowDays: 30,
      }),
    },
  };

  // 3 estouros de $500 (dias 1, 3, 5) — piso nunca é tocado (fica em 48.000).
  const pnls = [-600, 100, -600, 100, -600];

  const daily = runDailySimulation(entries(pnls), softFirm, arb, hedgeFactor);
  const lifecycle = runContractualLifecycleSimulation({
    accounts: [{ ...lifecycleAccount, firm: softFirm }],
    scenarios: lifecyclePaths(pnls),
  });

  assert.equal(daily.status, 'Reprovado (Stop)');
  assert.ok(
    daily.steps[4]!.violationReason?.includes('soft'),
    `motivo inesperado: ${daily.steps[4]!.violationReason}`
  );
  assert.equal(lifecycle.terminalAccounts['A-1']!.status, 'breached');
  // B-23: mensagens de breach ALINHADAS — lifecycle delega a evaluateDailyBreach.
  assert.equal(lifecycle.steps[4]!.violationReason, daily.steps[4]!.violationReason);
  assert.match(lifecycle.steps[4]!.violationReason ?? '', /soft/);

  // Dias sobrevividos antes da exaustão idênticos (soft não mata antes da 3x).
  // daily usa `undefined` e lifecycle `null` para "sem violação" — ambos falsy.
  assert.ok(!daily.steps[3]!.violationReason);
  assert.ok(!lifecycle.steps[3]!.violationReason);
});

test('B-10: wrapper Phase 11 reproduz exatamente o replay direto da Phase 10', () => {
  const pnls = [25, 25];
  const fundedAccount = { ...lifecycleAccount, initialPhase: 'funded' as const };

  const direct = runContractualLifecycleSimulation({
    accounts: [fundedAccount],
    scenarios: lifecyclePaths(pnls),
  });

  const templates: PathDependentJointScenario[] = pnls.map((grossPnlUsd, index) => ({
    scenarioId: `d${index + 1}`,
    probability: 0.5,
    marketEvent: 'flat win',
    outcomes: {
      'A-1': {
        grossPnlUsd,
        outcomeType: 'win' as const,
        accountStatus: 'active' as const,
        payoutStatus: 'eligible' as const,
      },
    },
    accountPaths: {
      'A-1': {
        sessionId: `session-${index + 1}`,
        sessionIdByPeriod: ['session-1', 'session-2'],
        intradayPeakPnlUsd: Math.max(0, grossPnlUsd),
        intradayAdversePnlUsd: 0,
        realizedPayoutUsd: 0,
      },
    },
  }));

  const pathAccount: PathDependentPortfolioAccount = {
    accountId: 'A-1',
    firm,
    initialPhase: 'funded',
    initialBalanceUsd: firm.accountSize,
    initialEquityUsd: firm.accountSize,
    initialCumulativeProfitUsd: 0,
    initialHighWaterMarkUsd: firm.accountSize,
    initialPriorDailyPnlUsd: [],
    initialPriorTradingDays: 0,
    initialPayoutCycleElapsedDays: 0,
    hedgeRatio: 1,
  };

  const wrapped = runPathDependentPortfolioMonteCarlo({
    accounts: [pathAccount],
    scenarios: templates,
    iterations: 1,
    horizonPeriods: 2,
    seed: 11,
    availableCashUsd: 100,
    samplePathCount: 1,
  });

  const sample = wrapped.samplePaths[0];
  assert.ok(sample);
  // terminalAccountBalanceUsd é Record<accountId, number> no sample do MC.
  assert.equal(
    sample.terminalAccountBalanceUsd['A-1'],
    direct.terminalAccounts['A-1']!.balanceUsd
  );
  assert.equal(
    wrapped.expectedContractualPayoutOpportunityUsd,
    direct.totalContractualPayoutOpportunityUsd
  );
  assert.equal(
    wrapped.expectedPeakContractualPayoutOpportunityUsd,
    direct.peakContractualPayoutOpportunityUsd
  );
});

test('B-10: invariantes estocástico vs determinístico (piso monotone / breach sob risco)', () => {
  // Todos vencem → piso (trailing) nunca desce e a conta sobrevive.
  const wins = runDailySimulation(
    entries([400, 300, 500, 200, 450]),
    firm,
    arb,
    hedgeFactor
  );
  assert.notEqual(wins.status, 'Reprovado (Stop)');
  const winFloors = wins.steps.map((step) => step.drawdownFloorUsd);
  for (let i = 1; i < winFloors.length; i += 1) {
    assert.ok(winFloors[i]! >= winFloors[i - 1]!, 'piso trailing desceu em sequência de vitórias');
  }
  assert.ok(winFloors[winFloors.length - 1]! >= firm.accountSize - 2000);

  // Todas perdem → breach antes/ao tocar o piso inicial (50.000 − 2.000).
  const losses = runDailySimulation(
    entries([-400, -400, -400, -400, -400]),
    firm,
    arb,
    hedgeFactor
  );
  assert.equal(losses.status, 'Reprovado (Stop)');
  const lossFloors = losses.steps.map((step) => step.drawdownFloorUsd);
  for (const floor of lossFloors) {
    assert.ok(floor >= firm.accountSize - 2000, 'piso caiu abaixo do piso inicial − risco');
  }
});
