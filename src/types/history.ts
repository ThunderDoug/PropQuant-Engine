/**
 * Histórico (aba History) — modelo de registros.
 *
 * Princípios (§3 Integridade):
 * - Append-only pela INTERFACE da aplicação: o store só acrescenta. Nunca
 *   atualiza nem remove registros existentes — novos resultados nunca
 *   sobrescrevem resultados antigos. ATENÇÃO: isso NÃO é garantia
 *   criptográfica de auditoria — o storage é o localStorage do navegador,
 *   editável/excluível por quem tiver acesso ao browser, e não sincroniza
 *   entre dispositivos. Ver `HISTORY_INTEGRITY_NOTICE` em utils/history.ts.
 * - Timestamps em UTC (ISO-8601); a UI formata no fuso local do usuário e o
 *   filtro de período usa o MESMO calendário local (localCalendarDay).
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
 * pertencer a mais de uma categoria, MAS `daily_run` é classificado por SUA
 * FONTE (H1): trajetórias geradas (random/approval/stopout) são somente
 * `simulation`; apenas uma sessão salva explicitamente pelo usuário é
 * `paper_session`. Registros sem fonte resolvível ficam SEM categoria
 * (unknown) — nunca são reclassificados silenciosamente.
 */
export type HistoryCategory =
  | 'simulation'
  | 'paper_session'
  | 'scenario'
  | 'dataset_import'
  | 'audit';

/**
 * Fonte explícita de um `daily_run` (H1). Classificação gravada no snapshot
 * no momento da captura e preservada no registro imutável.
 * - `*_simulation`/`*_preset` = execuções GERADAS pelo app (simulações).
 * - `manual_paper_session` = sessão de paper testing salva explicitamente
 *   pelo usuário (local; NUNCA implica execução/verificação por corretora).
 */
export type DailyRunSource =
  | 'random_simulation'
  | 'approval_preset'
  | 'stopout_preset'
  | 'manual_paper_session';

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
  /** 'YYYY-MM-DD' no CALENDÁRIO LOCAL (mesma semântica da data exibida). */
  dateFrom?: string;
  dateTo?: string;
  sort?: 'timestamp' | 'result';
  direction?: 'asc' | 'desc';
  page?: number; // 0-based
  pageSize?: number;
  /**
   * Offset local em minutos a leste do UTC (ex.: -180 = UTC-3). Quando
   * ausente, usa o fuso do runtime — o mesmo da exibição (H2). Testes
   * injetam offsets explícitos para serem determinísticos (sem depender do
   * timezone da máquina).
   */
  tzOffsetMinutes?: number;
}

/**
 * Problema de compatibilidade do armazenamento (H3). Exposto na UI do
 * Histórico; NUNCA resolvido automaticamente.
 */
export type HistoryStorageIssue =
  | {
      kind: 'unsupported_version';
      /** Versão declarada no envelope (null = ausente). */
      version: unknown;
      message: string;
    }
  | {
      kind: 'malformed';
      reason: 'invalid_json' | 'invalid_envelope';
      message: string;
    };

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
