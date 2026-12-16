/**
 * R6 · Esquema canônico account-day para importação de dados de contas funded.
 *
 * Regras de contrato:
 * - `null` = observação AUSENTE; `0` = zero observado (nunca confundir).
 * - Nenhum campo genuinamente indisponível é obrigatório; o mínimo para
 *   análise de calibração é (accountId, date, dailyNetPnlUsd) — linhas sem
 *   o mínimo são marcadas `manual_review`, nunca descartadas em silêncio.
 * - Identificadores são tratados como pseudônimos (privacidade R6 §A.5).
 */

/** Classificação de evidência da fonte (R3–R5 preservados). */
export type DatasetSourceClass =
  | 'official'
  | 'independently_verified'
  | 'user_provided'
  | 'secondary_research'
  | 'synthetic_test';

/** Status de validação por linha e por conjunto. */
export type ValidationStatus = 'valid' | 'valid_warnings' | 'invalid' | 'manual_review';

export type IssueSeverity = 'error' | 'warning' | 'review';

export interface ValidationIssue {
  /** Código estável (testável) — ex.: DUPLICATE_ACCOUNT_DAY. */
  code: string;
  severity: IssueSeverity;
  message: string;
  /** Linha 1-based no arquivo de origem (quando aplicável). */
  row?: number;
  accountId?: string;
  date?: string;
}

/** Uma linha normalizada do painel conta-dia. */
export interface AccountDayRecord {
  accountId: string;
  firmId: string | null;
  planId: string | null;
  /** Estágio/phase da conta (ex.: 'evaluation' | 'funded'). */
  stage: string | null;
  /** Data de observação normalizada para ISO YYYY-MM-DD (calendário, sem tz). */
  date: string;
  startBalanceUsd: number | null;
  endBalanceUsd: number | null;
  /** P&L líquido realizado do dia. null = ausente; 0 = zero observado. */
  dailyNetPnlUsd: number | null;
  dailyFloatingPnlUsd: number | null;
  feesUsd: number | null;
  commissionsUsd: number | null;
  executionCostsUsd: number | null;
  tradeCount: number | null;
  /** true/false/null(ausente) — distingue "sem breach" de "não informado". */
  breach: boolean | null;
  accountStatus: string | null;
  payoutEvent: boolean | null;
  payoutAmountUsd: number | null;
  resetEvent: boolean | null;
  resetCostUsd: number | null;
  source: string | null;
}

export interface DatasetMeta {
  /** Nome/identificador do dataset informado pelo usuário. */
  name: string;
  version: string;
  sourceClass: DatasetSourceClass;
  /** Declaração de metodologia de coleta (obrigatória p/ gate de calibração). */
  methodologyNotes: string | null;
  /** URL/documento oficial da fonte, quando existir. */
  sourceUrl: string | null;
}

export interface ParsedDataset {
  meta: DatasetMeta;
  records: AccountDayRecord[];
  /** Contagem de linhas brutas lidas (inclui duplicatas — nunca descartadas). */
  rawRowCount: number;
}

export interface DatasetValidationResult {
  status: ValidationStatus;
  issues: ValidationIssue[];
  /** Status por linha alinhado a `records` (mesma ordem). */
  rowStatuses: ValidationStatus[];
  counts: {
    errors: number;
    warnings: number;
    reviews: number;
    validRows: number;
  };
}

export interface StatusCounts {
  active: number;
  failed: number;
  paidOut: number;
  discontinued: number;
  unknown: number;
}

export interface DatasetQualityReport {
  accounts: number;
  accountDays: number;
  firms: number;
  plans: number;
  periodStart: string | null;
  periodEnd: string | null;
  statusCounts: StatusCounts;
  /** Fração de ausências (null) por campo — 0 = sempre observado. */
  missingness: Record<string, number>;
  duplicateCount: number;
  validation: DatasetValidationResult['counts'];
  cohort: {
    accountsGe30Days: number;
    pct: number;
  };
  survivorship: {
    suspect: boolean;
    reason: string | null;
  };
  sourceClass: DatasetSourceClass;
  datasetName: string;
  datasetVersion: string;
  /** SHA-256 (hex) sobre a serialização canônica ordenada — reprodutível. */
  fingerprint: string;
}

/** Referência de dataset preservada em cenários salvos (R6 §C). */
export interface DatasetRef {
  id: string;
  name: string;
  version: string;
  fingerprint: string;
  periodStart: string | null;
  periodEnd: string | null;
  nAccountDays: number;
  nAccounts: number;
  sourceClass: DatasetSourceClass;
}

/** Máscaras de coluna aceitas no CSV (canônico + aliases comuns). */
export const CANONICAL_COLUMNS = [
  'accountId',
  'firmId',
  'planId',
  'stage',
  'date',
  'startBalanceUsd',
  'endBalanceUsd',
  'dailyNetPnlUsd',
  'dailyFloatingPnlUsd',
  'feesUsd',
  'commissionsUsd',
  'executionCostsUsd',
  'tradeCount',
  'breach',
  'accountStatus',
  'payoutEvent',
  'payoutAmountUsd',
  'resetEvent',
  'resetCostUsd',
  'source',
] as const;

export const COLUMN_ALIASES: Readonly<Record<string, string>> = {
  account_id: 'accountId',
  account: 'accountId',
  trader_account: 'accountId',
  firm: 'firmId',
  prop_firm: 'firmId',
  firm_name: 'firmId',
  plan: 'planId',
  account_plan: 'planId',
  program: 'planId',
  phase: 'stage',
  account_type: 'stage',
  trade_date: 'date',
  day: 'date',
  observation_date: 'date',
  start_balance: 'startBalanceUsd',
  opening_balance: 'startBalanceUsd',
  end_balance: 'endBalanceUsd',
  closing_balance: 'endBalanceUsd',
  balance_start: 'startBalanceUsd',
  balance_end: 'endBalanceUsd',
  daily_pnl: 'dailyNetPnlUsd',
  daily_pnl_usd: 'dailyNetPnlUsd',
  net_pnl: 'dailyNetPnlUsd',
  pnl: 'dailyNetPnlUsd',
  realized_pnl: 'dailyNetPnlUsd',
  floating_pnl: 'dailyFloatingPnlUsd',
  fees: 'feesUsd',
  commission: 'commissionsUsd',
  commissions: 'commissionsUsd',
  costs: 'executionCostsUsd',
  execution_costs: 'executionCostsUsd',
  trades: 'tradeCount',
  trade_count: 'tradeCount',
  status: 'accountStatus',
  payout: 'payoutEvent',
  payout_usd: 'payoutAmountUsd',
  reset: 'resetEvent',
};

/** Mascara identificador para exibição/relatório (privacidade). */
export function maskAccountId(id: string): string {
  if (id.length <= 4) return '••••';
  return `${id.slice(0, 4)}••••${id.slice(-2)}`;
}
