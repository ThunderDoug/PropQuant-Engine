import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';
import {
  optimizeContractAwareHedgeRatios,
  type HedgeRatioAccount,
  type HedgeRatioScenario,
} from '../src/utils/contractAwareHedgeRatioEngine.ts';
import {
  OPTIMIZATION_ASSUMPTION_NOTES,
  optimizeContractualPayoffAllocation,
  type ContractAccountSlot,
  type ContractOptimizationScenario,
} from '../src/utils/contractualPayoffOptimizationEngine.ts';

// ---------------------------------------------------------------------------
// B-09 · Honestidade da otimização: os dois engines expõem `assumptionNotes`
// obrigatório com texto fixo versionado — sempre visível na UI, sem mudança
// de cálculo.
// ---------------------------------------------------------------------------

const EXPECTED_NOTES = [
  'Avaliação one-step: sem drawdown/daily-loss path-dependent; breach depende do accountStatus informado na matriz.',
  'Resultado condicional à matriz de cenários; matriz não representa regime futuro.',
];

// ---- fixtures espelhadas dos testes existentes de cada engine ----
const lucid = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(lucid);

const hedgeAccount: HedgeRatioAccount = {
  accountId: 'A-1',
  firm: lucid,
  accountState: {
    phase: 'evaluation_phase_1',
    cumulativeProfitUsd: 0,
    priorTradingDays: 0,
    priorDailyPnlUsd: [],
  },
  ratio: { min: 0, max: 2, step: 1 },
};

const hedgeScenarios: HedgeRatioScenario[] = [
  {
    scenarioId: 'up',
    probability: 0.6,
    outcomes: {
      'A-1': { grossPnlUsd: 100, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'not_eligible' },
    },
  },
  {
    scenarioId: 'down',
    probability: 0.4,
    outcomes: {
      'A-1': { grossPnlUsd: -50, outcomeType: 'loss', accountStatus: 'active', payoutStatus: 'not_eligible' },
    },
  },
];

const foundApex = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'apex-50k');
if (!foundApex) {
  throw new Error('Apex 50K fixture must exist');
}
const apex: PropFirmPreset = foundApex;

function contractVariant(firmId: string, name: string, profitBufferUsd: number): PropFirmPreset {
  return {
    ...apex,
    id: firmId,
    firmId,
    name,
    fundedRules: {
      ...apex.fundedRules,
      profitBufferUsd: { ...apex.fundedRules.profitBufferUsd, value: profitBufferUsd },
    },
  };
}

const lowBufferFirm = contractVariant('test-low-buffer', 'Low Buffer Contract', 0);
const highBufferFirm = contractVariant('test-high-buffer', 'High Buffer Contract', 3400);

const fundedState = {
  phase: 'funded' as const,
  cumulativeProfitUsd: 3600,
  priorDailyPnlUsd: Array.from({ length: 8 }, () => 450),
};

function slot(accountId: string): ContractAccountSlot {
  return {
    accountId,
    alternatives: [
      { alternativeId: 'low-buffer', firm: lowBufferFirm, accountState: fundedState },
      { alternativeId: 'high-buffer', firm: highBufferFirm, accountState: fundedState },
    ],
  };
}

const payoffScenarios: ContractOptimizationScenario[] = [
  {
    scenarioId: 'payout-window-open',
    probability: 0.75,
    outcomes: {
      'A-1': { grossPnlUsd: 0, outcomeType: 'flat', accountStatus: 'active', payoutStatus: 'eligible' },
      'B-1': { grossPnlUsd: 0, outcomeType: 'flat', accountStatus: 'active', payoutStatus: 'eligible' },
    },
  },
  {
    scenarioId: 'payout-restricted',
    probability: 0.25,
    outcomes: {
      'A-1': { grossPnlUsd: 0, outcomeType: 'flat', accountStatus: 'active', payoutStatus: 'blocked' },
      'B-1': { grossPnlUsd: 0, outcomeType: 'flat', accountStatus: 'active', payoutStatus: 'blocked' },
    },
  },
];

test('B-09: hedge engine expõe assumptionNotes (optimal e infeasible)', () => {
  const optimal = optimizeContractAwareHedgeRatios([hedgeAccount], hedgeScenarios);
  assert.equal(optimal.status, 'optimal');
  assert.deepEqual(optimal.assumptionNotes, EXPECTED_NOTES);

  // Receita do teste existente: exposição mínima 1 (força risco) + teto de
  // prob. de perda 0.3 < 0.4 do cenário down → infeasible.
  const positiveExposureAccount: HedgeRatioAccount = {
    ...hedgeAccount,
    ratio: { min: 1, max: 2, step: 1 },
  };
  const infeasible = optimizeContractAwareHedgeRatios([positiveExposureAccount], hedgeScenarios, {
    constraints: { maxProbabilityOfCombinedLoss: 0.3 },
  });
  assert.equal(infeasible.status, 'infeasible');
  assert.deepEqual(infeasible.assumptionNotes, EXPECTED_NOTES);
});

test('B-09: payoff engine expõe assumptionNotes (optimal e infeasible)', () => {
  const optimal = optimizeContractualPayoffAllocation(
    [slot('A-1'), slot('B-1')],
    payoffScenarios
  );
  assert.equal(optimal.status, 'optimal');
  assert.deepEqual(optimal.assumptionNotes, EXPECTED_NOTES);

  const infeasible = optimizeContractualPayoffAllocation(
    [slot('A-1'), slot('B-1')],
    payoffScenarios,
    { constraints: { minimumDistinctFirms: 99 } }
  );
  assert.equal(infeasible.status, 'infeasible');
  assert.deepEqual(infeasible.assumptionNotes, EXPECTED_NOTES);
});

test('B-09: os dois engines retornam exatamente as mesmas notas versionadas', () => {
  const hedge = optimizeContractAwareHedgeRatios([hedgeAccount], hedgeScenarios);
  const payoff = optimizeContractualPayoffAllocation([slot('A-1'), slot('B-1')], payoffScenarios);
  assert.deepEqual(hedge.assumptionNotes, payoff.assumptionNotes);
  assert.deepEqual([...OPTIMIZATION_ASSUMPTION_NOTES], EXPECTED_NOTES);
  // Texto fixo versionado: nunca vazio, sempre 2 notas.
  assert.equal(hedge.assumptionNotes.length, 2);
});
