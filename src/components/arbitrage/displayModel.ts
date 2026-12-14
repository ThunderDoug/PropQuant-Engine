import { ArbitrageOutputs } from '../../types/quant';
import { formatUsd } from '../../utils/quantEngine';

/**
 * B-07 · Display model puro do ArbitrageModule.
 *
 * "Saída do engine (ArbitrageOutputs) → valores exibidos nos cards de Cenário
 * A/B" — puro, sem JSX, testável com node:test. O componente delega.
 */

export interface ArbitrageScenarioDisplay {
  scenarioA: {
    /** isFeeOnly força '$0,00' (mesma regra do JSX original). */
    propFirmLoss: string;
    feeCost: string;
    brokerGain: string;
    netResult: string;
  };
  scenarioB: {
    accumulatedHedgeLoss: string;
    evaluationFeePaid: string;
    activationFeePaid: string;
    /** Linha de taxa de ativação só aparece quando > 0. */
    showActivationFee: boolean;
    grossPayout: string;
    /** Reembolso da taxa (B-03) — sempre exibido, mesmo $0,00. */
    feeRefund: string;
    firstPayoutNet: string;
    firstPayoutNetIsNegative: boolean;
    subsequentPayoutNet: string;
    breakEvenProfitNeeded: string;
  };
}

export function buildArbitrageScenarioDisplay(
  outputs: ArbitrageOutputs,
  isFeeOnly: boolean
): ArbitrageScenarioDisplay {
  return {
    scenarioA: {
      propFirmLoss: isFeeOnly ? '$0,00' : formatUsd(outputs.scenarioA.propFirmLoss),
      feeCost: formatUsd(outputs.scenarioA.feeCost),
      brokerGain: formatUsd(outputs.scenarioA.brokerGain, true),
      netResult: formatUsd(outputs.scenarioA.netResult, true),
    },
    scenarioB: {
      accumulatedHedgeLoss: formatUsd(-outputs.scenarioB.accumulatedHedgeLoss),
      evaluationFeePaid: formatUsd(-outputs.scenarioB.evaluationFeePaid),
      activationFeePaid: formatUsd(-outputs.scenarioB.activationFeePaid),
      showActivationFee: outputs.scenarioB.activationFeePaid > 0,
      grossPayout: formatUsd(outputs.scenarioB.grossPayout, true),
      feeRefund: formatUsd(outputs.scenarioB.feeRefund, true),
      firstPayoutNet: formatUsd(outputs.scenarioB.firstPayoutNet, true),
      firstPayoutNetIsNegative: outputs.scenarioB.firstPayoutNet < 0,
      subsequentPayoutNet: formatUsd(outputs.scenarioB.subsequentPayoutNet, true),
      breakEvenProfitNeeded: formatUsd(outputs.scenarioB.breakEvenProfitNeeded),
    },
  };
}
