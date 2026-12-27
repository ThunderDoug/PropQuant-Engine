/**
 * As regras da conta funded no commit d03bf4f (motor r9), dos 10 presets que a
 * correção do piso pós-saque mudou. Com elas, o motor tem de repetir as saídas
 * congeladas; e a mecânica "o saque encerra a conta" segue testável em caminhos
 * que o contrato real da FTMO e da FXIFY não encerra mais.
 *
 * Não são regras contratuais: ver
 * docs/audit/post-payout-drawdown-contractual-verification.md.
 */
import type { PropFirmPreset } from '../../src/types/quant.ts';

interface R9Rules {
  drawdownUsd: number;
  intraday?: boolean;
  bufferUsd?: number;
  withdrawalPct?: number | null;
}

export const R9_FUNDED_RULES: Record<string, R9Rules> = {
  'alpha-futures-zero-50k': { drawdownUsd: 2000, withdrawalPct: null },
  'fff-premier-plus-eod-50k': { drawdownUsd: 1500 },
  'fff-prime-50k': { drawdownUsd: 2000 },
  'uprofit-day-eod-50k': { drawdownUsd: 2000, bufferUsd: 2000 },
  'apex-50k-eod-pa': { drawdownUsd: 2000 },
  'ftmo-1step-50k-cfd': { drawdownUsd: 5000 },
  'fxify-futures-expert-50k': { drawdownUsd: 2500, withdrawalPct: 60 },
  'elite-trader-1step-50k': { drawdownUsd: 2000, intraday: true },
  'bulenox-momentum-25k': { drawdownUsd: 1500 },
  'apex-25k-eod': { drawdownUsd: 1500, bufferUsd: 1600 },
};

/** Cópia do preset com as regras da r9; os que não mudaram voltam iguais. */
export function withR9FundedRules(preset: PropFirmPreset): PropFirmPreset {
  const copy = structuredClone(preset);
  const old = R9_FUNDED_RULES[preset.id];
  if (!old) return copy;
  const { maxDrawdown, profitBufferUsd, maxWithdrawalPct } = copy.fundedRules;
  copy.maxDrawdownUsd = old.drawdownUsd;
  copy.fundedRules.maxDrawdown = {
    ...maxDrawdown,
    amountUsd: { ...maxDrawdown.amountUsd, value: old.drawdownUsd },
    methodology: old.intraday ? 'trailing_intraday' : 'trailing_eod',
    lockOffsetUsd: null,
    lockAfterFirstPayout: undefined,
    resetAfterPayout: undefined,
    lockTrigger: undefined,
    // A r9 encerrava ao tocar o piso; strictBelowBreach é regra atual (FTMO
    // 1-Step) e não pode vazar para a linha de base congelada.
    strictBelowBreach: undefined,
  };
  if (old.bufferUsd !== undefined) profitBufferUsd.value = old.bufferUsd;
  if (old.withdrawalPct !== undefined) maxWithdrawalPct.value = old.withdrawalPct;
  delete copy.fundedRules.withdrawalPctSchedule;
  delete copy.fundedRules.maxTotalPayoutsUsd;
  return copy;
}
