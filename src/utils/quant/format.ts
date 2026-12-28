// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).

// Financial Precision & Rounding Policies
// ---------------------------------------------------------------------------

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const adjusted = value + Math.sign(value) * 1e-9;
  const rounded = Math.round(adjusted * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function roundCurrency(value: number): number {
  return roundTo(value, 2);
}

export function roundLots(value: number): number {
  return roundTo(value, 2);
}

export function roundFactor(value: number): number {
  return roundTo(value, 4);
}

export function roundPoints(value: number, tickPrecision = 1): number {
  return roundTo(value, Math.max(0, Math.min(6, tickPrecision)));
}

export function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}



// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------

/**
 * R3.10 · `Intl.NumberFormat` é caro de CONSTRUIR (~30 µs) e barato de usar
 * (~0,6 µs). O baseline construía um formatador novo a cada `formatUsd`, e o
 * Monte Carlo chama `formatUsd` dentro do laço de elegibilidade de saque (uma
 * vez por dia simulado de conta funded): 290 336 chamadas numa rodada
 * 2 000×120 dias ⇒ ~9 s gastos só formatando texto de razão.
 *
 * O formatador abaixo é único e imutável: mesma locale, mesmos limites de
 * dígitos ⇒ **mesma string** para o mesmo número (paridade provada em
 * `tests/r310EligibilityPerformance.test.ts`). Nada de cache por valor, nada de
 * troca de locale: apenas a construção foi içada para o módulo.
 */
const USD_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUsd(value: number, showSign = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const formatted = USD_FORMATTER.format(abs);

  if (safe < 0) return `-$${formatted}`;
  if (showSign && safe > 0) return `+$${formatted}`;
  return `$${formatted}`;
}

export function formatLot(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2);
}

export function formatFactor(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(4);
}

// ---------------------------------------------------------------------------
