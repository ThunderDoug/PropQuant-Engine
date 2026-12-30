/** Parse a text input without turning an empty field into an explicit zero. */
export function parseNumericInput(raw: string): number {
  return raw.trim() === '' ? Number.NaN : Number(raw);
}

/** Keep controlled numeric inputs blank when their parsed value is invalid. */
export function numericInputValue(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '' : String(value);
}

/** Keep engine validation errors visible instead of rendering a fallback result. */
export function validationErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
