/**
 * R6 · Importação e normalização de datasets account-day (CSV/JSON).
 *
 * Privacidade (§A.5): este módulo NÃO faz log de linhas nem de identificadores
 * e NÃO se comunica com a rede — processamento 100% local. O chamador decide
 * exibição (usar `maskAccountId`).
 */
import type { AccountDayRecord, DatasetMeta, ParsedDataset } from '../../types/dataset';
import { COLUMN_ALIASES } from '../../types/dataset';
import { parseCsv } from './csv';
import { analyzeDataset } from './quality';

/** Aceita YYYY-MM-DD, DD/MM/YYYY e ISO com hora (normaliza para data calendário). */
export function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  // R7 · validação por roundtrip: o Date do JS faz ROLLOVER (2026-02-31 →
  // 2026-03-03), então range-check não basta — a data canonicalizada tem que
  // ser idêntica à original, senão é impossível (fev 31, abr 31, etc.).
  const canonical = (y: string, m: string, d: string): string | null => {
    const candidate = `${y}-${m}-${d}`;
    const parsed = new Date(`${candidate}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10) === candidate ? candidate : null;
  };
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const [, y, m, d] = iso;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) return canonical(y, m, d);
    return null;
  }
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (br) {
    const [, d, m, y] = br;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) return canonical(y, m, d);
    return null;
  }
  return null;
}

function parseNumber(raw: unknown): number | null | 'invalid' {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (s === '' || s.toLowerCase() === 'null' || s.toLowerCase() === 'na' || s === '-') return null;
  const n = Number(s.replace(/\s/g, '').replace(/^\$/, ''));
  if (!Number.isFinite(n)) return 'invalid';
  return n;
}

function parseBool(raw: unknown): boolean | null | 'invalid' {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toLowerCase();
  if (s === '' || s === 'null' || s === 'na' || s === 'n/a') return null;
  if (['true', '1', 'yes', 'y', 'sim'].includes(s)) return true;
  if (['false', '0', 'no', 'n', 'nao', 'não'].includes(s)) return false;
  return 'invalid';
}

interface RawRow {
  rowNumber: number;
  cells: Record<string, string>;
}

function canonicalKey(header: string): string {
  const trimmed = header.trim();
  const alias = COLUMN_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;
  // camelCase direto
  return trimmed;
}

function rowsFromJson(text: string): RawRow[] {
  const data: unknown = JSON.parse(text);
  const arr = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { records?: unknown }).records)
      ? ((data as { records: unknown[] }).records)
      : null;
  if (!arr) throw new Error('JSON deve ser uma lista de objetos ou { records: [...] }.');
  return arr.map((row, idx) => {
    if (!row || typeof row !== 'object') throw new Error(`JSON: item ${idx + 1} não é objeto.`);
    const cells: Record<string, string> = {};
    for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
      cells[canonicalKey(k)] = v === null || v === undefined ? '' : String(v);
    }
    return { rowNumber: idx + 2, cells };
  });
}

interface RowBuildIssue {
  row: number;
  field: string;
  reason: string;
}

/**
 * Constrói registros normalizados. Linhas com erro de tipo/identificador
 * são DESCARTADAS apenas com issue explícito (nunca silenciosamente) — o
 * chamador recebe `buildIssues` e as inclui na validação.
 */
export function buildRecords(rawRows: RawRow[]): {
  records: AccountDayRecord[];
  buildIssues: RowBuildIssue[];
  rawRowCount: number;
} {
  const records: AccountDayRecord[] = [];
  const buildIssues: RowBuildIssue[] = [];
  for (const { rowNumber, cells } of rawRows) {
    const get = (key: string): string => (cells[key] ?? '').trim();
    const accountId = get('accountId');
    const dateRaw = get('date');
    if (!accountId) {
      buildIssues.push({ row: rowNumber, field: 'accountId', reason: 'identificador ausente' });
      continue;
    }
    const date = normalizeDate(dateRaw);
    if (!date) {
      buildIssues.push({ row: rowNumber, field: 'date', reason: `data inválida: '${dateRaw.slice(0, 20)}'` });
      continue;
    }
    const num = (key: string): number | null => {
      const v = parseNumber(get(key));
      if (v === 'invalid') {
        buildIssues.push({ row: rowNumber, field: key, reason: 'valor numérico inválido' });
        return null;
      }
      return v;
    };
    const bool = (key: string): boolean | null => {
      const v = parseBool(get(key));
      if (v === 'invalid') {
        buildIssues.push({ row: rowNumber, field: key, reason: 'valor booleano inválido' });
        return null;
      }
      return v;
    };
    records.push({
      accountId,
      firmId: get('firmId') || null,
      planId: get('planId') || null,
      stage: get('stage') || null,
      date,
      startBalanceUsd: num('startBalanceUsd'),
      endBalanceUsd: num('endBalanceUsd'),
      dailyNetPnlUsd: num('dailyNetPnlUsd'),
      dailyFloatingPnlUsd: num('dailyFloatingPnlUsd'),
      feesUsd: num('feesUsd'),
      commissionsUsd: num('commissionsUsd'),
      executionCostsUsd: num('executionCostsUsd'),
      tradeCount: num('tradeCount'),
      breach: bool('breach'),
      accountStatus: get('accountStatus') || null,
      payoutEvent: bool('payoutEvent'),
      payoutAmountUsd: num('payoutAmountUsd'),
      resetEvent: bool('resetEvent'),
      resetCostUsd: num('resetCostUsd'),
      source: get('source') || null,
    });
  }
  return { records, buildIssues, rawRowCount: rawRows.length };
}

export function parseCsvDataset(text: string, meta: DatasetMeta): ParsedDataset & {
  buildIssues: RowBuildIssue[];
} {
  const table = parseCsv(text);
  const rawRows: RawRow[] = table.rows.map((cellsArr, idx) => {
    const cells: Record<string, string> = {};
    table.headers.forEach((h, i) => {
      cells[canonicalKey(h)] = cellsArr[i] ?? '';
    });
    return { rowNumber: idx + 2, cells };
  });
  const built = buildRecords(rawRows);
  return { meta, ...built };
}

export function parseJsonDataset(text: string, meta: DatasetMeta): ParsedDataset & {
  buildIssues: RowBuildIssue[];
} {
  const built = buildRecords(rowsFromJson(text));
  return { meta, ...built };
}

export function parseDataset(
  fileName: string,
  text: string,
  meta: DatasetMeta,
): ParsedDataset & { buildIssues: RowBuildIssue[] } {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return parseCsvDataset(text, meta);
  if (lower.endsWith('.json')) return parseJsonDataset(text, meta);
  throw new Error('Formato não suportado — use .csv ou .json.');
}

/**
 * R7 · composição single-call de parse + análise (fecha o bypass de meta
 * trocada pós-validação): o `report` devolvido nasce do MESMO `meta` passado —
 * chamador não pode combinar report de um meta com gate de outro. O componente
 * de dataset re-parseia com o meta VIVO do formulário a cada análise.
 */
export function parseAndAnalyze(
  fileName: string,
  text: string,
  meta: DatasetMeta,
): {
  parsed: ParsedDataset & { buildIssues: ReturnType<typeof parseDataset>['buildIssues'] };
  validation: ReturnType<typeof analyzeDataset>['validation'];
  report: ReturnType<typeof analyzeDataset>['report'];
} {
  const parsed = parseDataset(fileName, text, meta);
  const { validation, report } = analyzeDataset(parsed, parsed.buildIssues);
  return { parsed, validation, report };
}
