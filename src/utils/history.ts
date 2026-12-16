/**
 * Histórico (aba History) — store append-only + consulta + exportação.
 *
 * Persistência: REUSA o mecanismo existente do app (localStorage versionado,
 * mesmo padrão de `STORAGE_KEYS` em catalogStorage.ts). Sem banco de dados.
 *
 * Garantias de integridade (§3/§6):
 * - Append-only: não existe API de atualização/remoção de registros.
 *   Sobrescrever um ID existente é um no-op (retorna o registro original).
 * - Registros novos nunca alteram registros antigos; reruns criam um registro
 *   NOVO vinculado ao original via `rerunOf` + `configHash`.
 * - JSON corrompido não derruba o app nem descarta dados: o bruto vai para
 *   `STORAGE_KEYS.historyCorruptBackup` e o store volta vazio (explícito).
 * - Registros sem metadata obrigatória são marcados `legacy`/`incomplete`
 *   no load — nunca inventamos timestamp/versão.
 * - Retenção: últimos `MAX_HISTORY_RECORDS` (evicção dos mais antigos é
 *   documentada na UI; export permite arquivamento externo).
 * - Timestamps em UTC; a UI formata no fuso local.
 * - Nenhum campo de segredo é aceito por construção; a exportação ainda
 *   passa por uma redação defensiva de padrões de credencial.
 */
import type {
  HistoryCategory,
  HistoryEnvelope,
  HistoryMetadataQuality,
  HistoryQuery,
  HistoryQueryResult,
  HistoryRecord,
  HistoryStatus,
  HistorySummary,
  HistoryType,
} from '../types/history';
import type { DailySimulationStep } from '../types/quant';
import { STORAGE_KEYS } from './catalogStorage';
import { sha256Hex } from './dataset/sha256';
import { sanitizeCsvCell } from './security';

/** Versão da aplicação — testada contra package.json (tests/history.test.ts). */
export const APP_VERSION = '1.0.0';
export const HISTORY_SCHEMA_VERSION = 1;
export const MAX_HISTORY_RECORDS = 500;
export const DEFAULT_PAGE_SIZE = 25;

const TYPE_CATEGORIES: Record<HistoryType, HistoryCategory[]> = {
  mc_run: ['simulation'],
  daily_run: ['simulation', 'paper_session'],
  scenario_save: ['scenario'],
  scenario_delete: ['scenario'],
  dataset_import: ['dataset_import'],
  dataset_gate: ['audit'],
  config_change: ['audit'],
  export_event: ['audit'],
};

/** Tipos que representam execuções — elegíveis a vínculo rerun↔original. */
const RUN_TYPES: ReadonlySet<HistoryType> = new Set<HistoryType>(['mc_run', 'daily_run']);

export const HISTORY_TYPE_LABELS: Record<HistoryType, string> = {
  mc_run: 'Monte Carlo',
  daily_run: 'Simulação Diária / Sessão',
  scenario_save: 'Cenário salvo',
  scenario_delete: 'Cenário removido',
  dataset_import: 'Importação de dataset',
  dataset_gate: 'Gate de calibração',
  config_change: 'Mudança de configuração',
  export_event: 'Exportação',
};

export const HISTORY_CATEGORY_LABELS: Record<HistoryCategory, string> = {
  simulation: 'Simulações',
  paper_session: 'Paper Testing',
  scenario: 'Cenários',
  dataset_import: 'Dados',
  audit: 'Auditoria',
};

export function categoriesForType(type: HistoryType): HistoryCategory[] {
  return [...(TYPE_CATEGORIES[type] ?? [])];
}

// ---------------------------------------------------------------------------
// Storage (lazy — os testes injetam um localStorage em memória)
// ---------------------------------------------------------------------------

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null;
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deriveQuality(raw: Record<string, unknown>): HistoryMetadataQuality {
  const hasTimestamp = typeof raw.timestamp === 'string' && raw.timestamp.length > 0;
  const hasVersion = isRecordObject(raw.version);
  const hasSnapshot = isRecordObject(raw.snapshot);
  if (!hasTimestamp) return 'legacy';
  if (!hasVersion || !hasSnapshot) return 'incomplete';
  return 'complete';
}

interface LoadOutcome {
  records: HistoryRecord[];
  /** Registros brutos preservados quando ilegíveis (motivo + raw). */
  quarantined: unknown[];
}

/**
 * Lê o envelope; JSON inválido → backup do bruto + lista vazia.
 * Registros sem `id`/`type` utilizáveis → quarentena (preservados, fora da UI).
 */
function loadEnvelope(): LoadOutcome {
  const storage = getStorage();
  if (!storage) return { records: [], quarantined: [] };
  const raw = storage.getItem(STORAGE_KEYS.history);
  if (raw === null || raw.trim() === '') return { records: [], quarantined: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    quarantineRaw(storage, { reason: 'invalid_json', raw });
    return { records: [], quarantined: [] };
  }

  if (!isRecordObject(parsed) || !Array.isArray(parsed.records)) {
    quarantineRaw(storage, { reason: 'invalid_envelope', raw: parsed });
    return { records: [], quarantined: [] };
  }

  const records: HistoryRecord[] = [];
  const quarantined: unknown[] = [];
  for (const item of parsed.records) {
    if (!isRecordObject(item) || typeof item.id !== 'string' || typeof item.type !== 'string') {
      quarantined.push(item);
      continue;
    }
    const typeKnown = Object.prototype.hasOwnProperty.call(TYPE_CATEGORIES, item.type);
    const record: HistoryRecord = {
      id: item.id,
      // Tipo desconhecido é quarentenado acima; aqui o type é known.
      type: item.type as HistoryType,
      categories: Array.isArray(item.categories) && item.categories.length > 0
        ? (item.categories.filter((c): c is HistoryCategory =>
            typeof c === 'string' && Object.prototype.hasOwnProperty.call(HISTORY_CATEGORY_LABELS, c)))
        : categoriesForType(item.type as HistoryType),
      status: item.status === 'failed' || item.status === 'rejected'
        ? item.status
        : 'completed',
      version: isRecordObject(item.version)
        ? (item.version as unknown as HistoryRecord['version'])
        : { app: 'unknown', recordSchema: 0 },
      snapshot: isRecordObject(item.snapshot) ? item.snapshot : {},
      metadataQuality: deriveQuality(item),
    };
    if (typeof item.timestamp === 'string') record.timestamp = item.timestamp;
    if (typeof item.sourceRef === 'object' && item.sourceRef !== null) {
      record.sourceRef = item.sourceRef as HistoryRecord['sourceRef'];
    }
    if (Array.isArray(item.relatedIds)) {
      record.relatedIds = item.relatedIds.filter((v): v is string => typeof v === 'string');
    }
    if (typeof item.rerunOf === 'string') record.rerunOf = item.rerunOf;
    if (typeof item.configHash === 'string') record.configHash = item.configHash;
    // type desconhecido não chega aqui (quarentena); mas garante defesa.
    if (!typeKnown) {
      quarantined.push(item);
      continue;
    }
    records.push(deepFreeze(record));
  }

  if (quarantined.length > 0) {
    quarantineRaw(storage, { reason: 'invalid_records', records: quarantined });
  }
  return { records, quarantined };
}

function quarantineRaw(storage: Storage, payload: unknown): void {
  try {
    const existing = storage.getItem(STORAGE_KEYS.historyCorruptBackup);
    const list: unknown[] = existing
      ? (() => {
          try {
            const parsed = JSON.parse(existing);
            return Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            return [];
          }
        })()
      : [];
    list.push({ at: new Date().toISOString(), payload });
    storage.setItem(STORAGE_KEYS.historyCorruptBackup, JSON.stringify(list));
  } catch {
    // Backup best-effort: nunca derruba o load por falha de quota no backup.
  }
}

function persistEnvelope(records: HistoryRecord[]): void {
  const storage = getStorage();
  if (!storage) return;
  const envelope: HistoryEnvelope = { version: HISTORY_SCHEMA_VERSION, records };
  storage.setItem(STORAGE_KEYS.history, JSON.stringify(envelope));
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as object)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

export interface AppendHistoryInput {
  type: HistoryType;
  status: HistoryStatus;
  snapshot: Record<string, unknown>;
  /** ID explícito para idempotência (duplicata = no-op, sem sobrescrever). */
  id?: string;
  sourceRef?: HistoryRecord['sourceRef'];
  relatedIds?: string[];
  configHash?: string;
  /** Vínculo explícito a um registro original (rerun). */
  rerunOf?: string;
  /** UTC ISO-8601; default = agora. */
  timestamp?: string;
}

/** Gera um ID estável novo para um registro (ex.: session ID de uma sessão). */
export function newHistoryId(type: HistoryType): string {
  return `hist-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Append com falha isolada: erro de storage é logado (nunca silencioso) sem
 * derrubar a UI. Os testes usam `appendHistoryRecord` diretamente.
 */
export function safeAppendHistoryRecord(input: AppendHistoryInput): HistoryRecord | null {
  try {
    return appendHistoryRecord(input);
  } catch (error) {
    console.error('[history] falha ao persistir registro:', error);
    return null;
  }
}

/**
 * Acrescenta um registro imutável. Retorna o registro persistido (congelado).
 * Se `id` já existe, retorna o original SEM alterar nada (nunca sobrescreve).
 */
export function appendHistoryRecord(input: AppendHistoryInput): HistoryRecord {
  const storage = getStorage();
  if (!storage) {
    // Sem storage (ambiente sem localStorage): devolve o registro em memória
    // para a chamada não quebrar, mas sem persistir — nada é gravado em silêncio.
    throw new Error('localStorage indisponível — registro de histórico não persistido.');
  }
  const { records } = loadEnvelope();

  if (input.id && records.some((r) => r.id === input.id)) {
    return records.find((r) => r.id === input.id)!;
  }

  const timestamp = input.timestamp ?? new Date().toISOString();
  let rerunOf = input.rerunOf;
  if (!rerunOf && input.configHash && RUN_TYPES.has(input.type)) {
    // Rerun: mesmo tipo + mesma configHash → vincula ao registro ORIGINAL
    // (primeiro da cadeia). O registro NOVO é sempre criado (nunca reutiliza ID).
    const prior = records.find(
      (r) => r.type === input.type && r.configHash === input.configHash,
    );
    if (prior) rerunOf = prior.id;
  }

  const id = input.id ?? `hist-${input.type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record: HistoryRecord = deepFreeze({
    id,
    type: input.type,
    categories: categoriesForType(input.type),
    timestamp,
    status: input.status,
    version: { app: APP_VERSION, recordSchema: HISTORY_SCHEMA_VERSION },
    snapshot: deepFreeze({ ...input.snapshot }),
    metadataQuality: 'complete',
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
    ...(input.relatedIds && input.relatedIds.length > 0 ? { relatedIds: [...input.relatedIds] } : {}),
    ...(input.configHash ? { configHash: input.configHash } : {}),
    ...(rerunOf ? { rerunOf } : {}),
  } satisfies HistoryRecord);

  const next = [...records, record];
  const trimmed = next.length > MAX_HISTORY_RECORDS ? next.slice(next.length - MAX_HISTORY_RECORDS) : next;
  persistEnvelope(trimmed);
  return record;
}

/** Carrega todos os registros (derivando qualidade de metadata). */
export function loadHistory(): HistoryRecord[] {
  return loadEnvelope().records;
}

/** Hash estável da config de execução (base do vínculo de reruns). */
export function historyConfigHash(config: unknown): string {
  return sha256Hex(JSON.stringify(config));
}

// ---------------------------------------------------------------------------
// Consulta: busca + filtros + ordenação + paginação (puras, testáveis)
// ---------------------------------------------------------------------------

function snapshotField(snapshot: Record<string, unknown>, path: string[]): unknown {
  let cur: unknown = snapshot;
  for (const key of path) {
    if (!isRecordObject(cur)) return undefined;
    cur = cur[key];
  }
  return cur;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Resultado monetário do registro para ordenação/exibição (null quando não há). */
export function recordResultUsd(record: HistoryRecord): number | null {
  const s = record.snapshot;
  const candidates: Array<unknown> = [
    snapshotField(s, ['result', 'expectedNetUsd']),
    snapshotField(s, ['result', 'finalNetOutcomeUsd']),
    snapshotField(s, ['outputs', 'scenarioANet']),
  ];
  for (const c of candidates) {
    const n = asFiniteNumber(c);
    if (n !== null) return n;
  }
  return null;
}

/** Texto pesquisável: firm/plan/cenário/sessão/dataset/id. */
export function historySearchText(record: HistoryRecord): string {
  const s = record.snapshot;
  const parts: string[] = [record.id, HISTORY_TYPE_LABELS[record.type] ?? record.type];
  const pick = (...paths: Array<string[]>) => {
    for (const p of paths) {
      const v = snapshotField(s, p);
      if (typeof v === 'string') parts.push(v);
      else if (typeof v === 'number') parts.push(String(v));
    }
  };
  pick(['firmName'], ['firm'], ['plan'], ['planName'], ['scenarioName'],
    ['sessionId'], ['datasetName'], ['fileName'], ['kind'], ['name']);
  pick(['result', 'status'], ['result', 'lifecycleState']);
  if (record.sourceRef?.name) parts.push(record.sourceRef.name);
  if (record.sourceRef?.id) parts.push(record.sourceRef.id);
  if (record.rerunOf) parts.push(record.rerunOf);
  return parts.join(' ').toLowerCase();
}

export function queryHistory(records: HistoryRecord[], query: HistoryQuery = {}): HistoryQueryResult {
  const text = (query.text ?? '').trim().toLowerCase();
  const categories = query.categories && query.categories.length > 0 ? query.categories : null;
  const status = query.status && query.status !== 'all' ? query.status : null;
  const pageSize = Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE);
  const sort = query.sort ?? 'timestamp';
  const direction = query.direction ?? 'desc';

  let filtered = records.filter((record) => {
    if (text && !historySearchText(record).includes(text)) return false;
    if (categories && !categories.some((c) => record.categories.includes(c))) return false;
    if (status && record.status !== status) return false;
    if (query.dateFrom || query.dateTo) {
      const day = record.timestamp ? record.timestamp.slice(0, 10) : '';
      if (!day) return false; // legacy sem data fica fora de filtros de período
      if (query.dateFrom && day < query.dateFrom) return false;
      if (query.dateTo && day > query.dateTo) return false;
    }
    return true;
  });

  const sign = direction === 'asc' ? 1 : -1;
  filtered = [...filtered].sort((a, b) => {
    if (sort === 'result') {
      const ra = recordResultUsd(a);
      const rb = recordResultUsd(b);
      if (ra === null && rb === null) return 0;
      if (ra === null) return 1; // sem resultado sempre no fim
      if (rb === null) return -1;
      return (ra - rb) * sign;
    }
    const ta = a.timestamp ?? '';
    const tb = b.timestamp ?? '';
    if (ta === tb) return a.id < b.id ? -sign : a.id > b.id ? sign : 0;
    return (ta < tb ? -1 : 1) * sign;
  });

  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(0, query.page ?? 0), pageCount - 1);
  const items = filtered.slice(page * pageSize, page * pageSize + pageSize);
  return { items, total, page, pageSize, pageCount };
}

/** Indicadores resumidos (§4). */
export function summarizeHistory(records: HistoryRecord[]): HistorySummary {
  let totalSimulations = 0;
  let totalSessions = 0;
  let profitableCount = 0;
  let unprofitableCount = 0;
  let failedCount = 0;
  let datasetsImported = 0;
  const nets: number[] = [];
  for (const record of records) {
    if (record.status !== 'completed') failedCount += 1;
    if (record.type === 'mc_run') totalSimulations += 1;
    if (record.type === 'daily_run') {
      totalSimulations += 1;
      totalSessions += 1;
    }
    if (record.type === 'dataset_import') datasetsImported += 1;
    const net = recordResultUsd(record);
    if (net !== null && (record.type === 'mc_run' || record.type === 'daily_run')) {
      nets.push(net);
      if (net > 0) profitableCount += 1;
      else if (net < 0) unprofitableCount += 1;
    }
  }
  return {
    totalRecords: records.length,
    totalSimulations,
    totalSessions,
    profitableCount,
    unprofitableCount,
    avgNetUsd: nets.length > 0 ? nets.reduce((a, b) => a + b, 0) / nets.length : null,
    datasetsImported,
    failedCount,
  };
}

// ---------------------------------------------------------------------------
// Séries do paper testing (P&L, max drawdown) — derivadas dos passos gravados
// ---------------------------------------------------------------------------

export interface CompactDailyStep {
  d: number; // dayIndex
  p: string; // phase
  s: string; // lifecycleState
  mesa: number; // netMesaPnlUsd (dia)
  bday: number; // brokerDailyPnlUsd (dia)
  bcum: number; // brokerCumulativePnlUsd
  dd: number; // drawdownRemainingUsd
}

/** Compacta os passos diários para o snapshot (série de P&L sem objetos grandes). */
export function compactDailySteps(steps: DailySimulationStep[]): CompactDailyStep[] {
  return steps.map((step) => ({
    d: step.dayIndex,
    p: step.phase,
    s: step.lifecycleState,
    mesa: step.netMesaPnlUsd,
    bday: step.brokerDailyPnlUsd,
    bcum: step.brokerCumulativePnlUsd,
    dd: step.drawdownRemainingUsd,
  }));
}

/** Max drawdown (USD, valor ≥ 0) sobre a série combinada mesa+hedge. */
export function computeMaxDrawdownUsd(steps: CompactDailyStep[]): number {
  let cum = 0;
  let peak = 0;
  let maxDd = 0;
  for (const step of steps) {
    cum += step.mesa + step.bday;
    if (cum > peak) peak = cum;
    const dd = peak - cum;
    if (dd > maxDd) maxDd = dd;
  }
  return maxDd;
}

// ---------------------------------------------------------------------------
// Exportação (CSV/JSON) — sem segredos, com neutralização de fórmulas
// ---------------------------------------------------------------------------

const SECRET_KEY_REGEX = /(api[_-]?key|secret|token|password|credential|private[_-]?key|authorization)/i;
const SECRET_VALUE_REGEX = /\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|glpat-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{16,})\b/;

/** Redação defensiva: chaves sensíveis e valores com formato de credencial. */
export function redactSecretsDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return SECRET_VALUE_REGEX.test(value) ? ('[REDACTED]' as unknown as T) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecretsDeep(item)) as unknown as T;
  }
  if (isRecordObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (SECRET_KEY_REGEX.test(key)) {
        out[key] = val === null || val === undefined ? val : '[REDACTED]';
      } else {
        out[key] = redactSecretsDeep(val);
      }
    }
    return out as T;
  }
  return value;
}

function csvRow(cells: Array<string | number | boolean | null | undefined>): string {
  return cells.map((c) => sanitizeCsvCell(c)).join(',');
}

/** CSV tabular dos registros (uma linha por registro, campos-chave). */
export function buildHistoryCsv(records: HistoryRecord[]): string {
  const header = [
    'id', 'type', 'categories', 'timestampUtc', 'status', 'metadataQuality',
    'firm', 'plan', 'sessionId', 'dataset', 'fingerprint', 'resultUsd', 'rerunOf', 'appVersion',
  ];
  const lines = [csvRow(header)];
  for (const record of records) {
    const s = record.snapshot;
    const str = (path: string[]) => {
      const v = snapshotField(s, path);
      return typeof v === 'string' ? v : typeof v === 'number' ? v : null;
    };
    lines.push(
      csvRow([
        record.id,
        record.type,
        record.categories.join('|'),
        record.timestamp ?? '',
        record.status,
        record.metadataQuality ?? '',
        str(['firmName']) ?? str(['firm']) ?? '',
        str(['plan']) ?? str(['planName']) ?? '',
        str(['sessionId']) ?? record.id,
        str(['datasetName']) ?? str(['fileName']) ?? '',
        str(['fingerprint']) ?? '',
        recordResultUsd(record),
        record.rerunOf ?? '',
        record.version.app,
      ]),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** JSON completo dos registros (com redação defensiva de segredos). */
export function buildHistoryJson(records: HistoryRecord[], exportedAt = new Date().toISOString()): string {
  const payload = redactSecretsDeep({
    format: 'propquant-history',
    version: HISTORY_SCHEMA_VERSION,
    exportedAt,
    appVersion: APP_VERSION,
    records,
  });
  return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// Comparação de cenários (versões) — diff de snapshots achatados
// ---------------------------------------------------------------------------

export interface SnapshotDiffEntry {
  path: string;
  a: string | null;
  b: string | null;
}

function flattenSnapshot(value: unknown, prefix: string, out: Map<string, string>): void {
  if (isRecordObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      flattenSnapshot(v, prefix ? `${prefix}.${k}` : k, out);
    }
    return;
  }
  if (Array.isArray(value)) {
    out.set(prefix, JSON.stringify(value));
    return;
  }
  out.set(prefix, value === undefined ? '—' : String(value));
}

/** Diferenças folha entre dois snapshots (comparação entre versões de cenário). */
export function diffHistorySnapshots(a: Record<string, unknown>, b: Record<string, unknown>): SnapshotDiffEntry[] {
  const mapA = new Map<string, string>();
  const mapB = new Map<string, string>();
  flattenSnapshot(a, '', mapA);
  flattenSnapshot(b, '', mapB);
  const keys = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
  const diffs: SnapshotDiffEntry[] = [];
  for (const key of keys) {
    const va = mapA.get(key) ?? null;
    const vb = mapB.get(key) ?? null;
    if (va !== vb) diffs.push({ path: key, a: va, b: vb });
  }
  return diffs;
}
