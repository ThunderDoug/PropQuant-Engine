import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { formToPreset, presetToForm } from '../src/components/PropFirmsModule.tsx';
import type { ArbitrageInputs, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import type { HistoryRecord } from '../src/types/history.ts';
import { evaluateConsistency, evaluatePayoutEligibility, getPayoutCapUsd, getScalingLimit } from '../src/utils/quantEngine.ts';
import { resolveDailyLossLimitUsd, runDailySimulation } from '../src/utils/quant/daily.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import { calculateFundedMethod101 } from '../src/utils/quant/method101.ts';
import { calculateArbitrage } from '../src/utils/quant/arbitrage.ts';
import { normalizePropFirmPreset } from '../src/utils/contractual.ts';
import { exportSimulationsToCsv } from '../src/utils/quant/csv.ts';
import { classifySimulations } from '../src/utils/contractualExports.ts';
import { buildHistoryCsv, buildHistoryJson } from '../src/utils/history.ts';
import { parseCsv } from '../src/utils/dataset/csv.ts';

const catalog = (id: string): PropFirmPreset => structuredClone(BASE_CATALOG.find((firm) => firm.id === id)!);

function payout(firm: PropFirmPreset, profitUsd: number, completed = 0) {
  const days = firm.fundedRules.minDailyProfitUsd.value ?? 0;
  const stepProfit = profitUsd / 5;
  return evaluatePayoutEligibility(firm.accountSize + profitUsd,
    Array.from({ length: 5 }, () => ({ netMesaPnlUsd: stepProfit })), firm, undefined, 0, {
      brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0,
      payoutsCompletedCount: completed, payoutsReceivedCumulativeUsd: completed * days,
      payoutsGrossDebitedCumulativeUsd: completed * days,
    });
}

test('Apex 25K: DLL tiers usam o fechamento anterior e a consistência 50% é estrita', () => {
  const firm = catalog('apex-25k-eod');
  const rule = firm.fundedRules.dailyLossLimit;
  assert.deepEqual(rule.tieredDailyLoss?.tiers.map((tier) => tier.dailyLossLimitUsd), [500, 500, 1250]);
  assert.deepEqual([0, 999, 1000, 1999, 2000].map((profit) => resolveDailyLossLimitUsd(rule, 500, profit)), [500, 500, 500, 500, 1250]);
  const consistency = evaluateConsistency([50, 50], 100, 100, firm.fundedRules.consistency);
  assert.equal(consistency.ratioPct, 50);
  assert.equal(consistency.passed, false);
});

test('Apex 50K: DLL, scaling e os seis tetos de payout seguem a tabela oficial', () => {
  const firm = catalog('apex-50k-eod-pa');
  assert.deepEqual(firm.fundedRules.dailyLossLimit.tieredDailyLoss?.tiers.map((tier) => tier.dailyLossLimitUsd), [1000, 1000, 2000, 3000]);
  assert.deepEqual([0, 1499, 1500, 2999, 3000, 5999, 6000].map((profit) => getScalingLimit(firm, profit)?.maxMiniLots), [2, 2, 3, 3, 4, 4, 4]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((completed) => getPayoutCapUsd(firm, completed)), [1500, 1500, 2000, 2500, 2500, 3000, 3000]);
  assert.equal(firm.fundedRules.maxPayoutCount?.value, 6);
  assert.equal(payout(firm, 20_000, 5).isContractuallyEligible, true);
  assert.equal(payout(firm, 20_000, 6).isContractuallyEligible, false);
});

test('Apex: safety net, saldo mínimo de request e payout mínimo não são somados duas vezes', () => {
  for (const [id, buffer, requestBalance] of [['apex-25k-eod', 1100, 26_600], ['apex-50k-eod-pa', 2100, 52_600]] as const) {
    const firm = catalog(id);
    assert.equal(firm.fundedRules.profitBufferUsd.value, buffer);
    assert.equal(firm.fundedRules.minimumBalanceToRequestUsd?.value, requestBalance);
    const below = payout(firm, buffer + 499.99);
    assert.equal(below.isEligible, false, id);
    assert.match(below.blockedReasons.join(' '), /Saldo atual/);
    const boundary = payout(firm, buffer + 500);
    assert.deepEqual([boundary.isEligible, boundary.grossEligibleWithdrawalUsd, boundary.retainedBalanceUsd], [true, 500, firm.accountSize + buffer], id);
  }
});

test('UProfit DAY: DLL e scaling são históricos, com base de saldo atual e igualdade permitida na consistência', () => {
  const firm = catalog('uprofit-day-eod-50k');
  for (const rule of [firm.evaluationRules.dailyLossLimit, firm.fundedRules.dailyLossLimit]) {
    assert.equal(rule.amountUsd.value, 1100);
    assert.equal(rule.amountUsd.status, 'historical');
    assert.equal(rule.breachMode, 'hard');
    assert.ok(rule.amountUsd.uncertainApplicability);
  }
  assert.deepEqual([0, 1500, 1501].map((balance) => getScalingLimit(firm, balance)?.maxMiniLots), [2, 2, 3]);
  assert.equal(firm.fundedRules.scalingPlan?.basis, 'current_balance');
  assert.equal(firm.fundedRules.scalingPlan?.status, 'historical');
  assert.equal(evaluateConsistency([30, 30, 30, 10], 100, 100, firm.fundedRules.consistency).passed, true);
  assert.equal(evaluateConsistency([30, 70], 100, 100, firm.fundedRules.consistency).passed, false);
});

test('limpar uma taxa de ativação conhecida produz ausente; digitar de novo não herda verified', () => {
  const firm = catalog('uprofit-day-eod-50k');
  const cleared = formToPreset({ ...presetToForm(firm), activationFeeUsd: 0, activationFeeMissing: true }, firm);
  assert.equal(cleared.pricing.activationFee.value, null);
  assert.equal(cleared.pricing.activationFee.status, 'missing');
  const restored = formToPreset({ ...presetToForm(cleared), activationFeeUsd: 150, activationFeeMissing: false }, cleared);
  assert.equal(restored.pricing.activationFee.value, 150);
  assert.equal(restored.pricing.activationFee.status, 'user_assumed');
});

function feeInputs(activationFeeUsd: number | null): ArbitrageInputs {
  const firm = catalog('uprofit-day-eod-50k');
  return {
    hedgeFactorMode: 'fee_only',
    drawdownUsd: firm.maxDrawdownUsd,
    evaluationFeeUsd: 78,
    activationFeeUsd,
    additionalProfitUsd: 0,
    totalTargetUsd: 3_000,
    payoutGrossProfitUsd: 1_000,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
  };
}

function savedWithFee(id: string, activationFeeUsd: number | null): SavedSimulation {
  return {
    id,
    createdAt: '2026-12-23T00:00:00.000Z',
    firmName: 'UProfit',
    firmModel: 'Day EOD 50K',
    contractVersion: 'test',
    arbitrageInputs: feeInputs(activationFeeUsd),
    hedgeFactor: 1,
    scenarioANet: 0,
    scenarioBFirstNet: 0,
    instrumentId: 'US100',
    propFirmLot: 1,
    brokerHedgeLot: 1,
    requiredEquityUsd: 0,
    realDepositUsd: 0,
    bonusPct: 0,
  };
}

function historyWithFee(id: string, activationFeeUsd: number | null): HistoryRecord {
  return {
    id,
    type: 'scenario_save',
    categories: ['scenario'],
    status: 'completed',
    version: { app: 'test', recordSchema: 1 },
    snapshot: {
      firmName: 'UProfit',
      plan: 'Day EOD 50K',
      evaluationFeeUsd: 78,
      activationFeeUsd,
      drawdownUsd: 2_000,
      result: { finalNetOutcomeUsd: 0 },
    },
  };
}

test('taxa zero é conhecida; taxa null invalida o arbitrage e não vira custo zero', () => {
  const unknown = calculateArbitrage(feeInputs(null));
  assert.equal(unknown.isValid, false);
  assert.match(unknown.validationError ?? '', /Taxa de Ativação Funded não informada/);

  const zero = calculateArbitrage(feeInputs(0));
  assert.equal(zero.isValid, true);
  assert.equal(zero.scenarioB.activationFeePaid, 0);

  const known = calculateArbitrage(feeInputs(150));
  assert.equal(known.isValid, true);
  assert.equal(known.scenarioB.activationFeePaid, 150);
});

test('CSV, JSON e histórico preservam taxa desconhecida como desconhecida, não zero', () => {
  const simulations = [savedWithFee('unknown', null), savedWithFee('zero', 0)];
  const rows = parseCsv(exportSimulationsToCsv(simulations)).rows;
  assert.equal(rows[0]![7], '', 'taxa desconhecida fica vazia no CSV');
  assert.equal(rows[0]![26], 'Não calculada');
  assert.equal(rows[1]![7], '0.00', 'zero explícito continua zero');
  assert.notEqual(rows[1]![26], 'Não calculada');
  assert.deepEqual(classifySimulations(simulations).map((sim) => sim.ratings.economic), ['Não calculada', 'Favorável']);

  const records = [historyWithFee('unknown-history', null), historyWithFee('zero-history', 0)];
  const historyRows = parseCsv(buildHistoryCsv(records)).rows;
  assert.equal(historyRows[0]![15], 'Não calculada');
  assert.notEqual(historyRows[1]![15], 'Não calculada');
  const exported = JSON.parse(buildHistoryJson(records, '2026-12-23T00:00:00.000Z')) as {
    records: Array<{ economic: string; entryCostPct: number | null; snapshot: { activationFeeUsd: number | null } }>;
  };
  assert.equal(exported.records[0]!.economic, 'Não calculada');
  assert.equal(exported.records[0]!.entryCostPct, null);
  assert.equal(exported.records[0]!.snapshot.activationFeeUsd, null);
  assert.notEqual(exported.records[1]!.economic, 'Não calculada');
});

test('migração preserva null estruturado e não transforma zero legado ambíguo em taxa conhecida', () => {
  const apex = catalog('apex-50k-eod-pa');
  const migratedApex = normalizePropFirmPreset({ ...apex, activationFeeUsd: 0 });
  assert.equal(migratedApex.pricing.activationFee.value, null);
  assert.equal(migratedApex.activationFeeUsd, null);

  const knownZero = catalog('lucid-50k-flex');
  assert.equal(knownZero.pricing.activationFee.value, 0);
  assert.equal(normalizePropFirmPreset(knownZero).activationFeeUsd, 0);

  const legacyZero = normalizePropFirmPreset({
    id: 'legacy-ambiguous-zero',
    name: 'Legacy',
    model: 'Sem evidência',
    activationFeeUsd: 0,
  });
  assert.equal(legacyZero.pricing.activationFee.value, null);
  assert.equal(legacyZero.pricing.activationFee.status, 'missing');
  assert.equal(legacyZero.activationFeeUsd, null);
});

test('daily, Monte Carlo e Method 101 bloqueiam null, mas aceitam zero explícito', () => {
  const firm = catalog('uprofit-day-eod-50k');
  const unknown = feeInputs(null);
  assert.throws(() => runDailySimulation([], firm, unknown, 1), /Taxa de Ativação Funded/);
  assert.throws(() => runMonteCarloSimulation(firm, unknown, 1, { numRuns: 100 }), /Taxa de Ativação Funded/);

  const methodInputs = {
    shortTargetUsd: 150,
    remainingDrawdownUsd: 2_000,
    stopLossPoints: 100,
    activeDaysTarget: 5,
    statisticalWinRatePct: 92,
  };
  const invalid = calculateFundedMethod101(methodInputs, 'US100', 1, unknown, 1);
  assert.equal(invalid.isValid, false);
  assert.match(invalid.validationError ?? '', /Taxa de Ativação Funded/);
  const zero = calculateFundedMethod101(methodInputs, 'US100', 1, feeInputs(0), 1);
  assert.equal(zero.isValid, true);
  assert.doesNotThrow(() => runDailySimulation([], firm, feeInputs(0), 1));
});
