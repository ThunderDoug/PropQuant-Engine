import { ArbitrageOutputs, ContractualValidationResult } from '../../types/quant';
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

/**
 * B-13 (Q-06) — Aviso de pressuposto de hedge perfeito. Sempre exibido no
 * módulo Arbitragem: o modelo espelha a mesa (−mesa × fator) sem custo de
 * execução, slippage ou basis risk — perda real do hedge pode ser maior.
 */
export const HEDGE_PERFECT_MESSAGE =
  'Pressuposto de hedge perfeito: o hedge é modelado como espelho exato da mesa ' +
  '(−mesa × fator), sem slippage, basis risk nem custo de execução — a perda real ' +
  'do hedge pode ser maior que a modelada (Q-06).';

export interface ArbitrageContractNotices {
  /** Banner de campos críticos ausentes (condição: contrato incompleto). */
  missing: { show: boolean; message: string };
  /** Banner de insumos não verificados (condição: warnings > 0). */
  unverified: { show: boolean; message: string };
  /** Aviso fixo de pressuposto de hedge perfeito (B-13 — sempre visível). */
  hedgePerfect: { show: boolean; message: string };
}

/** Flags de contrato → os dois banners do topo do ArbitrageModule. */
export function buildArbitrageContractNotices(
  validation?: ContractualValidationResult | null
): ArbitrageContractNotices {
  const missingFields = validation?.missingCriticalFields ?? [];
  const warnings = validation?.unverifiedWarnings ?? [];
  const missingShow = Boolean(validation) && !validation!.isCompleteForSimulation;
  const unverifiedShow = warnings.length > 0;
  return {
    missing: {
      show: missingShow,
      message: missingShow
        ? `${missingFields.join(' · ')}. Revise os valores manualmente ou cadastre premissas em Mesas & Histórico.`
        : '',
    },
    unverified: {
      show: unverifiedShow,
      message: unverifiedShow
        ? `${warnings.join(' · ')}. Os resultados são estimativas — confirme as regras no site do firmante antes de operar.`
        : '',
    },
    hedgePerfect: { show: true, message: HEDGE_PERFECT_MESSAGE },
  };
}
