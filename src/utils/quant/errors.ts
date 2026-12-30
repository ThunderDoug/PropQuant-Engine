// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).

/**
 * Thrown by the daily / Monte Carlo engines when the selected firm contract
 * has missing critical fields. Fail-closed: unknown contract data is never
 * silently substituted with 0 or with an unrestricted rule.
 */
export class ContractIncompleteError extends Error {
  readonly missingCriticalFields: string[];

  constructor(missingCriticalFields: string[]) {
    super(
      `Contrato incompleto — simulação bloqueada (fail-closed): ${missingCriticalFields.join(' · ')}`
    );
    this.name = 'ContractIncompleteError';
    this.missingCriticalFields = missingCriticalFields;
  }
}

function describeInputValue(value: unknown): string {
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Number.POSITIVE_INFINITY) return 'Infinity';
    if (value === Number.NEGATIVE_INFINITY) return '-Infinity';
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return `${value}n`;
  return typeof value;
}

/**
 * Fail-closed error for a malformed numerical input. The field is kept as a
 * stable machine-readable property as well as in the message so callers and
 * tests do not have to parse a localized sentence.
 */
export class QuantInputValidationError extends Error {
  readonly field: string;
  readonly reason: string;
  readonly value: unknown;

  constructor(field: string, reason: string, value: unknown) {
    super(`Invalid input "${field}": ${reason} (received ${describeInputValue(value)})`);
    this.name = 'QuantInputValidationError';
    this.field = field;
    this.reason = reason;
    this.value = value;
  }
}
