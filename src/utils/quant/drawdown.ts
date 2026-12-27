// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
// Camada compartilhada: floor único usado por eligibility, daily e MC (evita ciclo entre eles).
import type { DrawdownRule, PropFirmPreset } from '../../types/quant.ts';
import { formatUsd, roundCurrency } from './format';

/**
 * Single source of truth for contractual drawdown floors, shared by the
 * day-by-day simulator (Modules 4/5) and the Phase 10 lifecycle engine so both
 * always breach at the same equity level:
 *
 * - `static`             → floor = accountSize − dd
 * - trailing (unlocked)  → floor = hwm − dd (pure trailing, no cap)
 * - trailing `_locked`   → floor = min(accountSize + lockOffsetUsd, hwm − dd)
 *   (the floor trails until it reaches the lock cap, then freezes there —
 *   e.g. `lockOffsetUsd: 100` locks the floor at initial balance + $100)
 *   With `lockTrigger: 'realized_profit'` the lock waits for the highest CLOSE to
 *   reach lock + dd; until then the floating peak moves the floor with no cap.
 * - `lockAfterFirstPayout` + `hasPaidOut` → floor = accountSize + lockOffsetUsd,
 *   regardless of the high-water mark (e.g. Topstep XFA: MLL = $0 after payout)
 *
 * `resetAfterPayout` does not change this formula: the caller restarts the
 * high-water mark with `peakAfterPayout` when it books the payout.
 */
export function computePhaseDrawdownFloor(
  accountSize: number,
  ddLimit: number,
  rule: DrawdownRule,
  hwm: number,
  hasPaidOut = false,
  highestCloseUsd = hwm
): number {
  const safeDd = Math.max(1, ddLimit);
  if (hasPaidOut && rule.lockAfterFirstPayout) {
    return roundCurrency(accountSize + (rule.lockOffsetUsd ?? 0));
  }
  if (rule.methodology === 'static') {
    return roundCurrency(accountSize - safeDd);
  }
  const trailingFloor = hwm - safeDd;
  if (rule.methodology.endsWith('_locked')) {
    const lockCap = accountSize + (rule.lockOffsetUsd ?? 0);
    if (rule.lockTrigger === 'realized_profit') {
      return roundCurrency(highestCloseUsd >= lockCap + safeDd - 1e-8 ? lockCap : trailingFloor);
    }
    return roundCurrency(Math.min(lockCap, trailingFloor));
  }
  return roundCurrency(trailingFloor);
}

/**
 * Pico que passa a valer depois de um saque. O débito não o reduz, salvo quando o
 * contrato recomeça o piso a cada saque (`resetAfterPayout`): aí é o saldo inicial.
 */
export const peakAfterPayout = (accountSize: number, rule: DrawdownRule, hwm: number): number =>
  rule.resetAfterPayout ? accountSize : hwm;

/**
 * O saque encerrou a conta? Mesma regra do pregão (`evaluateFloorBreach`).
 * Convenção geral: tocar o piso já é violação. Com `strictBelowBreach`
 * (contrato que viola só abaixo do piso — FTMO 1-Step, "drops below"),
 * terminar exatamente no piso NÃO encerra. O piso é o que valerá no dia
 * seguinte, com o pico de `peakAfterPayout` e `hasPaidOut = true`. A folga
 * absorve só o erro de ponto flutuante.
 */
export const isClosedByPayout = (
  equityAfterPayoutUsd: number,
  floorAfterPayoutUsd: number,
  strictBelowBreach = false
): boolean =>
  strictBelowBreach
    ? equityAfterPayoutUsd < floorAfterPayoutUsd - 1e-8
    : equityAfterPayoutUsd <= floorAfterPayoutUsd + 1e-8;

/** Como o piso da conta funded trava ou recomeça; `null` = só segue o pico, ou é fixo. */
export function describeFundedFloorRule(firm: PropFirmPreset): string | null {
  const text = describeFloor(firm);
  const uncertain = firm.fundedRules.maxDrawdown.amountUsd.uncertainApplicability;
  return text && uncertain ? `${text} (versão da conta não confirmada)` : text;
}

function describeFloor(firm: PropFirmPreset): string | null {
  const rule = firm.fundedRules.maxDrawdown;
  const ddUsd = rule.amountUsd.value ?? firm.maxDrawdownUsd;
  if (rule.resetAfterPayout) return `cada saque volta o piso a ${formatUsd(firm.accountSize - ddUsd)}`;
  const offsetUsd = rule.lockOffsetUsd ?? 0;
  const lock = formatUsd(firm.accountSize + offsetUsd);
  const locked = rule.methodology.endsWith('_locked');
  if (rule.lockAfterFirstPayout) {
    return `${locked ? `piso sobe até ${lock} e para; ` : ''}no 1º saque vai direto ao nível de trava (${lock})`;
  }
  if (!locked) return null;
  return rule.lockTrigger === 'realized_profit'
    ? `piso trava em ${lock} com ${formatUsd(ddUsd + offsetUsd)} de lucro realizado`
    : `piso sobe até ${lock} e para`;
}
