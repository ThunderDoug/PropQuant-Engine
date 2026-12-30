import { INSTRUMENT_SPECS } from '../../data/propFirms2026.ts';
import type {
  ArbitrageInputs,
  FundedMethod101Inputs,
  FundedMethod101Outputs,
  InstrumentId,
} from '../../types/quant.ts';
import { roundCurrency, roundPoints, roundTo } from './format.ts';
import { QuantInputValidationError } from './errors.ts';
import {
  assertEnum,
  assertFiniteNumber,
  assertFiniteResult,
  validateArbitrageInputs,
  validateFundedMethod101Inputs,
} from './validation.ts';

function invalidResult(validationError: string): FundedMethod101Outputs {
  return {
    isValid: false,
    validationError,
    effectiveHedgeFactor: 0,
    propFirmLot: 0,
    brokerHedgeLot: 0,
    takeProfitPoints: 0,
    impliedNegativeRatio: 0,
    normalDay: {
      mesaGainUsd: 0,
      hedgeCostUsd: 0,
      netAfterSplitUsd: 0,
      calendarMesaTotalUsd: 0,
      calendarHedgeCostTotalUsd: 0,
      calendarNetAfterSplitUsd: 0,
    },
    failureDay: {
      mesaLossUsd: 0,
      brokerInsuranceGainUsd: 0,
      netBeforeFeeUsd: 0,
      netAfterFeeUsd: 0,
    },
  };
}

function currency(field: string, value: number): number {
  assertFiniteResult(field, value);
  return assertFiniteResult(field, roundCurrency(value));
}

function positiveRounded(field: string, value: number, decimals: number): number {
  assertFiniteResult(field, value);
  if (value <= 0) throw new QuantInputValidationError(field, 'must be greater than zero', value);
  const rounded = roundTo(value, decimals);
  assertFiniteResult(field, rounded);
  // Do not turn a legitimate small positive position into zero through a
  // display-precision rounding operation.
  return rounded > 0 ? rounded : value;
}

function nonNegativeRounded(field: string, value: number, decimals: number): number {
  assertFiniteResult(field, value);
  if (value < 0) throw new QuantInputValidationError(field, 'must be non-negative', value);
  const rounded = roundTo(value, decimals);
  assertFiniteResult(field, rounded);
  // Zero hedge is a valid no-hedge scenario. A small positive lot must not be
  // rounded into a fabricated zero lot either.
  return value === 0 || rounded > 0 ? rounded : value;
}

export function calculateFundedMethod101(
  inputs: FundedMethod101Inputs,
  instrumentId: InstrumentId,
  customPointValueUsd: number,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  protectDoubleLoss = true
): FundedMethod101Outputs {
  try {
    validateFundedMethod101Inputs(inputs);
    validateArbitrageInputs(arbitrageInputs, { allowNullActivationFee: true });
    assertEnum('instrumentId', instrumentId, ['US30', 'US100', 'US500', 'FX_MAJOR', 'XAUUSD', 'CUSTOM']);
    assertFiniteNumber('customPointValueUsd', customPointValueUsd, { min: 0 });
    if (instrumentId === 'CUSTOM') {
      assertFiniteNumber('customPointValueUsd', customPointValueUsd, { min: 0, exclusiveMin: true });
    }
    assertFiniteNumber('hedgeFactor', hedgeFactor, { min: 0 });
    if (typeof protectDoubleLoss !== 'boolean') {
      throw new QuantInputValidationError('protectDoubleLoss', 'must be a boolean', protectDoubleLoss);
    }
    if (arbitrageInputs.activationFeeUsd === null) {
      return invalidResult('Taxa de Ativação Funded não informada; confirme explicitamente zero ou informe o valor.');
    }

    const spec = INSTRUMENT_SPECS.find((item) => item.id === instrumentId);
    const pointValue = instrumentId === 'CUSTOM'
      ? customPointValueUsd
      : (spec?.pointValuePerStandardLot ?? 1);
    assertFiniteNumber('pointValue', pointValue, { min: 0, exclusiveMin: true });

    const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
    const totalFees = arbitrageInputs.evaluationFeeUsd + arbitrageInputs.activationFeeUsd;
    assertFiniteResult('method101.totalFees', totalFees);
    const effectiveHedgeFactor = protectDoubleLoss
      ? (() => {
          const raw = ((isFeeOnly ? 0 : inputs.remainingDrawdownUsd) + totalFees + arbitrageInputs.additionalProfitUsd) /
            inputs.remainingDrawdownUsd;
          assertFiniteResult('method101.effectiveHedgeFactor', raw);
          return assertFiniteResult('method101.effectiveHedgeFactor', roundTo(raw, 8));
        })()
      : hedgeFactor;

    const denominator = inputs.stopLossPoints * pointValue;
    assertFiniteResult('method101.stopLossDenominator', denominator);
    const rawPropFirmLot = inputs.remainingDrawdownUsd / denominator;
    const propFirmLot = positiveRounded('method101.propFirmLot', rawPropFirmLot, 4);
    const rawBrokerHedgeLot = propFirmLot * effectiveHedgeFactor;
    const brokerHedgeLot = nonNegativeRounded('method101.brokerHedgeLot', rawBrokerHedgeLot, 4);
    const takeProfitDenominator = propFirmLot * pointValue;
    assertFiniteResult('method101.takeProfitDenominator', takeProfitDenominator);
    const rawTakeProfitPoints = inputs.shortTargetUsd / takeProfitDenominator;
    assertFiniteResult('method101.takeProfitPoints', rawTakeProfitPoints);
    const roundedTakeProfitPoints = roundPoints(rawTakeProfitPoints, spec?.tickPrecision ?? 1);
    const takeProfitPoints = assertFiniteResult(
      'method101.takeProfitPoints',
      roundedTakeProfitPoints > 0 ? roundedTakeProfitPoints : rawTakeProfitPoints,
    );
    const impliedNegativeRatio = currency(
      'method101.impliedNegativeRatio',
      inputs.remainingDrawdownUsd / inputs.shortTargetUsd,
    );

    const splitRatio = assertFiniteResult('method101.splitRatio', arbitrageInputs.profitSplitPct / 100);
    const days = inputs.activeDaysTarget;
    const mesaGainUsd = currency('method101.normalDay.mesaGainUsd', inputs.shortTargetUsd);
    const hedgeCostUsd = currency('method101.normalDay.hedgeCostUsd', -(inputs.shortTargetUsd * effectiveHedgeFactor));
    const netAfterSplitUsd = currency(
      'method101.normalDay.netAfterSplitUsd',
      mesaGainUsd * splitRatio + hedgeCostUsd,
    );
    const calendarMesaTotalUsd = currency('method101.calendarMesaTotalUsd', mesaGainUsd * days);
    const calendarHedgeCostTotalUsd = currency('method101.calendarHedgeCostTotalUsd', hedgeCostUsd * days);
    const calendarNetAfterSplitUsd = currency(
      'method101.calendarNetAfterSplitUsd',
      calendarMesaTotalUsd * splitRatio + calendarHedgeCostTotalUsd,
    );

    const mesaLossUsd = isFeeOnly ? 0 : currency('method101.failureDay.mesaLossUsd', -inputs.remainingDrawdownUsd);
    const brokerInsuranceGainUsd = currency(
      'method101.failureDay.brokerInsuranceGainUsd',
      inputs.remainingDrawdownUsd * effectiveHedgeFactor,
    );
    const netBeforeFeeUsd = currency(
      'method101.failureDay.netBeforeFeeUsd',
      mesaLossUsd + brokerInsuranceGainUsd,
    );
    const netAfterFeeUsd = currency('method101.failureDay.netAfterFeeUsd', netBeforeFeeUsd - totalFees);

    return {
      isValid: true,
      effectiveHedgeFactor,
      propFirmLot,
      brokerHedgeLot,
      takeProfitPoints,
      impliedNegativeRatio,
      normalDay: {
        mesaGainUsd,
        hedgeCostUsd,
        netAfterSplitUsd,
        calendarMesaTotalUsd,
        calendarHedgeCostTotalUsd,
        calendarNetAfterSplitUsd,
      },
      failureDay: {
        mesaLossUsd,
        brokerInsuranceGainUsd,
        netBeforeFeeUsd,
        netAfterFeeUsd,
      },
    };
  } catch (error) {
    if (!(error instanceof QuantInputValidationError)) throw error;
    return invalidResult(`Alvo curto, drawdown remanescente, stop loss em pontos e valor do ponto devem ser maiores que zero. ${error.message}`);
  }
}
