// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { INSTRUMENT_SPECS } from '../../data/propFirms2026.ts';
import type {
  CapitalBonusInputs,
  CapitalBonusOutputs,
  InstrumentId,
  TradeSizingInputs,
  TradeSizingOutputs,
  TradeSizingSensitivityRow,
} from '../../types/quant.ts';
import { roundCurrency, roundPoints, roundTo } from './format';
import { QuantInputValidationError } from './errors.ts';
import {
  assertFiniteNumber,
  assertFiniteResult,
  validateCapitalBonusInputs,
  validateTradeSizingInputs,
} from './validation.ts';

export function calculateTradeSizing(
  inputs: TradeSizingInputs,
  hedgeFactor: number
): TradeSizingOutputs {
  let effectivePointValueUsd = 0;
  try {
    validateTradeSizingInputs(inputs);
    const spec = INSTRUMENT_SPECS.find((item) => item.id === inputs.instrumentId);
    effectivePointValueUsd = inputs.instrumentId === 'CUSTOM'
      ? inputs.customPointValueUsd
      : (spec?.pointValuePerStandardLot ?? 1);
    assertFiniteNumber('effectivePointValueUsd', effectivePointValueUsd, { min: 0, exclusiveMin: true });
    assertFiniteNumber('hedgeFactor', hedgeFactor, { min: 0 });
    const denominator = inputs.stopLossPoints * effectivePointValueUsd;
    assertFiniteResult('tradeSizing.denominator', denominator);
    const rawPropFirmLot = inputs.desiredRiskUsd / denominator;
    assertFiniteResult('tradeSizing.propFirmLot', rawPropFirmLot);
    const propFirmLot = assertFiniteResult('tradeSizing.propFirmLot', roundTo(rawPropFirmLot, 4));
    const rawBrokerHedgeLot = propFirmLot * hedgeFactor;
    assertFiniteResult('tradeSizing.brokerHedgeLot', rawBrokerHedgeLot);
    const brokerHedgeLot = assertFiniteResult('tradeSizing.brokerHedgeLot', roundTo(rawBrokerHedgeLot, 4));
    const riskPerPointUsd = assertFiniteResult(
      'tradeSizing.riskPerPointUsd',
      roundCurrency(propFirmLot * effectivePointValueUsd),
    );
    return {
      isValid: true,
      effectivePointValueUsd,
      propFirmLot,
      brokerHedgeLot,
      riskPerPointUsd,
    };
  } catch (error) {
    if (!(error instanceof QuantInputValidationError)) throw error;
    return {
      isValid: false,
      validationError: `Risco ($), Stop Loss, Valor do Ponto e Fator de Hedge precisam ser válidos e positivos. ${error.message}`,
      effectivePointValueUsd: Number.isFinite(effectivePointValueUsd) ? Math.max(0, effectivePointValueUsd) : 0,
      propFirmLot: 0,
      brokerHedgeLot: 0,
      riskPerPointUsd: 0,
    };
  }
}


export function calculateTradeSizingSensitivityMatrix(
  inputs: TradeSizingInputs,
  outputs: TradeSizingOutputs,
  hedgeFactor: number
): TradeSizingSensitivityRow[] {
  // The sizing module already exposes its field-level validation error. Do
  // not turn an invalid output into a table of plausible zero lots or throw
  // before that message can render.
  if (!outputs || !outputs.isValid) return [];
  validateTradeSizingInputs(inputs);
  assertFiniteNumber('hedgeFactor', hedgeFactor, { min: 0 });
  const spec = INSTRUMENT_SPECS.find((item) => item.id === inputs.instrumentId);
  const tickPrecision = spec?.tickPrecision ?? 1;
  const multipliers = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const pointValue = assertFiniteNumber('outputs.effectivePointValueUsd', outputs.effectivePointValueUsd, {
    min: 0,
    exclusiveMin: true,
  });

  return multipliers.map((mult) => {
    const rawSl = inputs.stopLossPoints * mult;
    assertFiniteResult('sensitivity.stopLossPoints', rawSl);
    const roundedSl = roundPoints(rawSl, Math.min(2, tickPrecision));
    const sl = roundedSl > 0 ? roundedSl : rawSl;
    const rawLm = inputs.desiredRiskUsd / (sl * pointValue);
    assertFiniteResult('sensitivity.propFirmLot', rawLm);
    const lm = assertFiniteResult('sensitivity.propFirmLot', roundTo(rawLm, 4));
    const rawLc = lm * hedgeFactor;
    assertFiniteResult('sensitivity.brokerHedgeLot', rawLc);
    const lc = assertFiniteResult('sensitivity.brokerHedgeLot', roundTo(rawLc, 4));
    const hedgeReturnOnStopUsd = assertFiniteResult(
      'sensitivity.hedgeReturnOnStopUsd',
      roundCurrency(inputs.desiredRiskUsd * hedgeFactor),
    );

    return {
      stopLossPoints: sl,
      isCurrent: mult === 1,
      propFirmLot: lm,
      brokerHedgeLot: lc,
      mesaRiskUsd: assertFiniteResult('sensitivity.mesaRiskUsd', roundCurrency(inputs.desiredRiskUsd)),
      hedgeReturnOnStopUsd,
    };
  });
}


function checkedCurrency(field: string, value: number): number {
  assertFiniteResult(field, value);
  return assertFiniteResult(field, roundCurrency(value));
}

function invalidCapitalBonusResult(validationError: string): CapitalBonusOutputs {
  return {
    isValid: false,
    validationError,
    requiredEquityUsd: 0,
    bonusCreditPct: 0,
    realDepositUsd: 0,
    bonusCreditUsd: 0,
    maxSafeFloatingLossUsd: 0,
    realCoverageInsufficient: false,
    comparison: {
      noBonusDeposit: 0,
      noBonusCredit: 0,
      noBonusSavings: 0,
      bonus50Deposit: 0,
      bonus50Credit: 0,
      bonus50Savings: 0,
      bonus100Deposit: 0,
      bonus100Credit: 0,
      bonus100Savings: 0,
    },
  };
}

export function calculateCapitalBonus(
  inputs: CapitalBonusInputs,
  drawdownUsd: number,
  hedgeFactor: number
): CapitalBonusOutputs {
  try {
    validateCapitalBonusInputs(inputs);
    assertFiniteNumber('drawdownUsd', drawdownUsd, { min: 0 });
    assertFiniteNumber('hedgeFactor', hedgeFactor, { min: 0 });

    const requiredEquityUsd = checkedCurrency(
      'capitalBonus.requiredEquityUsd',
      inputs.basis === 'dd_buffer_15'
        ? drawdownUsd * hedgeFactor * 1.15
        : inputs.phase1TargetUsd * hedgeFactor * 1.10,
    );

    let bonusCreditPct = 0;
    if (inputs.bonusType === 'bonus_50') bonusCreditPct = 50;
    else if (inputs.bonusType === 'bonus_100') bonusCreditPct = 100;
    else if (inputs.bonusType === 'custom') bonusCreditPct = inputs.customBonusPct;

    const divisor = assertFiniteResult('capitalBonus.divisor', 1 + bonusCreditPct / 100);
    const realDepositUsd = checkedCurrency(
      'capitalBonus.realDepositUsd',
      requiredEquityUsd / divisor,
    );
    const bonusCreditUsd = checkedCurrency(
      'capitalBonus.bonusCreditUsd',
      requiredEquityUsd - realDepositUsd,
    );
    const bonus50Deposit = checkedCurrency(
      'capitalBonus.bonus50Deposit',
      requiredEquityUsd / 1.5,
    );
    const bonus100Deposit = checkedCurrency(
      'capitalBonus.bonus100Deposit',
      requiredEquityUsd / 2,
    );
    const fullCoverage = checkedCurrency('capitalBonus.fullCoverage', drawdownUsd * hedgeFactor);

    return {
      isValid: true,
      requiredEquityUsd,
      bonusCreditPct,
      realDepositUsd,
      bonusCreditUsd,
      maxSafeFloatingLossUsd: realDepositUsd,
      realCoverageInsufficient: realDepositUsd < fullCoverage,
      comparison: {
        noBonusDeposit: requiredEquityUsd,
        noBonusCredit: 0,
        noBonusSavings: 0,
        bonus50Deposit,
        bonus50Credit: checkedCurrency(
          'capitalBonus.bonus50Credit',
          requiredEquityUsd - bonus50Deposit,
        ),
        bonus50Savings: checkedCurrency(
          'capitalBonus.bonus50Savings',
          requiredEquityUsd - bonus50Deposit,
        ),
        bonus100Deposit,
        bonus100Credit: checkedCurrency(
          'capitalBonus.bonus100Credit',
          requiredEquityUsd - bonus100Deposit,
        ),
        bonus100Savings: checkedCurrency(
          'capitalBonus.bonus100Savings',
          requiredEquityUsd - bonus100Deposit,
        ),
      },
    };
  } catch (error) {
    if (!(error instanceof QuantInputValidationError)) throw error;
    return invalidCapitalBonusResult(error.message);
  }
}

/** Valor, na unidade de preço do ativo, de 1 contrato mini (NQ, YM, ES, GC). */
const MINI_POINT_VALUE_USD: Partial<Record<InstrumentId, number>> = {
  US100: 20,
  US30: 5,
  US500: 50,
  XAUUSD: 10,
};

/** Lote do app em minis de futuros; `null` quando o ativo não tem equivalente. */
export function toFuturesMinis(instrumentId: InstrumentId, lot: number): number | null {
  const mini = MINI_POINT_VALUE_USD[instrumentId];
  const spec = INSTRUMENT_SPECS.find((s) => s.id === instrumentId);
  return mini && spec ? (lot * spec.pointValuePerStandardLot) / mini : null;
}
