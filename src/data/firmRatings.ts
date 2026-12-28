/**
 * Três avaliações independentes de um preset. Uma nunca altera a outra:
 *
 * - econômica: só custo e risco. Uma proibição contratual não a rebaixa;
 * - contratual: situação do hedge na mesa (ver `HEDGING_POLICIES`);
 * - execução: se os números podem virar operação real. Nunca é "sim" automático.
 *
 * O campo `viability` do preset é um rótulo curado antigo que misturava as três;
 * fica no catálogo por reprodutibilidade e não decide nada.
 */
import type { PropFirmPreset } from '../types/quant';
import { getHedgingAssessment, type HedgingStatus } from './firmPolicies';

export type EconomicViability = 'Favorável' | 'Moderada' | 'Desfavorável' | 'Não calculada';
export type ContractualCompatibility =
  | 'Compatível'
  | 'Incompatível'
  | 'Não autorizada'
  | 'Não verificada';
export type ExecutionEligibility = 'Somente simulação' | 'Exige revisão do titular';

export interface FirmRatings {
  economic: EconomicViability;
  /** Custo de entrada (avaliação + ativação) em % do drawdown. */
  entryCostPct: number | null;
  contractual: ContractualCompatibility;
  execution: ExecutionEligibility;
  hedgingStatus: HedgingStatus;
}

/** Faixas do custo de entrada sobre o drawdown. São uma convenção do app para
 *  comparar mesas, não uma previsão de lucro nem um valor calibrado. */
export const ECONOMIC_BANDS = { favorableMaxPct: 7.5, moderateMaxPct: 15 } as const;

export function rateEconomicViability(
  entryCostUsd: number | null | undefined,
  drawdownUsd: number
): Pick<FirmRatings, 'economic' | 'entryCostPct'> {
  if (entryCostUsd == null || !Number.isFinite(entryCostUsd) || entryCostUsd < 0 || !(drawdownUsd > 0)) {
    return { economic: 'Não calculada', entryCostPct: null };
  }
  const entryCostPct = Math.round((entryCostUsd / drawdownUsd) * 1000) / 10;
  const economic =
    entryCostPct <= ECONOMIC_BANDS.favorableMaxPct
      ? 'Favorável'
      : entryCostPct <= ECONOMIC_BANDS.moderateMaxPct
        ? 'Moderada'
        : 'Desfavorável';
  return { economic, entryCostPct };
}

const CONTRACTUAL: Record<HedgingStatus, ContractualCompatibility> = {
  PERMITTED: 'Compatível',
  PROHIBITED: 'Incompatível',
  NOT_AUTHORIZED: 'Não autorizada',
  UNVERIFIED: 'Não verificada',
};

export function rateHedging(
  firmId: string | undefined
): Pick<FirmRatings, 'contractual' | 'execution' | 'hedgingStatus'> {
  const { status } = getHedgingAssessment(firmId);
  return {
    contractual: CONTRACTUAL[status],
    execution: status === 'PERMITTED' ? 'Exige revisão do titular' : 'Somente simulação',
    hedgingStatus: status,
  };
}

export function rateFirm(
  firm: Pick<PropFirmPreset, 'firmId' | 'evaluationFeeUsd' | 'activationFeeUsd' | 'maxDrawdownUsd'> & {
    pricing?: PropFirmPreset['pricing'];
  }
): FirmRatings {
  const evaluationFee = firm.pricing ? firm.pricing.evaluationFee.value : firm.evaluationFeeUsd;
  const activationFee = firm.pricing ? firm.pricing.activationFee.value : firm.activationFeeUsd;
  const entryCost = evaluationFee == null || activationFee == null ? null : evaluationFee + activationFee;
  return {
    ...rateEconomicViability(entryCost, firm.maxDrawdownUsd),
    ...rateHedging(firm.firmId),
  };
}
