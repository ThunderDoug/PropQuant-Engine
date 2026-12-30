import type {
  ArbitrageInputs,
  ArbitrageOutputs,
  ArbitragePayoffPoint,
} from '../../types/quant.ts';
import { roundCurrency, roundTo } from './format.ts';
import { QuantInputValidationError } from './errors.ts';
import {
  assertFiniteNumber,
  assertFiniteResult,
  validateArbitrageInputs,
} from './validation.ts';

function checkedCurrency(field: string, value: number): number {
  assertFiniteResult(field, value);
  return assertFiniteResult(field, roundCurrency(value));
}

function checkedRoundTo(field: string, value: number, decimals: number): number {
  assertFiniteResult(field, value);
  return assertFiniteResult(field, roundTo(value, decimals));
}

export function calculateArbitrage(inputs: ArbitrageInputs): ArbitrageOutputs {
  const emptyResult = (validationError: string): ArbitrageOutputs => ({
    isValid: false,
    validationError,
    hedgeFactor: 0,
    scenarioA: { propFirmLoss: 0, feeCost: 0, brokerGain: 0, netResult: 0 },
    scenarioB: {
      accumulatedHedgeLoss: 0,
      evaluationFeePaid: 0,
      subscriptionFeePaid: 0,
      activationFeePaid: 0,
      grossPayout: 0,
      feeRefund: 0,
      feeRefundPayoutNumber: null,
      firstPayoutNet: 0,
      subsequentPayoutNet: 0,
      breakEvenProfitNeeded: 0,
    },
  });

  // The arbitrage API has historically returned isValid=false for bad user
  // input. Keep that contract, but make the error identify the exact field.
  try {
    validateArbitrageInputs(inputs, { allowNullActivationFee: true });
  } catch (error) {
    if (error instanceof QuantInputValidationError) return emptyResult(error.message);
    throw error;
  }

  const {
    hedgeFactorMode = 'include_dd',
    drawdownUsd,
    evaluationFeeUsd,
    activationFeeUsd,
    additionalProfitUsd,
    totalTargetUsd,
    payoutGrossProfitUsd,
    profitSplitPct,
    refundOnFirstPayout,
    monthlySubscriptionUsd = 0,
    evaluationCycles = 1,
    refundOnPayoutNumber,
    payoutTransferFeeUsd = 0,
  } = inputs;

  if (activationFeeUsd === null) {
    return emptyResult('Taxa de Ativação Funded não informada; informe um valor ou confirme explicitamente zero.');
  }

  // Planos por assinatura: a taxa inicial cobre o 1º ciclo de 30 dias; ciclos
  // adicionais são cobrados até passar. Validation guarantees an integer >= 1;
  // no invalid value is floored back to one.
  const billingCycles = evaluationCycles;
  const subscriptionFeePaid = checkedCurrency(
    'arbitrage.subscriptionFeePaid',
    monthlySubscriptionUsd * (billingCycles - 1),
  );
  const totalEvaluationCost = checkedCurrency(
    'arbitrage.totalEvaluationCost',
    evaluationFeeUsd + subscriptionFeePaid,
  );

  // Modo 'include_dd': F = (DD + T_eval + L_adic) / DD
  // Modo 'fee_only': F = (T_eval + L_adic) / DD.
  const isFeeOnly = hedgeFactorMode === 'fee_only';
  const rawHedgeFactor = isFeeOnly
    ? (totalEvaluationCost + additionalProfitUsd) / drawdownUsd
    : (drawdownUsd + totalEvaluationCost + additionalProfitUsd) / drawdownUsd;
  const hedgeFactor = checkedRoundTo('arbitrage.hedgeFactor', rawHedgeFactor, 8);

  // Cenário A — Reprovação na Avaliação (Stop antes de ativar Funded).
  const propFirmLoss = isFeeOnly ? 0 : checkedCurrency('arbitrage.scenarioA.propFirmLoss', -drawdownUsd);
  const feeCost = checkedCurrency('arbitrage.scenarioA.feeCost', -totalEvaluationCost);
  const brokerGain = checkedCurrency('arbitrage.scenarioA.brokerGain', drawdownUsd * hedgeFactor);
  const scenarioANet = checkedCurrency(
    'arbitrage.scenarioA.netResult',
    propFirmLoss + feeCost + brokerGain,
  );

  // Cenário B — Aprovação, Ativação Funded e 1º Payout.
  const splitRatio = assertFiniteResult('arbitrage.splitRatio', profitSplitPct / 100);
  const accumulatedHedgeLoss = checkedCurrency(
    'arbitrage.scenarioB.accumulatedHedgeLoss',
    totalTargetUsd * hedgeFactor,
  );
  const evaluationFeePaid = checkedCurrency('arbitrage.scenarioB.evaluationFeePaid', evaluationFeeUsd);
  const activationFeePaid = checkedCurrency('arbitrage.scenarioB.activationFeePaid', activationFeeUsd);
  const grossPayoutBeforeTransferFee = payoutGrossProfitUsd * splitRatio;
  assertFiniteResult('arbitrage.scenarioB.grossPayoutBeforeTransferFee', grossPayoutBeforeTransferFee);
  const grossPayout = checkedCurrency(
    'arbitrage.scenarioB.grossPayout',
    Math.max(0, grossPayoutBeforeTransferFee - payoutTransferFeeUsd),
  );
  const refundAtPayout = refundOnPayoutNumber ?? (refundOnFirstPayout ? 1 : null);
  const feeRefundPayoutNumber = refundAtPayout;
  const feeRefund = feeRefundPayoutNumber !== null ? evaluationFeePaid : 0;
  const feeRefundAtFirstPayout = feeRefundPayoutNumber === 1 ? feeRefund : 0;
  const firstPayoutNet = checkedCurrency(
    'arbitrage.scenarioB.firstPayoutNet',
    grossPayout +
      feeRefundAtFirstPayout -
      evaluationFeePaid -
      subscriptionFeePaid -
      activationFeePaid -
      accumulatedHedgeLoss,
  );
  const subsequentPayoutNet = checkedCurrency(
    'arbitrage.scenarioB.subsequentPayoutNet',
    Math.max(0, grossPayoutBeforeTransferFee - payoutTransferFeeUsd),
  );

  const breakEvenBeforeRound = (
    accumulatedHedgeLoss + evaluationFeePaid + subscriptionFeePaid + activationFeePaid + payoutTransferFeeUsd - feeRefund
  ) / splitRatio;
  assertFiniteResult('arbitrage.scenarioB.breakEvenBeforeRound', breakEvenBeforeRound);
  const breakEvenProfitNeeded = checkedCurrency(
    'arbitrage.scenarioB.breakEvenProfitNeeded',
    Math.max(0, breakEvenBeforeRound),
  );

  return {
    isValid: true,
    hedgeFactor,
    scenarioA: {
      propFirmLoss,
      feeCost,
      brokerGain,
      netResult: scenarioANet,
    },
    scenarioB: {
      accumulatedHedgeLoss,
      evaluationFeePaid,
      subscriptionFeePaid,
      activationFeePaid,
      grossPayout,
      feeRefund,
      feeRefundPayoutNumber,
      firstPayoutNet,
      subsequentPayoutNet,
      breakEvenProfitNeeded,
    },
  };
}

export function calculateArbitragePayoffCurve(
  inputs: ArbitrageInputs,
  outputs: ArbitrageOutputs,
  steps = 16,
): ArbitragePayoffPoint[] {
  assertFiniteNumber('steps', steps, { integer: true, min: 1, max: 10_000 });
  validateArbitrageInputs(inputs, { allowNullActivationFee: true });
  if (inputs.activationFeeUsd === null || !outputs.isValid) {
    throw new QuantInputValidationError('outputs', 'must contain a valid arbitrage result', outputs);
  }
  const hedgeFactor = assertFiniteNumber('outputs.hedgeFactor', outputs.hedgeFactor, { min: 0 });
  const dd = inputs.drawdownUsd;
  const target = inputs.totalTargetUsd;
  const isFeeOnly = (inputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const evalFee = inputs.evaluationFeeUsd;
  const xMin = -dd;
  const xMax = target;

  return Array.from({ length: steps + 1 }, (_, i) => {
    const mesaExcursion = checkedCurrency('curve.mesaExcursion', xMin + ((xMax - xMin) * i) / steps);
    const hedgePnl = checkedCurrency('curve.hedgePnl', -mesaExcursion * hedgeFactor);
    const combinedFloating = checkedCurrency(
      'curve.combinedFloating',
      isFeeOnly ? hedgePnl - evalFee : mesaExcursion + hedgePnl - evalFee,
    );
    return { mesaExcursion, hedgePnl, combinedFloating };
  });
}
