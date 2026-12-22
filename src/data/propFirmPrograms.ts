/**
 * Registro normalizado de programas e tamanhos de conta (Stage B · modelo;
 * Stage C · população — uma UNIDADE/POR COMMIT, só firmas autorizadas).
 *
 * Estado Stage C: os4 programas (Pro1/4, Flex2/4, Daily3/4, Direct4/4).
 * Daily: conflito de consistência → registros sem preset (gate por design).
 * Direct: conta Instant sem avaliação — presets estritos quando completos.
 * Próximos commits adicionam Flex/Daily/Direct com evidence/coverage/history
 * próprios — NUNCA herdando regras de outro programa.
 *
 * Regras:
 * - 49 presets legados NÃO são modificados nem removidos;
 * - `validateFirmContract` deles permanece idêntico (snapshot Stage 0);
 * - conflitos oficiais ficam `conflict` (ex.: LucidPro 25K DLL funded).
 */
import type {
  AccountSizeContractRecord,
  CoverageEntry,
  FirmScopeRules,
  PropFirmProgram,
} from '../types/contractualCatalog';
import {
  LUCID_PRO_COVERAGE,
  LUCID_PRO_PROGRAM,
  LUCID_PRO_SIZE_RECORDS,
  LUCID_TRADING_FIRM,
} from './stageC/lucidTrading';
import {
  LUCID_FLEX_COVERAGE,
  LUCID_FLEX_PROGRAM,
  LUCID_FLEX_SIZE_RECORDS,
} from './stageC/lucidFlex';
import {
  LUCID_DAILY_COVERAGE,
  LUCID_DAILY_PROGRAM,
  LUCID_DAILY_SIZE_RECORDS,
} from './stageC/luciddaily';
import {
  LUCID_DIRECT_COVERAGE,
  LUCID_DIRECT_PROGRAM,
  LUCID_DIRECT_SIZE_RECORDS,
} from './stageC/lucidDirect';
import {
  FUNDING_PIPS_COVERAGE,
  FUNDING_PIPS_PROGRAMS,
} from './fundingPipsContract';

/** Programas registrados (Stage C, 1 unidade por commit). */
export const PROP_FIRM_PROGRAMS: readonly PropFirmProgram[] = [
  LUCID_PRO_PROGRAM,
  LUCID_FLEX_PROGRAM,
  LUCID_DAILY_PROGRAM,
  LUCID_DIRECT_PROGRAM,
  // Reconciliação FP×Stage H (2026-12-21): programas Funding Pips em nível de
  // programa+evidência (sem account-size records; presets seguem canônicos em
  // propFirms2026.ts). Ver fundingPipsContract.ts.
  ...FUNDING_PIPS_PROGRAMS,
];

/**
 * Escopos FIRM universais (regras `verified` aplicáveis a todos os programas/
 * tamanhos). Lucid Trading permanece VAZIO aqui: a FAQ cobre Pro/Flex/Direct
 * (não Daily) — universality exige evidência explícita por firma.
 * Funding Pips NÃO tem entrada firm nesta fase: as regras FP são declaradas
 * por PROGRAMA (T&C §9b vale para ambos os programas e é citada em cada um;
 * sem duplicação de objetos de evidência entre escopos).
 */
export const FIRM_SCOPE_RULES: readonly FirmScopeRules[] = [LUCID_TRADING_FIRM];

/** Registros contratuais por tamanho de conta (Stage C). */
export const ACCOUNT_SIZE_CONTRACT_RECORDS: readonly AccountSizeContractRecord[] = [
  ...LUCID_PRO_SIZE_RECORDS,
  ...LUCID_FLEX_SIZE_RECORDS,
  ...LUCID_DAILY_SIZE_RECORDS,
  ...LUCID_DIRECT_SIZE_RECORDS,
  // FP: SEM account-size records por decisão da reconciliação (presets
  // canônicos em propFirms2026.ts; nenhum preset gerado).
];

/** Cobertura por nível firm/program/size (append-only; §3.10). */
export const CONTRACTUAL_COVERAGE: readonly CoverageEntry[] = [
  ...LUCID_PRO_COVERAGE,
  ...LUCID_FLEX_COVERAGE,
  ...LUCID_DAILY_COVERAGE,
  ...LUCID_DIRECT_COVERAGE,
  // FP: coverage APENAS em nível de programa (sem sizes, sem entrada firm).
  ...FUNDING_PIPS_COVERAGE,
];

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
