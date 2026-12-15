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
