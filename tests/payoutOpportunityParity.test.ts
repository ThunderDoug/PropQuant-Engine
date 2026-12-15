import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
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
import {
  runUnifiedPortfolioSimulation,
  type UnifiedPortfolioAccount,
  type UnifiedPortfolioScenario,
} from '../src/utils/unifiedPortfolioSimulationEngine.ts';

// ---------------------------------------------------------------------------
// B-08 · Paridade de "contractual payout opportunity" entre Phase 9 (unified),
// Phase 10 (lifecycle) e Phase 11 (path-dependent MC): pico idêntico para o
// mesmo cenário determinístico; cumulativa >= pico sempre.
// ---------------------------------------------------------------------------

const original = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(original);

// Regras enxutas para isolar a métrica: ciclo de payout 1 dia (alinhado ao
// gate da Phase 10 — a Phase 9 não modela ciclo, cf. modelingNotes), buffer 0,
// sem consistência/daily-loss, saque 100% até $1.000.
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
      amountUsd: { ...original.evaluationRules.maxDrawdown.amountUsd, value: 5000, status: 'verified' as const },
      basis: 'balance' as const,
    },
  },
  fundedRules: {
    ...original.fundedRules,
    payoutCycleDays: { ...original.fundedRules.payoutCycleDays, value: 1, status: 'verified' as const },
    dailyLossLimit: { ...original.fundedRules.dailyLossLimit, methodology: 'none' as const },
    maxDrawdown: {
      ...original.fundedRules.maxDrawdown,
      methodology: 'static' as const,
      amountUsd: { ...original.fundedRules.maxDrawdown.amountUsd, value: 5000, status: 'verified' as const },
      basis: 'balance' as const,
    },
    minProfitableDays: { ...original.fundedRules.minProfitableDays, value: 1, status: 'verified' as const },
    minDailyProfitUsd: { ...original.fundedRules.minDailyProfitUsd, value: 0, status: 'verified' as const },
    profitBufferUsd: { ...original.fundedRules.profitBufferUsd, value: 0, status: 'verified' as const },
    minWithdrawalUsd: { ...original.fundedRules.minWithdrawalUsd, value: 1, status: 'verified' as const },
    maxPayoutUsd: { ...original.fundedRules.maxPayoutUsd, value: 1000, status: 'verified' as const },
    maxWithdrawalPct: { ...original.fundedRules.maxWithdrawalPct, value: 100, status: 'verified' as const },
    consistency: { ...original.fundedRules.consistency, methodology: 'none' as const },
  },
};

const PNL = 25;
const DAYS = 3;

function lifecycleDay(index: number): LifecycleScenario {
  return {
    scenarioId: `day-${index + 1}`,
    accounts: {
      'A-1': {
        outcome: {
          grossPnlUsd: PNL,
          outcomeType: 'win',
          accountStatus: 'active',
          payoutStatus: 'eligible',
        },
        path: { dailyPnlUsd: PNL, sessionId: `session-${index + 1}` },
      },
    },
  };
}

const lifecycleAccount: LifecycleAccountConfig = {
  accountId: 'A-1',
  firm,
  initialPhase: 'funded',
};

function jointTemplate(index: number): PathDependentJointScenario {
  return {
    scenarioId: `day-${index + 1}`,
    probability: 1 / DAYS,
    marketEvent: 'flat win',
    outcomes: {
      'A-1': {
        grossPnlUsd: PNL,
        outcomeType: 'win',
        accountStatus: 'active',
        payoutStatus: 'eligible',
      },
    },
    accountPaths: {
      'A-1': {
        sessionId: `session-${index + 1}`,
        sessionIdByPeriod: [`session-1`, `session-2`, `session-3`],
        intradayPeakPnlUsd: PNL,
        intradayAdversePnlUsd: 0,
        realizedPayoutUsd: 0,
      },
    },
  };
}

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

function unifiedScenario(index: number): UnifiedPortfolioScenario {
  return {
    scenarioId: `day-${index + 1}`,
    probability: 1 / DAYS,
    marketEvent: 'flat win',
    outcomes: {
      'A-1': {
        grossPnlUsd: PNL,
        outcomeType: 'win',
        accountStatus: 'active',
        payoutStatus: 'eligible',
      },
    },
    cashFlows: { 'A-1': { cashOutflowUsd: 0, realizedCashInflowUsd: 0 } },
  };
}

const unifiedAccount: UnifiedPortfolioAccount = {
  accountId: 'A-1',
  firmId: firm.firmId,
  firm,
  accountState: { phase: 'funded', cumulativeProfitUsd: 0, priorTradingDays: 0, priorDailyPnlUsd: [] },
  hedgeRatio: 1,
  maxLossUsd: 5000,
  upfrontCashCommitmentUsd: 0,
};

test('B-08: peak idêntico entre Phase 9, Phase 10 e Phase 11 (cenario deterministico)', () => {
  // Phase 10 — replay cronológico de 3 dias.
  const phase10 = runContractualLifecycleSimulation({
    accounts: [lifecycleAccount],
    scenarios: [lifecycleDay(0), lifecycleDay(1), lifecycleDay(2)],
  });

  // Phase 11 — 1 iteracao, 3 periodos, matriz com desfechos identicos.
  const phase11 = runPathDependentPortfolioMonteCarlo({
    accounts: [pathAccount],
    scenarios: [jointTemplate(0), jointTemplate(1), jointTemplate(2)],
    iterations: 1,
    horizonPeriods: DAYS,
    seed: 42,
    availableCashUsd: 100,
  });

  // Phase 9 — mesma matriz/horizonte.
  const phase9 = runUnifiedPortfolioSimulation({
    accounts: [unifiedAccount],
    scenarios: [unifiedScenario(0), unifiedScenario(1), unifiedScenario(2)],
    iterations: 1,
    horizonPeriods: DAYS,
    seed: 42,
    availableCashUsd: 100,
  });

  const peak10 = phase10.peakContractualPayoutOpportunityUsd;
  const peak11 = phase11.expectedPeakContractualPayoutOpportunityUsd;
  const peak9 = phase9.expectedPeakContractualPayoutOpportunityUsd;

  // Sanity: o cenario gera oportunidade real (> 0) nos tres motores.
  assert.ok(peak10 > 0, `peak10 = ${peak10}`);
  assert.ok(peak11 > 0, `peak11 = ${peak11}`);
  assert.ok(peak9 > 0, `peak9 = ${peak9}`);

  const eps = 1e-9;
  assert.ok(Math.abs(peak9 - peak10) <= eps, `peak9 ${peak9} != peak10 ${peak10}`);
  assert.ok(Math.abs(peak10 - peak11) <= eps, `peak10 ${peak10} != peak11 ${peak11}`);
});

test('B-08: cumulativa >= pico sempre (invariante nos tres motores)', () => {
  const phase10 = runContractualLifecycleSimulation({
    accounts: [lifecycleAccount],
    scenarios: [lifecycleDay(0), lifecycleDay(1), lifecycleDay(2)],
  });
  assert.ok(
    phase10.cumulativeContractualPayoutOpportunityUsd >= phase10.peakContractualPayoutOpportunityUsd,
    `phase10 cum ${phase10.cumulativeContractualPayoutOpportunityUsd} < peak ${phase10.peakContractualPayoutOpportunityUsd}`
  );
  for (const snap of phase10.scenarioSnapshots) {
    assert.ok(
      snap.contractualPayoutOpportunityUsd >= snap.peakContractualPayoutOpportunityUsd,
      `snapshot ${snap.scenarioId}`
    );
  }

  const phase11 = runPathDependentPortfolioMonteCarlo({
    accounts: [pathAccount],
    scenarios: [jointTemplate(0), jointTemplate(1), jointTemplate(2)],
    iterations: 5,
    horizonPeriods: DAYS,
    seed: 7,
    availableCashUsd: 100,
  });
  assert.ok(
    phase11.expectedCumulativeContractualPayoutOpportunityUsd >=
      phase11.expectedPeakContractualPayoutOpportunityUsd,
    `phase11 cum ${phase11.expectedCumulativeContractualPayoutOpportunityUsd} < peak ${phase11.expectedPeakContractualPayoutOpportunityUsd}`
  );
});

test('B-08: campo antigo continua como alias documentado da cumulativa', () => {
  const phase11 = runPathDependentPortfolioMonteCarlo({
    accounts: [pathAccount],
    scenarios: [jointTemplate(0), jointTemplate(1), jointTemplate(2)],
    iterations: 3,
    horizonPeriods: DAYS,
    seed: 7,
    availableCashUsd: 100,
  });
  assert.equal(
    phase11.expectedContractualPayoutOpportunityUsd,
    phase11.expectedCumulativeContractualPayoutOpportunityUsd
  );

  const phase10 = runContractualLifecycleSimulation({
    accounts: [lifecycleAccount],
    scenarios: [lifecycleDay(0), lifecycleDay(1), lifecycleDay(2)],
  });
  assert.equal(
    phase10.totalContractualPayoutOpportunityUsd,
    phase10.cumulativeContractualPayoutOpportunityUsd
  );
});
