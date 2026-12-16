/**
 * Histórico (aba History) — modelo de registros.
 *
 * Princípios (§3 Integridade):
 * - Registros IMUTÁVEIS: o store só acrescenta (append-only). Nunca atualiza
 *   nem remove registros existentes — novos resultados nunca sobrescrevem
 *   resultados antigos.
 * - Timestamps em UTC (ISO-8601); a UI formata no fuso local do usuário.
 * - Metadata ausente é MARCADA (`legacy`/`incomplete`), nunca inventada.
 * - Nenhum campo de segredo/credencial neste modelo — snapshots contêm apenas
 *   configuração operacional e resultados.
 */

/** Tipo primário do registro (define a linha do armazenamento). */
export type HistoryType =
  | 'mc_run'
  | 'daily_run'
  | 'scenario_save'
  | 'scenario_delete'
  | 'dataset_import'
  | 'dataset_gate'
  | 'config_change'
  | 'export_event';

/**
 * Facetas de categoria usadas pelos filtros da UI. Um mesmo registro pode
 * pertencer a mais de uma categoria (ex.: `daily_run` é Simulação E Sessão
 * de Paper Testing — os dois requisitos A e B descrevem a mesma execução).
 */
export type HistoryCategory =
  | 'simulation'
  | 'paper_session'
  | 'scenario'
  | 'dataset_import'
  | 'audit';

/** Estado operacional do registro — falhas ficam explícitas, nunca 'completed'. */
export type HistoryStatus = 'completed' | 'failed' | 'rejected';

export interface HistoryRecordVersion {
  /** Versão da aplicação no momento da captura (constante + teste de paridade). */
  app: string;
  /** Versão do motor quant no momento da captução (EXECUÇÕES). */
  engine?: string;
  /** Schema deste envelope de registro (migração retrocompatível). */
  recordSchema: number;
}

export interface HistorySourceRef {
  kind: 'scenario' | 'dataset' | 'firm' | 'simulation';
  id: string;
  name?: string;
}

/** Qualidade de metadata derivada no load (não fabricada). */
export type HistoryMetadataQuality = 'complete' | 'incomplete' | 'legacy';

export interface HistoryRecord {
  id: string;
  type: HistoryType;
  categories: HistoryCategory[];
  /** UTC ISO-8601. Ausente apenas em registros legacy corrompidos/incompletos. */
  timestamp?: string;
  status: HistoryStatus;
  sourceRef?: HistorySourceRef;
  version: HistoryRecordVersion;
  /** Snapshot imutável de config + resultado da execução/evento. */
  snapshot: Record<string, unknown>;
  /** IDs relacionados (ex.: datasetId, scenarioId, gate record). */
  relatedIds?: string[];
  /** Se nova execução com mesma configHash: aponta para o registro original. */
  rerunOf?: string;
  /** Hash estável da config de execução — base do vínculo rerun↔original. */
  configHash?: string;
  /** Derivado no load. 'complete' quando toda a metadata obrigatória existe. */
  metadataQuality?: HistoryMetadataQuality;
}

/** Envelope versionado persistido no localStorage (uma única chave). */
export interface HistoryEnvelope {
  version: number;
  records: HistoryRecord[];
}

export interface HistoryQuery {
  text?: string;
  categories?: HistoryCategory[];
  status?: HistoryStatus | 'all';
  dateFrom?: string; // 'YYYY-MM-DD' (local, comparação por dia UTC aproximada)
  dateTo?: string;
  sort?: 'timestamp' | 'result';
  direction?: 'asc' | 'desc';
  page?: number; // 0-based
  pageSize?: number;
}

export interface HistoryQueryResult {
  items: HistoryRecord[];
  total: number; // total após filtros (antes da página)
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface HistorySummary {
  totalRecords: number;
  totalSimulations: number;
  totalSessions: number;
  profitableCount: number;
  unprofitableCount: number;
  avgNetUsd: number | null;
  datasetsImported: number;
  failedCount: number;
}
