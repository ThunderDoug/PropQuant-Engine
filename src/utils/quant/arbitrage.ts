// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import type {
  ArbitrageInputs,
  ArbitrageOutputs,
  ArbitragePayoffPoint,
} from '../../types/quant.ts';
import { isFiniteNonNegative, roundCurrency, roundTo } from './format';

export function calculateArbitrage(inputs: ArbitrageInputs): ArbitrageOutputs {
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

  if (activationFeeUsd === null) {
    return emptyResult('Taxa de Ativação Funded não informada; informe um valor ou confirme explicitamente zero.');
  }

  if (!Number.isFinite(drawdownUsd) || drawdownUsd <= 0) {
    return emptyResult('O Limite de Drawdown Total (DD) deve ser maior que $0.');
  }

  if (
    !isFiniteNonNegative(evaluationFeeUsd) ||
    !isFiniteNonNegative(monthlySubscriptionUsd) ||
    !isFiniteNonNegative(activationFeeUsd) ||
    !isFiniteNonNegative(additionalProfitUsd) ||
    !isFiniteNonNegative(totalTargetUsd) ||
    !isFiniteNonNegative(payoutGrossProfitUsd) ||
    !isFiniteNonNegative(payoutTransferFeeUsd) ||
    !Number.isFinite(profitSplitPct) ||
    profitSplitPct <= 0 ||
    profitSplitPct > 100
  ) {
    return emptyResult(
      'Verifique os valores informados: taxas, lucros e metas devem ser finitos e não negativos, e o Profit Split deve estar entre 1% e 100%.'
    );
  }

  // Planos por assinatura: a taxa inicial cobre o 1º ciclo de 30 dias; ciclos
  // adicionais sao cobrados ate passar (ex.: elite $207/30d). Ciclo extra nunca
  // e reembolsavel — so a taxa base entra no feeRefund.
  const billingCycles =
    Number.isFinite(evaluationCycles) && evaluationCycles >= 1 ? Math.floor(evaluationCycles) : 1;
  const subscriptionFeePaid = roundCurrency(monthlySubscriptionUsd * (billingCycles - 1));
  const totalEvaluationCost = roundCurrency(evaluationFeeUsd + subscriptionFeePaid);

  // Modo 'include_dd': F = (DD + T_eval + L_adic) / DD
  // Modo 'fee_only': F = (T_eval + L_adic) / DD (DD da mesa é virtual; desembolso real na avaliação é apenas T_eval)
  const isFeeOnly = hedgeFactorMode === 'fee_only';
  const rawHedgeFactor = isFeeOnly
    ? (totalEvaluationCost + additionalProfitUsd) / drawdownUsd
    : (drawdownUsd + totalEvaluationCost + additionalProfitUsd) / drawdownUsd;
  const hedgeFactor = roundTo(rawHedgeFactor, 8);

  // Cenário A — Reprovação na Avaliação (Stop atingido antes de ativar Funded, sem taxa de ativação)
  const propFirmLoss = isFeeOnly ? 0 : roundCurrency(-drawdownUsd);
  const feeCost = roundCurrency(-totalEvaluationCost);
  const brokerGain = roundCurrency(drawdownUsd * hedgeFactor);
  const scenarioANet = roundCurrency(propFirmLoss + feeCost + brokerGain);

  // Cenário B — Aprovação, Ativação Funded e 1º Payout (contabiliza T_eval + T_act pagos)
  const splitRatio = profitSplitPct / 100;
  const accumulatedHedgeLoss = roundCurrency(totalTargetUsd * hedgeFactor);
  const evaluationFeePaid = roundCurrency(evaluationFeeUsd);
  const activationFeePaid = roundCurrency(activationFeeUsd);
  const grossPayout = roundCurrency(
    Math.max(0, payoutGrossProfitUsd * splitRatio - payoutTransferFeeUsd)
  );
  const refundAtPayout = refundOnPayoutNumber ?? (refundOnFirstPayout ? 1 : null);
  // B-03: o reembolso contratual vale para QUALQUER payout N (ex.: onefunded N=3).
  // O valor fica explicito em feeRefund + feeRefundPayoutNumber; em firstPayoutNet
  // so entra quando N=1 (chega no 1o payout). O break-even considera o reembolso
  // em qualquer N, pois reduz o custo liquido ao final do ciclo.
  const feeRefundPayoutNumber =
    refundAtPayout !== null && Number.isFinite(refundAtPayout) && refundAtPayout >= 1
      ? Math.floor(refundAtPayout)
      : null;
  const feeRefund = feeRefundPayoutNumber !== null ? evaluationFeePaid : 0;
  const feeRefundAtFirstPayout = feeRefundPayoutNumber === 1 ? feeRefund : 0;
  const firstPayoutNet = roundCurrency(
    grossPayout +
      feeRefundAtFirstPayout -
      evaluationFeePaid -
      subscriptionFeePaid -
      activationFeePaid -
      accumulatedHedgeLoss
  );
  const subsequentPayoutNet = roundCurrency(
    Math.max(0, payoutGrossProfitUsd * splitRatio - payoutTransferFeeUsd)
  );

  const breakEvenProfitNeeded = roundCurrency(
    Math.max(
      0,
      (accumulatedHedgeLoss + evaluationFeePaid + subscriptionFeePaid + activationFeePaid + payoutTransferFeeUsd - feeRefund) /
        splitRatio
    )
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
  steps = 16
): ArbitragePayoffPoint[] {
  const safeSteps = Math.max(4, Math.min(64, Math.round(steps)));
  const dd = Math.max(1, Number.isFinite(inputs.drawdownUsd) ? inputs.drawdownUsd : 1);
  const target = Math.max(1, Number.isFinite(inputs.totalTargetUsd) ? inputs.totalTargetUsd : 1);
  const f = outputs.isValid ? outputs.hedgeFactor : 1;
  const isFeeOnly = (inputs.hedgeFactorMode ?? 'include_dd') === 'fee_only';
  const evalFee = isFiniteNonNegative(inputs.evaluationFeeUsd) ? inputs.evaluationFeeUsd : 0;

  const xMin = -dd;
  const xMax = target;

  return Array.from({ length: safeSteps + 1 }, (_, i) => {
    const mesaExcursion = roundCurrency(xMin + ((xMax - xMin) * i) / safeSteps);
    const hedgePnl = roundCurrency(-mesaExcursion * f);
    const combinedFloating = roundCurrency(
      isFeeOnly ? hedgePnl - evalFee : mesaExcursion + hedgePnl - evalFee
    );
    return { mesaExcursion, hedgePnl, combinedFloating };
  });
}
