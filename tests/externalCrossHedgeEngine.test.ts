import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateExternalCrossHedgePath } from '../src/utils/externalCrossHedgeEngine.ts';

const base = {
  position: {
    side: 'short' as const,
    quantity: 1,
    contractMultiplier: 1,
    entryPrice: 100,
    quoteToUsd: 1,
    leverage: 10,
    maintenanceMarginPct: 0.5,
    brokerStartingCapitalUsd: 1000,
  },
  propMaxLossUsd: 500,
  propFeesUsd: 100,
};

test('external short offsets a prop long economically without repairing prop drawdown', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    periods: [
      { period: 1, propNetPnlUsd: 300, brokerMarkPrice: 110 },
      { period: 2, propNetPnlUsd: -600, brokerMarkPrice: 90 },
    ],
  });
  assert.equal(result.propDrawdownBreached, false);
  assert.equal(result.propFinalPnlUsd, -300);
  assert.equal(result.brokerGrossPnlUsd, 10);
  assert.equal(result.combinedNetPnlUsd, -390);
});

test('a profitable external broker leg does not prevent a contractual prop breach', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    periods: [{ period: 1, propNetPnlUsd: -600, brokerMarkPrice: 80 }],
  });
  assert.equal(result.propDrawdownBreached, true);
  assert.equal(result.brokerNetPnlUsd, 20);
  assert.equal(result.combinedNetPnlUsd, -680);
});

test('execution and financing costs reduce broker P&L and combined cash economics', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    periods: [
      { period: 1, propNetPnlUsd: 100, brokerMarkPrice: 90, brokerExecutionCostsUsd: 3, brokerFinancingCostsUsd: 2 },
    ],
  });
  assert.equal(result.brokerGrossPnlUsd, 10);
  assert.equal(result.brokerCostsUsd, 5);
  assert.equal(result.brokerNetPnlUsd, 5);
  assert.equal(result.combinedNetPnlUsd, 0);
});

test('maintenance-margin liquidation freezes the external leg while prop trading continues', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    position: { ...base.position, side: 'long', quantity: 20, leverage: 2, maintenanceMarginPct: 0.5 },
    periods: [
      { period: 1, propNetPnlUsd: 50, brokerMarkPrice: 50, liquidationCostUsd: 7 },
      { period: 2, propNetPnlUsd: 50, brokerMarkPrice: 150 },
    ],
  });
  assert.equal(result.brokerLiquidated, true);
  assert.equal(result.periods[0]!.brokerLiquidated, true);
  assert.equal(result.periods[1]!.brokerGrossPnlUsd, -1000);
  assert.equal(result.periods[1]!.brokerCumulativeCostsUsd, 7);
  assert.equal(result.brokerPeakMarginRequiredUsd, 500);
  assert.equal(result.propFinalPnlUsd, 100);
});

test('prop drawdown breach is absorbing even if later prop P&L would recover', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    periods: [
      { period: 1, propNetPnlUsd: -600, brokerMarkPrice: 100 },
      { period: 2, propNetPnlUsd: 900, brokerMarkPrice: 100 },
    ],
  });
  assert.equal(result.propDrawdownBreached, true);
  assert.equal(result.propFinalPnlUsd, -600);
  assert.equal(result.periods[1]!.propPeriodPnlUsd, 0);
});

test('combined peak-to-trough drawdown respects chronological order', () => {
  const result = simulateExternalCrossHedgePath({
    ...base,
    propFeesUsd: 0,
    periods: [
      { period: 1, propNetPnlUsd: -100, brokerMarkPrice: 100 },
      { period: 2, propNetPnlUsd: 300, brokerMarkPrice: 100 },
      { period: 3, propNetPnlUsd: -50, brokerMarkPrice: 100 },
    ],
  });
  assert.equal(result.combinedPeakToTroughDrawdownUsd, 50);
});

test('rejects insufficient initial margin', () => {
  assert.throws(() => simulateExternalCrossHedgePath({
    ...base,
    position: { ...base.position, brokerStartingCapitalUsd: 1 },
    periods: [{ period: 1, propNetPnlUsd: 0, brokerMarkPrice: 100 }],
  }), /below the initial margin/);
});

test('validates non-monotonic periods and negative execution costs', () => {
  assert.throws(() => simulateExternalCrossHedgePath({
    ...base,
    periods: [
      { period: 2, propNetPnlUsd: 0, brokerMarkPrice: 100 },
      { period: 1, propNetPnlUsd: 0, brokerMarkPrice: 100 },
    ],
  }), /strictly increasing/);
  assert.throws(() => simulateExternalCrossHedgePath({
    ...base,
    periods: [{ period: 1, propNetPnlUsd: 0, brokerMarkPrice: 100, brokerExecutionCostsUsd: -1 }],
  }), /non-negative/);
});
