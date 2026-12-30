/**
 * Histórico (aba History) — store append-only + consulta + exportação.
 *
 * Persistência: REUSA o mecanismo existente do app (localStorage versionado,
 * mesmo padrão de `STORAGE_KEYS` em catalogStorage.ts). Sem banco de dados.
 *
 * O que ESTA camada garante (§3/§6) e o que NÃO garante (H4):
 * - Append-only pela interface normal da aplicação: não existe API de
 *   atualização/remoção. Sobrescrever um ID existente é um no-op.
 * - Registros novos nunca alteram registros antigos; reruns criam registro
 *   NOVO vinculado ao original via `rerunOf` + `configHash`.
 * - Storage = localStorage do navegador: NÃO é criptograficamente à prova de
 *   adulteração; quem tiver acesso ao browser pode editar/excluir os dados;
 *   NÃO sincroniza entre dispositivos; limite ativo de `MAX_HISTORY_RECORDS`
 *   (evicção dos mais antigos). Exporte CSV/JSON periodicamente. Ver
 *   `HISTORY_INTEGRITY_NOTICE` (exibido na UI).
 * - Compatibilidade de schema validada EXPLICITAMENTE (H3): envelope em
 *   versão desconhecida não é interpretado como v1, não é sobrescrito, não
 *   sofre downgrade — a gravação FALHA explicitamente e a UI avisa; a
 *   recuperação é sempre explícita, nunca automática.
 * - JSON corrompido: bruto preservado em `STORAGE_KEYS.historyCorruptBackup`
 *   + issue `malformed` reportado (nada é descartado em silêncio).
 * - Registros sem metadata obrigatória são marcados `legacy`/`incomplete`
 *   no load — nunca inventamos timestamp/versão/fonte.
 * - Classificação de `daily_run` pela FONTE preservada no snapshot (H1):
 *   gerados → `simulation`; apenas sessão manual explícita → `paper_session`;
 *   sem fonte → SEM categoria (unknown), nunca reclassificado.
 * - Timestamps em UTC; filtro de período usa o calendário LOCAL (H2), a
 *   mesma semântica da data exibida na UI.
 * - Nenhum campo de segredo é aceito por construção; a exportação ainda
 *   passa por uma redação defensiva de padrões de credencial.
 */
import type {
  DailyRunSource,
  HistoryCategory,
  HistoryEnvelope,
  HistoryMetadataQuality,
  HistoryQuery,
  HistoryQueryResult,
  HistoryRecord,
  HistoryStatus,
  HistoryStorageIssue,
  HistorySummary,
  HistoryType,
} from '../types/history';
import type { DailySimulationStep } from '../types/quant';
import { STORAGE_KEYS } from './catalogStorage';
import { sha256Hex } from './dataset/sha256';
import { PAYOUT_CASH_DISCLOSURE, payoutCashFromRecord } from './payoutCash';
import { sanitizeCsvCell } from './security';
import { firmIdFromName, hedgingStatusByFirmName } from '../data/firmPolicies';
import { rateEconomicViability, rateHedging } from '../data/firmRatings';

/** Versão da aplicação — testada contra package.json (tests/history.test.ts). */
export const APP_VERSION = '1.0.0';
export const HISTORY_SCHEMA_VERSION = 1;
export const MAX_HISTORY_RECORDS = 500;
export const DEFAULT_PAGE_SIZE = 25;

const TYPE_CATEGORIES: Record<HistoryType, HistoryCategory[]> = {
  mc_run: ['simulation'],
  // H1: `daily_run` é classificado pela FONTE no snapshot (categoriesForRecord),
  // nunca pelo tipo — ver `resolveDailyRunSource`.
  daily_run: [],
  scenario_save: ['scenario'],
  scenario_delete: ['scenario'],
  dataset_import: ['dataset_import'],
  dataset_gate: ['audit'],
  config_change: ['audit'],
  export_event: ['audit'],
};

/** Vocabulário legado de `snapshot.kind` (primeira versão da aba History). */
const KIND_TO_SOURCE: Record<string, DailyRunSource> = {
  random: 'random_simulation',
  approval: 'approval_preset',
  stopout: 'stopout_preset',
  manual: 'manual_paper_session',
};

const DAILY_RUN_SOURCES: ReadonlySet<string> = new Set<string>([
  'random_simulation',
  'approval_preset',
  'stopout_preset',
  'manual_paper_session',
]);

/**
 * Resolve a FONTE explícita de um `daily_run` (H1): prefere `snapshot.source`
 * (vocabulário novo), mapeia `snapshot.kind` (vocabulário legado — a
 * classificação original preservada no registro) e retorna `null` quando
 * não há metadata suficiente (NUNCA adivinha).
 */
export function resolveDailyRunSource(snapshot: Record<string, unknown>): DailyRunSource | null {
  const source = snapshot.source;
  if (typeof source === 'string' && DAILY_RUN_SOURCES.has(source)) {
    return source as DailyRunSource;
  }
  const kind = snapshot.kind;
  if (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(KIND_TO_SOURCE, kind)) {
    return KIND_TO_SOURCE[kind];
  }
  return null;
}

/** Mapeia o `kind` legado gravado pelo App para o vocabulário de fonte. */
export function dailyRunSourceFromKind(
  kind: 'random' | 'approval' | 'stopout' | 'manual',
): DailyRunSource {
  return KIND_TO_SOURCE[kind];
}

/**
 * Categorias do registro. Para `daily_run` dependem da fonte (H1):
 * gerados (random/approval/stopout) → somente `simulation`; manual → somente
 * `paper_session`; sem fonte → `[]` (unknown — permanece sem categoria).
 */
export function categoriesForRecord(
  type: HistoryType,
  snapshot: Record<string, unknown>,
): HistoryCategory[] {
  if (type !== 'daily_run') return categoriesForType(type);
  const source = resolveDailyRunSource(snapshot);
  if (!source) return [];
  return source === 'manual_paper_session' ? ['paper_session'] : ['simulation'];
}

/**
 * Snapshot de EXECUÇÃO de uma sessão de paper testing local (H1 req. 7):
 * nenhum campo implica que uma corretora executou ou verificou os trades.
 */
export const LOCAL_PAPER_EXECUTION = {
  mode: 'local_paper',
  brokerExecuted: false,
  brokerVerified: false,
} as const;

/**
 * Aviso de integridade exibido na UI (H4) — limitações reais do storage,
 * sem alegação de auditoria regulatória nem imutabilidade criptográfica.
 */
export const HISTORY_INTEGRITY_NOTICE =
  'Armazenamento local (localStorage deste navegador) · append-only pela interface normal da aplicação · ' +
  'NÃO é criptograficamente à prova de adulteração — quem tiver acesso ao navegador pode modificar ou excluir os dados manualmente · ' +
  'o histórico NÃO sincroniza entre dispositivos · limite ativo de 500 registros (os mais antigos são removidos pela política de retenção) · ' +
  'exporte CSV/JSON periodicamente para arquivo externo. Não constitui auditoria de nível regulatório.';

/** Frase exibida no detalhe de uma sessão de paper testing (H1 req. 7). */
export const PAPER_SESSION_NOTICE =
  'Sessão de paper testing registrada localmente — nenhum trade foi executado ou verificado por corretora.';

/** Disclaimer do detalhe: apenas para registros classificados como paper session. */
export function dailyRunDisclaimer(record: HistoryRecord): string | null {
  return record.categories.includes('paper_session') ? PAPER_SESSION_NOTICE : null;
}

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
  simulation: 'Simulações geradas',
  paper_session: 'Paper Testing (manual)',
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
  // H1: daily_run sem fonte resolvível = metadata insuficiente → legacy.
  // A classificação fica UNKNOWN (sem categoria); nunca é reclassificada.
  if (
    raw.type === 'daily_run' &&
    isRecordObject(raw.snapshot) &&
    resolveDailyRunSource(raw.snapshot) === null
  ) {
    return 'legacy';
  }
  return 'complete';
}

interface LoadOutcome {
  records: HistoryRecord[];
  /** Registros brutos preservados quando ilegíveis (motivo + raw). */
  quarantined: unknown[];
  /** Problema de compatibilidade/leitura do envelope (H3), se houver. */
  issue: HistoryStorageIssue | null;
  /** Campos desconhecidos do envelope v1 (preservados no próximo append). */
  extras: Record<string, unknown>;
}

function emptyOutcome(): LoadOutcome {
  return { records: [], quarantined: [], issue: null, extras: {} };
}

/**
 * Lê o envelope com validação EXPLÍCITA de versão (H3):
 * - v1 → carrega normalmente (retrocompatível), preservando campos
 *   desconhecidos de envelope e registros.
 * - versão desconhecida (ex.: 999) → NÃO interpreta como v1, NÃO escreve
 *   nada, NÃO faz downgrade: retorna `issue: unsupported_version` e o bruto
 *   permanece intacto na chave original (recuperação só explícita).
 * - envelope malformado → backup do bruto + `issue: malformed` (reportado;
 *   nunca descartado em silêncio).
 * Registros sem `id`/`type` utilizáveis → quarentena (preservados, fora da UI).
 */
function loadEnvelope(): LoadOutcome {
  const storage = getStorage();
  if (!storage) return emptyOutcome();
  const raw = storage.getItem(STORAGE_KEYS.history);
  if (raw === null || raw.trim() === '') return emptyOutcome();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    quarantineRaw(storage, { reason: 'invalid_json', raw });
    return {
      ...emptyOutcome(),
      issue: {
        kind: 'malformed',
        reason: 'invalid_json',
        message: `Não foi possível ler o histórico (JSON inválido). O conteúdo original foi preservado em ${STORAGE_KEYS.historyCorruptBackup}.`,
      },
    };
  }

  if (!isRecordObject(parsed)) {
    quarantineRaw(storage, { reason: 'invalid_envelope', raw: parsed });
    return {
      ...emptyOutcome(),
      issue: {
        kind: 'malformed',
        reason: 'invalid_envelope',
        message: `Envelope do histórico em formato inválido. O conteúdo original foi preservado em ${STORAGE_KEYS.historyCorruptBackup}.`,
      },
    };
  }

  // H3 — validação de versão ANTES de interpretar qualquer registro.
  if (parsed.version !== HISTORY_SCHEMA_VERSION) {
    return {
      ...emptyOutcome(),
      issue: {
        kind: 'unsupported_version',
        version: parsed.version ?? null,
        message:
          `Armazenamento do Histórico em versão não suportada (v${String(parsed.version ?? 'ausente')}). ` +
          'Os dados originais foram preservados e não serão modificados nem sobrescritos por esta versão do app. ' +
          'Gravações estão bloqueadas até a compatibilidade ser resolvida (recuperação explícita).',
      },
    };
  }

  if (!Array.isArray(parsed.records)) {
    quarantineRaw(storage, { reason: 'invalid_envelope', raw: parsed });
    return {
      ...emptyOutcome(),
      issue: {
        kind: 'malformed',
        reason: 'invalid_envelope',
        message: `Envelope do histórico sem lista de registros. O conteúdo original foi preservado em ${STORAGE_KEYS.historyCorruptBackup}.`,
      },
    };
  }

  // Campos desconhecidos do envelope v1 → preservados no próximo append.
  const extras: Record<string, unknown> = { ...parsed };
  delete extras.version;
  delete extras.records;

  const records: HistoryRecord[] = [];
  const quarantined: unknown[] = [];
  for (const item of parsed.records) {
    if (!isRecordObject(item) || typeof item.id !== 'string' || typeof item.type !== 'string') {
      quarantined.push(item);
      continue;
    }
    const typeKnown = Object.prototype.hasOwnProperty.call(TYPE_CATEGORIES, item.type);
    const snapshot = isRecordObject(item.snapshot) ? item.snapshot : {};
    // `...item` preserva campos desconhecidos do registro (metadata futura
    // não é descartada no ciclo load→append). Os campos conhecidos são
    // normalizados abaixo; `daily_run` sempre recomputa categorias pela fonte
    // (as categorias armazenadas da primeira versão eram o defeito do H1).
    const record: HistoryRecord = {
      ...item,
      id: item.id,
      type: item.type as HistoryType,
      categories:
        item.type === 'daily_run'
          ? categoriesForRecord('daily_run', snapshot)
          : Array.isArray(item.categories) && item.categories.length > 0
            ? (item.categories.filter((c): c is HistoryCategory =>
                typeof c === 'string' && Object.prototype.hasOwnProperty.call(HISTORY_CATEGORY_LABELS, c)))
            : categoriesForType(item.type as HistoryType),
      status: item.status === 'failed' || item.status === 'rejected'
        ? item.status
        : 'completed',
      version: isRecordObject(item.version)
        ? (item.version as unknown as HistoryRecord['version'])
        : { app: 'unknown', recordSchema: 0 },
      snapshot,
      metadataQuality: deriveQuality(item),
    } as HistoryRecord;
    if (typeof item.timestamp === 'string') record.timestamp = item.timestamp;
    else delete record.timestamp;
    if (typeof item.sourceRef === 'object' && item.sourceRef !== null) {
      record.sourceRef = item.sourceRef as HistoryRecord['sourceRef'];
    } else delete record.sourceRef;
    if (Array.isArray(item.relatedIds)) {
      record.relatedIds = item.relatedIds.filter((v): v is string => typeof v === 'string');
    } else delete record.relatedIds;
    if (typeof item.rerunOf === 'string') record.rerunOf = item.rerunOf;
    else delete record.rerunOf;
    if (typeof item.configHash === 'string') record.configHash = item.configHash;
    else delete record.configHash;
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
  return { records, quarantined, issue: null, extras };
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

function persistEnvelope(records: HistoryRecord[], extras: Record<string, unknown> = {}): void {
  const storage = getStorage();
  if (!storage) return;
  // `extras` preserva campos desconhecidos do envelope v1 existente; os
  // campos canônicos são sempre regravados por cima (sem downgrade possível).
  const envelope: HistoryEnvelope & Record<string, unknown> = {
    ...extras,
    version: HISTORY_SCHEMA_VERSION,
    records,
  };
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
  const { records, issue, extras } = loadEnvelope();
  if (issue && issue.kind === 'unsupported_version') {
    // H3 — escrita FALHA explicitamente em versão desconhecida: nada é
    // persistido, o bruto original permanece intacto, sem downgrade.
    throw new Error(issue.message);
  }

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
    // H1: classificação pela fonte preservada no snapshot (daily_run) ou
    // pelo tipo (demais).
    categories: categoriesForRecord(input.type, input.snapshot),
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
  persistEnvelope(trimmed, extras);
  return record;
}

/** Carrega todos os registros (derivando qualidade de metadata). */
export function loadHistory(): HistoryRecord[] {
  return loadEnvelope().records;
}

/**
 * Registros + problema de compatibilidade do armazenamento (H3). A UI usa
 * isto para expor o aviso de versão desconhecida / envelope malformado.
 */
export function loadHistoryStatus(): { records: HistoryRecord[]; issue: HistoryStorageIssue | null } {
  const { records, issue } = loadEnvelope();
  return { records, issue };
}

/** Hash estável da config de execução (base do vínculo de reruns). */
export function historyConfigHash(config: unknown): string {
  return sha256Hex(JSON.stringify(config));
}

// ---------------------------------------------------------------------------
// Dia de calendário LOCAL (H2) — mesma semântica timezone da UI
// ---------------------------------------------------------------------------

/**
 * Converte um timestamp ISO-8601 UTC para o dia de calendário `YYYY-MM-DD`
 * do fuso LOCAL (mesma semântica da data exibida na UI). Os timestamps do
 * storage NÃO são migrados — só a leitura para filtragem muda.
 *
 * @param tzOffsetMinutes minutos a leste do UTC (ex.: -180 = UTC-3).
 *   Default = fuso corrente do runtime (calculado por data, respeita DST).
 * @returns `null` para timestamps ausentes/inválidos (o filtrador trata com
 *   segurança: o registro é excluído de qualquer range com filtro de data).
 */
export function localCalendarDay(iso: string, tzOffsetMinutes?: number): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const east = tzOffsetMinutes ?? -new Date(t).getTimezoneOffset();
  const shifted = new Date(t + east * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

/** Custo de entrada histórico sem transformar taxa ausente em custo zero. */
function historicalEntryCostUsd(snapshot: Record<string, unknown>): number | null {
  const parse = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const evaluationFee = parse(snapshotField(snapshot, ['evaluationFeeUsd']));
  const activationFee = parse(snapshotField(snapshot, ['activationFeeUsd']));
  return evaluationFee === null || activationFee === null ? null : evaluationFee + activationFee;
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
    ['sessionId'], ['datasetName'], ['fileName'], ['kind'], ['source'], ['name']);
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
      // H2: converte para o dia de calendário LOCAL (mesma semântica da data
      // exibida na UI); timestamps inválidos/ausentes ficam fora do range.
      const day = record.timestamp ? localCalendarDay(record.timestamp, query.tzOffsetMinutes) : null;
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
      // H1: classificação EXCLUSIVA pela fonte — gerado soma em
      // "simulações"; manual soma em "sessões (paper)"; unknown (sem
      // categoria) não soma em nenhum (nunca reclassificado).
      if (record.categories.includes('simulation')) totalSimulations += 1;
      else if (record.categories.includes('paper_session')) totalSessions += 1;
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
    'hedgeStatus', 'economicViability', 'contractualCompatibility', 'executionEligibility',
    'payoutCashScope', 'grossAccountDebitUsd', 'netPayoutReceiptUsd', 'externalCashNetUsd',
    'endingTradingEquityUsd', 'payoutCashDisclosure', 'ruleCaveats',
  ];
  const lines = [csvRow(header)];
  for (const record of records) {
    const s = record.snapshot;
    const str = (path: string[]) => {
      const v = snapshotField(s, path);
      return typeof v === 'string' ? v : typeof v === 'number' ? v : null;
    };
    const firm = str(['firmName']) ?? str(['firm']);
    const cash = payoutCashFromRecord(record);
    lines.push(
      csvRow([
        record.id,
        record.type,
        record.categories.join('|'),
        record.timestamp ?? '',
        record.status,
        record.metadataQuality ?? '',
        firm ?? '',
        str(['plan']) ?? str(['planName']) ?? '',
        str(['sessionId']) ?? record.id,
        str(['datasetName']) ?? str(['fileName']) ?? '',
        str(['fingerprint']) ?? '',
        recordResultUsd(record),
        record.rerunOf ?? '',
        record.version.app,
        ...(firm
          ? [
              hedgingStatusByFirmName(firm),
              typeof snapshotField(s, ['ratings', 'economic']) === 'string'
                ? snapshotField(s, ['ratings', 'economic']) as string
                : rateEconomicViability(
                    historicalEntryCostUsd(s),
                    Number(snapshotField(s, ['drawdownUsd']) ?? 0),
                  ).economic,
              rateHedging(firmIdFromName(String(firm))).contractual,
              rateHedging(firmIdFromName(String(firm))).execution,
            ]
          : ['', '', '', '']),
        ...(cash
          ? [
              cash.scope, cash.grossAccountDebitUsd, cash.netPayoutReceiptUsd,
              cash.externalCashNetUsd, cash.endingTradingEquityUsd, PAYOUT_CASH_DISCLOSURE,
            ]
          : ['', '', '', '', '', '']),
        str(['ruleCaveats']) ?? '',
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
    payoutCashDisclosure: PAYOUT_CASH_DISCLOSURE,
    records: records.map((record) =>
      typeof record.snapshot.firmName === 'string'
        ? {
            ...record,
            ...rateEconomicViability(
              historicalEntryCostUsd(record.snapshot),
              Number(record.snapshot.drawdownUsd ?? 0),
            ),
            ...rateHedging(firmIdFromName(record.snapshot.firmName)),
          }
        : record,
    ),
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
