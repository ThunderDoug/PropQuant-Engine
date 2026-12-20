/**
 * Stage B · Registro normalizado de programas e tamanhos de conta.
 *
 * ESCOPO DA STAGE B: apenas o MODELO e o registro VAZIO. Preenchimento dos
 * programas reais acontece na Stage C — uma firm por commit, EXCLUSIVAMENTE
 * após aprovação da lista de pilotos autorizados pelo usuário. Nenhuma firm
 * pode ser adicionada sem autorização (decisão do usuário em Stage B).
 *
 * Regras:
 * - 49 presets legados NÃO são modificados nem removidos;
 * - `validateFirmContract` deles permanece idêntico (snapshot Stage 0);
 * - programas novos entram aqui com evidence/coverage/history próprios.
 */
import type {
  AccountSizeContractRecord,
  CoverageEntry,
  FirmScopeRules,
  PropFirmProgram,
} from '../types/contractualCatalog';

/** Programas registrados (Stage C populará; Stage B mantém vazio). */
export const PROP_FIRM_PROGRAMS: readonly PropFirmProgram[] = [];

/**
 * Escopos FIRM universais registrados (regras com `status: 'verified'`
 * aplicáveis a todos os tamanhos). Stage B mantém vazio: universality
 * exige evidência explícita por firma.
 */
export const FIRM_SCOPE_RULES: readonly FirmScopeRules[] = [];

/** Registros contratuais por tamanho de conta (Stage C). */
export const ACCOUNT_SIZE_CONTRACT_RECORDS: readonly AccountSizeContractRecord[] = [];

/** Cobertura por nível firm/program/size (append-only; §3.10). */
export const CONTRACTUAL_COVERAGE: readonly CoverageEntry[] = [];

/** Busca helper pura — program versionado por firmId+programId+contractVersion. */
export function findProgram(
  firmId: string,
  programId: string,
  contractVersion: string,
): PropFirmProgram | null {
  return (
    PROP_FIRM_PROGRAMS.find(
      (p) =>
        p.firmId === firmId &&
        p.programId === programId &&
        p.contractVersion === contractVersion,
    ) ?? null
  );
}

/** Busca helper pura — registro por tamanho (identidade §3.3). */
export function findAccountSizeRecord(
  firmId: string,
  programId: string,
  accountSize: number,
  contractVersion: string,
): AccountSizeContractRecord | null {
  return (
    ACCOUNT_SIZE_CONTRACT_RECORDS.find(
      (r) =>
        r.key.firmId === firmId &&
        r.key.programId === programId &&
        r.key.accountSize === accountSize &&
        r.key.contractVersion === contractVersion,
    ) ?? null
  );
}
