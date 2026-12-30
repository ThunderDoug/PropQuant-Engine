import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, FundedMethod101Inputs } from '../src/types/quant.ts';
import { ArbitrageModule } from '../src/components/ArbitrageModule.tsx';
import { DailySimulationModule } from '../src/components/DailySimulationModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import {
  getCurrentMonteCarloEvidence,
  getMonteCarloFailureSnapshot,
} from '../src/components/monteCarloHistory.ts';
import { numericInputValue, parseNumericInput } from '../src/components/input.ts';
import { createJointScenarioPrng } from '../src/utils/jointScenarioEngine.ts';
import {
  calculateArbitrage,
  calculateFundedMethod101,
  runDailySimulation,
} from '../src/utils/quantEngine.ts';
import { evaluatePayoutEligibility } from '../src/utils/quant/eligibility.ts';
import { isClosedByPayout, peakAfterPayout } from '../src/utils/quant/drawdown.ts';
import { validateFirmNumericInputs } from '../src/utils/quant/validation.ts';

const firm = BASE_CATALOG.find((item) => item.id === 'apex-50k')!;
const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 100,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 4000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};
const funded: FundedMethod101Inputs = {
  shortTargetUsd: 150,
  remainingDrawdownUsd: 1500,
  stopLossPoints: 100,
  activeDaysTarget: 5,
  statisticalWinRatePct: 92,
};
const stub = () => {};
const steps = Array.from({ length: 8 }, () => ({ netMesaPnlUsd: 450 }));

function fieldError(fn: () => unknown, field: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal((error as Error & { field?: string }).field, field);
    return true;
  });
}

test('R3.7 numeric controls preserve zero and keep invalid controlled values blank', () => {
  assert.equal(parseNumericInput(''), Number.NaN);
  assert.equal(parseNumericInput('0'), 0);
  assert.equal(numericInputValue(0), '0');
  assert.equal(numericInputValue(Number.NaN), '');
  assert.equal(numericInputValue(null), '');
});

test('R3.7 firm validation rejects malformed account and nested contractual numbers', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, '50000', 0, -1]) {
    const malformed = structuredClone(firm);
    (malformed as unknown as { accountSize: unknown }).accountSize = value;
    fieldError(() => validateFirmNumericInputs(malformed), 'firm.accountSize');
  }
  const malformedBuffer = structuredClone(firm);
  (malformedBuffer.fundedRules.profitBufferUsd as unknown as { value: unknown }).value = 'bad';
  fieldError(
    () => validateFirmNumericInputs(malformedBuffer),
    'firm.fundedRules.profitBufferUsd.value',
  );
  for (const preset of BASE_CATALOG) validateFirmNumericInputs(preset);
});

test('R3.7 eligibility guards fail closed and preserve the NaN override sentinel', () => {
  const context = {
    brokerCumulativePnlUsd: 0,
    feesPaidCumulativeUsd: 0,
    feeRefundUsd: 0,
    payoutsReceivedCumulativeUsd: 0,
    payoutsCompletedCount: 0,
    payoutsGrossDebitedCumulativeUsd: 0,
    effectiveFundedHedgeFactor: 1,
    highWaterMarkUsd: 54000,
    highestCloseUsd: 53600,
    payoutCycleStrikeWarnings: 0,
    payoutCycleBestDayBeforeCycleUsd: 0,
  };
  for (const key of Object.keys(context)) {
    const result = evaluatePayoutEligibility(53600, steps, firm, undefined, undefined, {
      ...context,
      [key]: Number.NaN,
    });
    assert.equal(result.isEligible, false, key);
    assert.ok(result.blockedReasons.some((reason) => reason.includes(key)), key);
  }
  const badEquity = evaluatePayoutEligibility(Number.NaN, steps, firm);
  assert.equal(badEquity.isEligible, false);
  assert.ok(Number.isFinite(badEquity.retainedBalanceUsd));
  assert.equal(
    evaluatePayoutEligibility(53600, steps, firm, undefined, undefined, {
      ...context,
      minActiveDaysOverride: Number.NaN,
    }).isEligible,
    true,
  );
  for (const malformedContext of [null, [], 'bad', 0]) {
    const result = evaluatePayoutEligibility(
      53600,
      steps,
      firm,
      undefined,
      undefined,
      malformedContext as unknown as typeof context,
    );
    assert.equal(result.isEligible, false);
    assert.ok(result.blockedReasons[0].includes('hedgeContext'));
  }
  fieldError(
    () => evaluatePayoutEligibility(53600, steps, firm, undefined, undefined, {
      ...context,
      minActiveDaysOverride: 1.5,
    }),
    'hedgeContext.minActiveDaysOverride',
  );
  const malformedFirm = structuredClone(firm);
  (malformedFirm as unknown as { accountSize: unknown }).accountSize = Number.NaN;
  fieldError(
    () => evaluatePayoutEligibility(53600, steps, malformedFirm),
    'firm.accountSize',
  );
});

test('R3.7 eligibility rejects malformed overrides and preserves an explicit zero percent cap', () => {
  fieldError(
    () => evaluatePayoutEligibility(53600, steps, firm, Number.NaN),
    'overrideProfitSplitPct',
  );
  fieldError(
    () => evaluatePayoutEligibility(53600, steps, firm, undefined, -1),
    'overrideFundedTargetUsd',
  );
  const zeroCap = structuredClone(firm);
  zeroCap.fundedRules.maxWithdrawalPct = {
    ...zeroCap.fundedRules.maxWithdrawalPct,
    value: 0,
    status: 'verified',
  };
  const result = evaluatePayoutEligibility(53600, steps, zeroCap);
  assert.equal(result.grossEligibleWithdrawalUsd, 0);
  assert.equal(result.isEligible, false);
  assert.ok(result.blockedReasons.some((reason) => reason.includes('zero')));
});

test('R3.7 drawdown and joint-seed helpers reject non-finite state without changing zero seed', () => {
  assert.equal(peakAfterPayout(50000, firm.fundedRules.maxDrawdown, 55000), 55000);
  fieldError(
    () => peakAfterPayout(50000, firm.fundedRules.maxDrawdown, Number.NaN),
    'hwm',
  );
  assert.equal(isClosedByPayout(49000, 49000, true), false);
  fieldError(() => isClosedByPayout(Number.NaN, 49000), 'equityAfterPayoutUsd');
  assert.equal(createJointScenarioPrng(0).seed, 0);
  fieldError(() => createJointScenarioPrng(1.5), 'seed');
});

test('R3.7 MC evidence is saved only as a matching complete pair', () => {
  const context = { seedUsed: 123, numRuns: 500, winRatePct: 58 };
  const summary = { seedUsed: 123, numRuns: 500, expectedNetUsd: 10 };
  assert.deepEqual(getCurrentMonteCarloEvidence(context, summary), {
    mcContext: context,
    summary,
  });
  for (const [badContext, badSummary] of [
    [null, summary],
    [context, null],
    [{ ...context, seedUsed: null }, summary],
    [{ ...context, seedUsed: 124 }, summary],
    [{ ...context, numRuns: 501 }, summary],
    [context, { ...summary, seedUsed: Number.NaN }],
  ] as const) {
    assert.deepEqual(getCurrentMonteCarloEvidence(badContext, badSummary), {
      mcContext: null,
      summary: null,
    });
  }
});

test('R3.7 Monte Carlo failure snapshots distinguish validation from incomplete contracts', () => {
  const validation = getMonteCarloFailureSnapshot('Invalid input "options.seed"', ['contract field']);
  assert.equal(validation.failureReason, 'Invalid input "options.seed"');
  assert.deepEqual(validation.missingCriticalFields, []);
  const incomplete = getMonteCarloFailureSnapshot(null, ['contract field']);
  assert.equal(incomplete.failureReason, 'contract_incomplete');
  assert.deepEqual(incomplete.missingCriticalFields, ['contract field']);
});

test('R3.7 arbitrage UI suppresses invalid curves and keeps the field error visible', () => {
  const invalid = { ...arb, drawdownUsd: Number.NaN };
  const html = renderToStaticMarkup(
    <ArbitrageModule
      inputs={invalid}
      outputs={calculateArbitrage(invalid)}
      onChange={stub}
      onConsultIntent={stub}
    />,
  );
  assert.ok(html.includes('arbitrageInputs.drawdownUsd'));
  assert.ok(html.includes('Gráfico indisponível'));
  assert.ok(!html.includes('<polyline'));
  assert.ok(!html.includes('value="NaN"'));
  const validHtml = renderToStaticMarkup(
    <ArbitrageModule
      inputs={arb}
      outputs={calculateArbitrage(arb)}
      onChange={stub}
      onConsultIntent={stub}
    />,
  );
  assert.ok(validHtml.includes('<polyline'));
});

test('R3.7 daily and Monte Carlo UIs expose validation failures without rendering stale results', () => {
  const hedge = calculateArbitrage(arb).hedgeFactor;
  const summary = runDailySimulation(
    [{ id: 'd1', mesaPnlUsd: 500, intradayPeakOffsetUsd: 0 }],
    firm,
    arb,
    hedge,
    true,
  );
  const fundedOutputs = calculateFundedMethod101(funded, 'US100', 1, arb, hedge, true);
  const dailyHtml = renderToStaticMarkup(
    <DailySimulationModule
      firm={firm}
      entries={[]}
      summary={summary}
      arbitrageInputs={arb}
      hedgeFactor={hedge}
      drawdownUsd={arb.drawdownUsd}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={{ ...funded, shortTargetUsd: Number.NaN }}
      funded101Outputs={fundedOutputs}
      onChangeFunded101={stub}
      instrumentId="US100"
      customPointValueUsd={1}
      onChangeInstrument={stub}
      onAddEntry={stub}
      onUpdateEntry={stub}
      onRemoveEntry={stub}
      onRunRandomSimulation={stub}
      onLoadApprovalPreset={stub}
      onLoadStopOutPreset={stub}
      onClearEntries={stub}
      onConsultIntent={stub}
    />,
  );
  assert.ok(dailyHtml.includes('Prévia de dimensionamento bloqueada'));
  assert.ok(dailyHtml.includes('shortTargetUsd'));

  const invalidArb = { ...arb, drawdownUsd: Number.NaN };
  const mcHtml = renderToStaticMarkup(
    <MonteCarloModule
      firm={firm}
      arbitrageInputs={invalidArb}
      hedgeFactor={hedge}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={funded}
      onChangeFunded101={stub}
      onConsultIntent={stub}
    />,
  );
  assert.ok(mcHtml.includes('entrada inválida'));
  assert.ok(mcHtml.includes('arbitrageInputs.drawdownUsd'));
});
