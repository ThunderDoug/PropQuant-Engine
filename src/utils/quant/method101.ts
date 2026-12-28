// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { INSTRUMENT_SPECS } from '../../data/propFirms2026.ts';
import type {
  ArbitrageInputs,
  FundedMethod101Inputs,
  FundedMethod101Outputs,
  InstrumentId,
} from '../../types/quant.ts';
import { isFiniteNonNegative, roundCurrency, roundPoints, roundTo } from './format';

export function calculateFundedMethod101(
  inputs: FundedMethod101Inputs,
  instrumentId: InstrumentId,
  customPointValueUsd: number,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  protectDoubleLoss = true
): FundedMethod101Outputs {
  const spec = INSTRUMENT_SPECS.find((item) => item.id === instrumentId);
  const pointValue =
    instrumentId === 'CUSTOM'
      ? customPointValueUsd
      : (spec?.pointValuePerStandardLot ?? 1);

  const missingActivationFee = arbitrageInputs.activationFeeUsd === null;
  if (
    missingActivationFee ||
    !Number.isFinite(inputs.shortTargetUsd) ||
    inputs.shortTargetUsd <= 0 ||
    !Number.isFinite(inputs.remainingDrawdownUsd) ||
    inputs.remainingDrawdownUsd <= 0 ||
    !Number.isFinite(inputs.stopLossPoints) ||
    inputs.stopLossPoints <= 0 ||
    !Number.isFinite(pointValue) ||
    pointValue <= 0
  ) {
    return {
      isValid: false,
      validationError: missingActivationFee
        ? 'Taxa de Ativação Funded não informada; confirme explicitamente zero ou informe o valor.'
        : 'Alvo curto, drawdown remanescente, stop loss em pontos e valor do ponto devem ser maiores que zero.',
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

  const isFeeOnly = (arbitrageInputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const totalFees =
    (isFiniteNonNegative(arbitrageInputs.evaluationFeeUsd) ? arbitrageInputs.evaluationFeeUsd : 0) +
    (arbitrageInputs.activationFeeUsd !== null &&
    isFiniteNonNegative(arbitrageInputs.activationFeeUsd)
      ? arbitrageInputs.activationFeeUsd
      : 0);

  const effectiveHedgeFactor = protectDoubleLoss
    ? roundTo(
        Math.max(
          0,
          ((isFeeOnly ? 0 : inputs.remainingDrawdownUsd) +
            totalFees +
            arbitrageInputs.additionalProfitUsd) /
            inputs.remainingDrawdownUsd
        ),
        8
      )
    : Math.max(0, hedgeFactor);

  const propFirmLot = roundTo(inputs.remainingDrawdownUsd / (inputs.stopLossPoints * pointValue), 4);
  const brokerHedgeLot = roundTo(propFirmLot * effectiveHedgeFactor, 4);
  const takeProfitPoints = roundPoints(
    inputs.shortTargetUsd / (propFirmLot * pointValue),
    spec?.tickPrecision ?? 1
  );
  const impliedNegativeRatio = roundTo(inputs.remainingDrawdownUsd / inputs.shortTargetUsd, 2);

  const splitRatio = arbitrageInputs.profitSplitPct / 100;
  const days = Math.max(1, Math.round(inputs.activeDaysTarget));

  const mesaGainUsd = roundCurrency(inputs.shortTargetUsd);
  const hedgeCostUsd = roundCurrency(-(inputs.shortTargetUsd * effectiveHedgeFactor));
  const netAfterSplitUsd = roundCurrency(mesaGainUsd * splitRatio + hedgeCostUsd);

  const calendarMesaTotalUsd = roundCurrency(mesaGainUsd * days);
  const calendarHedgeCostTotalUsd = roundCurrency(hedgeCostUsd * days);
  const calendarNetAfterSplitUsd = roundCurrency(calendarMesaTotalUsd * splitRatio + calendarHedgeCostTotalUsd);

  const mesaLossUsd = isFeeOnly ? 0 : roundCurrency(-inputs.remainingDrawdownUsd);
  const brokerInsuranceGainUsd = roundCurrency(inputs.remainingDrawdownUsd * effectiveHedgeFactor);
  const netBeforeFeeUsd = roundCurrency(mesaLossUsd + brokerInsuranceGainUsd);
  const netAfterFeeUsd = roundCurrency(netBeforeFeeUsd - totalFees);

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
}
