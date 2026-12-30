/**
 * Stage B · utilitários da camada contratual normalizada:
 * identidade (decisão obrigatória 4), evidência, cobertura e histórico
 * append-only. Funções PURAS e determinísticas — nenhum `Date.now()`.
 */
import type {
  ContractualEvidence,
  ContractualEvidenceSourceType,
  ContractualHistoryEntry,
  ContractualRecordKey,
  ContractualScope,
  CoverageEntry,
  CoverageStatus,
  ProgramVersionKey,
  PropFirmProgram,
} from '../types/contractualCatalog';
import { sha256Hex } from './dataset/sha256';

// ---------------------------------------------------------------------------
// Identidade (decisão obrigatória 4)
// ---------------------------------------------------------------------------

/**
 * Chave canônica de um registro por tamanho:
 * `firmId + programId + accountSize + contractVersion`.
 * `planId` NUNCA participa; `firmId` em todos os níveis impede colisão
 * cross-firm (ex.: `ftmo::1step-50k-cfd…` ≠ `onefunded::1step-50k-cfd…`).
 */
export function contractualRecordKeyString(key: ContractualRecordKey): string {
  return `${key.firmId}::${key.programId}::${key.accountSize}::${key.contractVersion}`;
}

/** Chave canônica de uma versão de programa: `firmId + programId + contractVersion`. */
export function programVersionKeyString(key: ProgramVersionKey): string {
  return `${key.firmId}::${key.programId}::${key.contractVersion}`;
}

/**
 * Detecta chaves duplicadas (mesmo firm+program+tamanho+versão). Chaves de
 * programas diferentes NO MESMO tamanho nunca colidem; o mesmo `programId`
 * em firmas diferentes também não (firmId faz parte da chave).
 */
export function findDuplicateRecordKeys(keys: readonly ContractualRecordKey[]): ContractualRecordKey[] {
  const seen = new Set<string>();
  const dupes: ContractualRecordKey[] = [];
  for (const key of keys) {
    const s = contractualRecordKeyString(key);
    if (seen.has(s)) dupes.push(key);
    seen.add(s);
  }
  return dupes;
}

/** Id de preset NOVO pela convenção §6.2: `{firmId}-{programId}-{size}`. */
export function newAccountPresetId(key: ContractualRecordKey): string {
  const sizeLabel =
    key.accountSize >= 1000 ? `${key.accountSize / 1000}k` : String(key.accountSize);
  return `${key.firmId}-${key.programId}-${sizeLabel}`;
}

// ---------------------------------------------------------------------------
// Evidência (§3.5)
// ---------------------------------------------------------------------------

/**
 * Forma canônica do hash de conteúdo: `sourceUrl + '\n' + excerpt.trim()`
 * (excerpt vazio quando ausente). SHA-256 hex — reproduzível: mesmas
 * entradas ⇒ mesmo hash. Nada além do fornecido é misturado.
 */
export function evidenceContentHash(sourceUrl: string, sourceExcerpt?: string): string {
  return sha256Hex(`${sourceUrl}\n${(sourceExcerpt ?? '').trim()}`);
}

export interface MakeEvidenceInput {
  id: string;
  scope: ContractualScope;
  sourceType: ContractualEvidenceSourceType;
  sourceUrl: string;
  collectedAt: string;
  sourceTitle?: string;
  sourceExcerpt?: string;
  effectiveDate?: string;
  appliesToAccountSizes?: number[];
  archiveUrl?: string;
  verificationNotes?: string;
  /** Pula o hash (ex.: pré-hash de fixture) — default calcula automaticamente. */
  contentHash?: string;
}

/**
 * Constrói uma `ContractualEvidence` SEM fabricar campos: `archiveUrl`,
 * `effectiveDate`, `sourceExcerpt` só existem se fornecidos. `contentHash`
 * é calculado do conteúdo canônico quando não informado.
 */
export function makeEvidence(input: MakeEvidenceInput): ContractualEvidence {
  return {
    id: input.id,
    scope: input.scope,
    sourceType: input.sourceType,
    sourceUrl: input.sourceUrl,
    ...(input.sourceTitle !== undefined ? { sourceTitle: input.sourceTitle } : {}),
    ...(input.sourceExcerpt !== undefined ? { sourceExcerpt: input.sourceExcerpt } : {}),
    collectedAt: input.collectedAt,
    ...(input.effectiveDate !== undefined ? { effectiveDate: input.effectiveDate } : {}),
    ...(input.appliesToAccountSizes !== undefined
      ? { appliesToAccountSizes: [...input.appliesToAccountSizes] }
      : {}),
    ...(input.archiveUrl !== undefined ? { archiveUrl: input.archiveUrl } : {}),
    contentHash: input.contentHash ?? evidenceContentHash(input.sourceUrl, input.sourceExcerpt),
    ...(input.verificationNotes !== undefined
      ? { verificationNotes: input.verificationNotes }
      : {}),
  };
}

/**
 * `true` quando a URL aponta a uma página/documento ESPECÍFICO (path ≠ '/').
 * Homepage sozinha NÃO identifica a página contratual (auditoria Stage D).
 */
export function isSpecificSourceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.pathname !== '' && parsed.pathname !== '/';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Registro de evidência indexado (para o resolver)
// ---------------------------------------------------------------------------

/** Índice imutável de evidências por id (pools de firm/program/account). */
export function buildEvidenceIndex(
  ...pools: ReadonlyArray<readonly ContractualEvidence[]>
): Map<string, ContractualEvidence> {
  const index = new Map<string, ContractualEvidence>();
  for (const pool of pools) {
    for (const ev of pool) {
      if (!index.has(ev.id)) index.set(ev.id, ev);
    }
  }
  return index;
}

/**
 * Resolve refs de evidência para os objetos (referências — sem cópia).
 * Refs pendências ficam ausentes do resultado (nunca inventadas).
 */
export function resolveEvidenceRefs(
  refs: readonly string[],
  index: ReadonlyMap<string, ContractualEvidence>,
): ContractualEvidence[] {
  const out: ContractualEvidence[] = [];
  for (const ref of refs) {
    const ev = index.get(ref);
    if (ev) out.push(ev);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cobertura (§3.10)
// ---------------------------------------------------------------------------

/** Identidade da cobertura — account-size usa a MESMA chave do registro. */
export function coverageEntryId(entry: CoverageEntry): string {
  if (entry.scope === 'firm') return `firm::${entry.firmId}`;
  if (entry.scope === 'program') {
    return `program::${entry.firmId}::${entry.programId}::${entry.contractVersion ?? '*'}`;
  }
  return `account_size::${contractualRecordKeyString({
    firmId: entry.firmId,
    programId: entry.programId ?? '',
    accountSize: entry.accountSize ?? -1,
    contractVersion: entry.contractVersion ?? '',
  })}`;
}

/** Cria entrada de cobertura (sem data implícita — `checkedAt` é explícito). */
export function makeCoverageEntry(entry: CoverageEntry): CoverageEntry {
  return {
    ...entry,
    ...(entry.programId !== undefined ? { programId: entry.programId } : {}),
    ...(entry.accountSize !== undefined ? { accountSize: entry.accountSize } : {}),
    ...(entry.contractVersion !== undefined ? { contractVersion: entry.contractVersion } : {}),
    ...(entry.notes !== undefined ? { notes: entry.notes } : {}),
  };
}

/**
 * Valida uma entrada de cobertura: níveis exigem seus identificadores
 * (programa precisa de programId; account-size precisa de programId+tamanho).
 */
export function coverageEntryIssues(entry: CoverageEntry): string[] {
  const issues: string[] = [];
  if (!entry.firmId) issues.push('cobertura sem firmId');
  if (entry.scope === 'program' || entry.scope === 'account_size') {
    if (!entry.programId) issues.push('cobertura de programa/tamanho sem programId');
  }
  if (entry.scope === 'account_size') {
    if (entry.accountSize === undefined) issues.push('cobertura de tamanho sem accountSize');
    if (!entry.contractVersion) issues.push('cobertura de tamanho sem contractVersion');
  }
  if (!isCoverageStatus(entry.status)) issues.push(`status de cobertura inválido: ${String(entry.status)}`);
  return issues;
}

function isCoverageStatus(v: unknown): v is CoverageStatus {
  return (
    v === 'not_investigated' ||
    v === 'partial' ||
    v === 'complete' ||
    v === 'conflict' ||
    v === 'blocked'
  );
}

// ---------------------------------------------------------------------------
// Histórico append-only (§3.10)
// ---------------------------------------------------------------------------

export interface AppendHistoryResult {
  history: ContractualHistoryEntry[];
  /** Motivo da recusa quando a entrada é inválida (nada é gravado). */
  error?: string;
}

/**
 * Acrescenta uma entrada ao histórico de forma APPEND-ONLY e pura:
 * - nunca muta o array recebido;
 * - reutilização de `id` é RECUSADA (ids não são reutilizados);
 * - entrada sem `changeSummary`/datas é recusada.
 * O histórico ativo continua separado do catálogo selecionável.
 */
export function appendContractualHistory(
  history: readonly ContractualHistoryEntry[],
  entry: ContractualHistoryEntry,
): AppendHistoryResult {
  if (!entry.id || entry.id.trim() === '') {
    return { history: [...history], error: 'entrada de histórico sem id' };
  }
  if (history.some((h) => h.id === entry.id)) {
    return { history: [...history], error: `id de histórico já utilizado: ${entry.id} (nunca reutilizado)` };
  }
  if (!entry.changeSummary || entry.changeSummary.trim() === '') {
    return { history: [...history], error: 'entrada de histórico sem changeSummary' };
  }
  if (!entry.recordedAt) {
    return { history: [...history], error: 'entrada de histórico sem recordedAt' };
  }
  return { history: [...history, Object.freeze({ ...entry })] };
}

/** Ids de programa que já possuem histórico (para checagem de consistência). */
export function programHistoryIds(program: PropFirmProgram): string[] {
  return program.history.map((h) => h.id);
}
