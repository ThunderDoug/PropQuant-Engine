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
import { isFiniteNonNegative, roundCurrency, roundPoints, roundTo } from './format';

export function calculateTradeSizing(
  inputs: TradeSizingInputs,
  hedgeFactor: number
): TradeSizingOutputs {
  const spec = INSTRUMENT_SPECS.find((item) => item.id === inputs.instrumentId);
  const effectivePointValueUsd =
    inputs.instrumentId === 'CUSTOM'
      ? inputs.customPointValueUsd
      : (spec?.pointValuePerStandardLot ?? 1);

  if (
    !Number.isFinite(inputs.stopLossPoints) ||
    inputs.stopLossPoints <= 0 ||
    !Number.isFinite(effectivePointValueUsd) ||
    effectivePointValueUsd <= 0 ||
    !Number.isFinite(inputs.desiredRiskUsd) ||
    inputs.desiredRiskUsd <= 0 ||
    !Number.isFinite(hedgeFactor) ||
    hedgeFactor < 0
  ) {
    return {
      isValid: false,
      validationError: 'Risco ($), Stop Loss, Valor do Ponto e Fator de Hedge precisam ser válidos e positivos.',
      effectivePointValueUsd: Math.max(0, Number.isFinite(effectivePointValueUsd) ? effectivePointValueUsd : 0),
      propFirmLot: 0,
      brokerHedgeLot: 0,
      riskPerPointUsd: 0,
    };
  }

  const propFirmLot = roundTo(inputs.desiredRiskUsd / (inputs.stopLossPoints * effectivePointValueUsd), 4);
  const brokerHedgeLot = roundTo(propFirmLot * hedgeFactor, 4);
  const riskPerPointUsd = roundCurrency(propFirmLot * effectivePointValueUsd);

  return {
    isValid: true,
    effectivePointValueUsd,
    propFirmLot,
    brokerHedgeLot,
    riskPerPointUsd,
  };
}


export function calculateTradeSizingSensitivityMatrix(
  inputs: TradeSizingInputs,
  outputs: TradeSizingOutputs,
  hedgeFactor: number
): TradeSizingSensitivityRow[] {
  const spec = INSTRUMENT_SPECS.find((item) => item.id === inputs.instrumentId);
  const tickPrecision = spec?.tickPrecision ?? 1;
  const multipliers = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const safeRisk = isFiniteNonNegative(inputs.desiredRiskUsd) ? inputs.desiredRiskUsd : 0;
  const safeFactor = isFiniteNonNegative(hedgeFactor) ? hedgeFactor : 0;
  const safeSl = Number.isFinite(inputs.stopLossPoints) && inputs.stopLossPoints > 0 ? inputs.stopLossPoints : 1;

  return multipliers.map((mult) => {
    const sl = Math.max(0.5, roundPoints(safeSl * mult, Math.min(2, tickPrecision)));
    const lm =
      outputs.effectivePointValueUsd > 0
        ? roundTo(safeRisk / (sl * outputs.effectivePointValueUsd), 4)
        : 0;
    const lc = roundTo(lm * safeFactor, 4);
    const hedgeReturnOnStopUsd = roundCurrency(safeRisk * safeFactor);

    return {
      stopLossPoints: sl,
      isCurrent: mult === 1,
      propFirmLot: lm,
      brokerHedgeLot: lc,
      mesaRiskUsd: roundCurrency(safeRisk),
      hedgeReturnOnStopUsd,
    };
  });
}


export function calculateCapitalBonus(
  inputs: CapitalBonusInputs,
  drawdownUsd: number,
  hedgeFactor: number
): CapitalBonusOutputs {
  if (
    !isFiniteNonNegative(drawdownUsd) ||
    !isFiniteNonNegative(inputs.phase1TargetUsd) ||
    !isFiniteNonNegative(hedgeFactor) ||
    !Number.isFinite(inputs.customBonusPct)
  ) {
    return {
      isValid: false,
      validationError: 'Drawdown, Meta Fase 1, Fator de Hedge e Bônus devem ser números válidos e não negativos.',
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

  const requiredEquityUsd = roundCurrency(
    inputs.basis === 'dd_buffer_15'
      ? drawdownUsd * hedgeFactor * 1.15
      : inputs.phase1TargetUsd * hedgeFactor * 1.10
  );

  let bonusCreditPct = 0;
  if (inputs.bonusType === 'bonus_50') bonusCreditPct = 50;
  else if (inputs.bonusType === 'bonus_100') bonusCreditPct = 100;
  else if (inputs.bonusType === 'custom') {
    bonusCreditPct = Math.max(0, Math.min(200, inputs.customBonusPct));
  }

  const divisor = 1 + bonusCreditPct / 100;
  const realDepositUsd = roundCurrency(requiredEquityUsd / divisor);
  const bonusCreditUsd = roundCurrency(requiredEquityUsd - realDepositUsd);

  const bonus50Deposit = roundCurrency(requiredEquityUsd / 1.5);
  const bonus100Deposit = roundCurrency(requiredEquityUsd / 2);

  return {
    isValid: true,
    requiredEquityUsd,
    bonusCreditPct,
    realDepositUsd,
    bonusCreditUsd,
    maxSafeFloatingLossUsd: realDepositUsd,
    realCoverageInsufficient: realDepositUsd < roundCurrency(drawdownUsd * hedgeFactor),
    comparison: {
      noBonusDeposit: requiredEquityUsd,
      noBonusCredit: 0,
      noBonusSavings: 0,
      bonus50Deposit,
      bonus50Credit: roundCurrency(requiredEquityUsd - bonus50Deposit),
      bonus50Savings: roundCurrency(requiredEquityUsd - bonus50Deposit),
      bonus100Deposit,
      bonus100Credit: roundCurrency(requiredEquityUsd - bonus100Deposit),
      bonus100Savings: roundCurrency(requiredEquityUsd - bonus100Deposit),
    },
  };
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
