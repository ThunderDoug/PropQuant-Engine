// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
// Camada compartilhada: floor único usado por eligibility, daily e MC (evita ciclo entre eles).
import type { DrawdownRule } from '../../types/quant.ts';
import { roundCurrency } from './format';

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
 * - `lockAfterFirstPayout` + `hasPaidOut` → floor = accountSize + lockOffsetUsd,
 *   regardless of the high-water mark (e.g. Topstep XFA: MLL = $0 after payout)
 */
export function computePhaseDrawdownFloor(
  accountSize: number,
  ddLimit: number,
  rule: DrawdownRule,
  hwm: number,
  hasPaidOut = false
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
    return roundCurrency(Math.min(lockCap, trailingFloor));
  }
  return roundCurrency(trailingFloor);
}

/**
 * O saque encerrou a conta? Mesma regra do pregão (`evaluateFloorBreach`): tocar
 * o piso já é violação. O piso é o que valerá no dia seguinte, com o pico real
 * (o saque não o reduz) e `hasPaidOut = true`. A folga absorve só o erro de
 * ponto flutuante.
 */
export const isClosedByPayout = (equityAfterPayoutUsd: number, floorAfterPayoutUsd: number): boolean =>
  equityAfterPayoutUsd <= floorAfterPayoutUsd + 1e-8;
