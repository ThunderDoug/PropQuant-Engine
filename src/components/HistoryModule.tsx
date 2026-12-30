/**
 * Aba Histórico — timeline/tabela central de simulações, sessões de
 * paper testing, cenários, importações de dados e eventos de auditoria.
 *
 * §4 Interface: busca, filtros (categoria/período/status), ordenação por
 * data/resultado, paginação, indicadores resumidos (gerado vs. manual — H1),
 * detalhe expansível com links para cenários/datasets e exportação CSV/JSON
 * dos selecionados (ou do conjunto filtrado). A UI não oferece edição/
 * remoção (append-only pela interface); os limites reais de integridade do
 * storage são exibidos na própria aba (H4 `HISTORY_INTEGRITY_NOTICE`) e
 * incompatibilidades de schema expõem aviso claro (H3).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Download, History, Save, Search, TriangleAlert } from 'lucide-react';
import type { SavedSimulation, WorkspaceSection } from '../types/quant';
import type { HistoryCategory, HistoryRecord } from '../types/history';
import {
  dailyRunDisclaimer,
  HISTORY_CATEGORY_LABELS,
  HISTORY_INTEGRITY_NOTICE,
  HISTORY_TYPE_LABELS,
  buildHistoryCsv,
  buildHistoryJson,
  computeMaxDrawdownUsd,
  diffHistorySnapshots,
  loadHistoryStatus,
  queryHistory,
  recordResultUsd,
  summarizeHistory,
} from '../utils/history';
import { formatUsd } from '../utils/quantEngine';
import { payoutCashFromRecord } from '../utils/payoutCash';
import { getScenarioComparisonNotice } from '../utils/quant/savedScenarioEvidence';
import { HedgeStatusTag } from './HedgeStatusTag';
import { PayoutCashPanel } from './PayoutCashPanel';
import { firmIdFromName } from '../data/firmPolicies';

interface HistoryModuleProps {
  simulations: SavedSimulation[];
  onLoadSimulation?: (sim: SavedSimulation) => void;
  onNavigate?: (section: WorkspaceSection) => void;
  /** Salva a sessão diária atual (entries manuais) no histórico. */
  onSaveCurrentSession?: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: 'all' | HistoryCategory; label: string }> = [
  { value: 'all', label: 'Todas as categorias' },
  { value: 'simulation', label: HISTORY_CATEGORY_LABELS.simulation },
  { value: 'paper_session', label: HISTORY_CATEGORY_LABELS.paper_session },
  { value: 'scenario', label: HISTORY_CATEGORY_LABELS.scenario },
  { value: 'dataset_import', label: HISTORY_CATEGORY_LABELS.dataset_import },
  { value: 'audit', label: HISTORY_CATEGORY_LABELS.audit },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'Todos os status' },
  { value: 'completed', label: 'Concluído' },
  { value: 'failed', label: 'Falha' },
  { value: 'rejected', label: 'Rejeitado' },
] as const;

function downloadFile(fileName: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function formatTimestampLocal(iso: string | undefined): string {
  if (!iso) return '—'; // legacy: sem timestamp — exibido como ausente, nunca inventado
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}

function statusBadge(record: HistoryRecord): { label: string; className: string } {
  if (record.status === 'failed') {
    return { label: 'Falha', className: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' };
  }
  if (record.status === 'rejected') {
    return {
      label: 'Rejeitado',
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    };
  }
  return { label: 'Concluído', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' };
}

function qualityBadge(record: HistoryRecord): string | null {
  if (record.metadataQuality === 'legacy') return 'legacy';
  if (record.metadataQuality === 'incomplete') return 'incompleto';
  return null;
}

/** Renderiza pares chave-valor do snapshot (1 nível de aninhamento + listas). */
function DetailGrid({ snapshot }: { snapshot: Record<string, unknown> }) {
  const entries = Object.entries(snapshot);
  return (
    <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
      {entries.map(([key, value]) => {
        const isNested =
          value !== null && typeof value === 'object' && !Array.isArray(value);
        const display = isNested
          ? null
          : Array.isArray(value)
            ? `(${value.length} itens)`
            : value === null || value === undefined
              ? '—'
              : typeof value === 'number'
                ? Number.isInteger(value)
                  ? String(value)
                  : value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
                : String(value);
        return (
          <div key={key} className="text-xs">
            <span className="text-slate-500 dark:text-slate-400">{key}: </span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {display ?? '{…}'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function HistoryModule({
  simulations,
  onLoadSimulation,
  onNavigate,
  onSaveCurrentSession,
}: HistoryModuleProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<'all' | HistoryCategory>('all');
  const [status, setStatus] = useState<'all' | 'completed' | 'failed' | 'rejected'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<'timestamp' | 'result'>('timestamp');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [compareOpen, setCompareOpen] = useState(false);

  // H3: registros + issue de compatibilidade (versão desconhecida/malformado)
  const { records, issue } = useMemo(() => loadHistoryStatus(), [reloadKey]);

  const queryResult = useMemo(
    () =>
      queryHistory(records, {
        text,
        categories: category === 'all' ? undefined : [category],
        status,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sort,
        direction,
        page,
        pageSize: 25,
      }),
    [records, text, category, status, dateFrom, dateTo, sort, direction, page],
  );

  const summary = useMemo(() => summarizeHistory(records), [records]);

  const selectedRecords = useMemo(
    () => records.filter((record) => selectedIds.has(record.id)),
    [records, selectedIds],
  );

  const handleExport = (kind: 'csv' | 'json') => {
    // Selecionados; sem seleção → conjunto filtrado atual (§4).
    const exportSet =
      selectedRecords.length > 0
        ? selectedRecords
        : queryHistory(records, {
            text,
            categories: category === 'all' ? undefined : [category],
            status,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            sort,
            direction,
            page: 0,
            pageSize: 100_000,
          }).items;
    if (exportSet.length === 0) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'csv') {
      downloadFile(`propquant-historico-${stamp}.csv`, buildHistoryCsv(exportSet), 'text/csv;charset=utf-8;');
    } else {
      downloadFile(`propquant-historico-${stamp}.json`, buildHistoryJson(exportSet), 'application/json');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const pageIds = queryResult.items.map((r) => r.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const scenarioSelected = selectedRecords.filter((r) => r.type === 'scenario_save').slice(0, 2);
  const [scenarioA, scenarioB] = scenarioSelected;
  const comparisonNotice = scenarioA && scenarioB ? getScenarioComparisonNotice(scenarioA, scenarioB) : null;

  const jumpToRecord = (id: string) => {
    // Localiza o registro e ajusta a página para exibi-lo.
    const idx = queryResult.items.findIndex((r) => r.id === id);
    if (idx >= 0) {
      setExpandedId(id);
      return;
    }
    const all = queryHistory(records, {
      text: '',
      sort: 'timestamp',
      direction: 'desc',
      page: 0,
      pageSize: 100_000,
    });
    const globalIdx = all.items.findIndex((r) => r.id === id);
    if (globalIdx >= 0) {
      setPage(Math.floor(globalIdx / 25));
      setExpandedId(id);
    }
  };

  return (
    <div className="space-y-6" data-testid="history-module">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-slate-500" />
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Histórico — Simulações, Sessões, Cenários e Auditoria
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Append-only pela interface (UTC na gravação, dia de calendário local no filtro aqui).
              Reruns criam registros novos vinculados ao original.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSaveCurrentSession && (
            <button
              type="button"
              onClick={() => {
                onSaveCurrentSession();
                setReloadKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Save className="h-3.5 w-3.5" /> Salvar sessão atual
            </button>
          )}
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
        </div>
      </div>

      {/* H3: aviso de compatibilidade de armazenamento (versão/malformado) */}
      {issue && (
        <div
          role="alert"
          data-testid="history-storage-issue"
          className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong className="font-semibold">
              Armazenamento incompatível
              {issue.kind === 'unsupported_version' ? ` (v${String(issue.version ?? 'ausente')})` : ''}
              .
            </strong>{' '}
            {issue.message}
          </div>
        </div>
      )}

      {/* Indicadores (§4) — H1: gerado vs. manual são contagens exclusivas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total de registros</div>
          <div className="mt-1 text-xl font-semibold">{summary.totalRecords}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Simulações geradas</div>
          <div className="mt-1 text-xl font-semibold">{summary.totalSimulations}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Sessões manuais (paper)</div>
          <div className="mt-1 text-xl font-semibold">{summary.totalSessions}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Lucro / Prejuízo</div>
          <div className="mt-1 text-xl font-semibold">
            <span className="text-emerald-600 dark:text-emerald-400">{summary.profitableCount}</span>
            <span className="mx-1 text-slate-400">/</span>
            <span className="text-red-600 dark:text-red-400">{summary.unprofitableCount}</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Net médio</div>
          <div className="mt-1 text-xl font-semibold">
            {summary.avgNetUsd === null ? '—' : formatUsd(summary.avgNetUsd, true)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Datasets importados</div>
          <div className="mt-1 text-xl font-semibold">{summary.datasetsImported}</div>
        </div>
      </div>

      {/* H4: limitações de integridade declaradas ao usuário */}
      <div
        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
        data-testid="history-integrity-notice"
      >
        <strong className="font-semibold text-slate-700 dark:text-slate-300">
          Limitações de integridade:
        </strong>{' '}
        {HISTORY_INTEGRITY_NOTICE}
      </div>

      {/* Busca + filtros (§4) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Search className="h-3.5 w-3.5" /> Busca (cenário/mesa/sessão/dataset)
            </span>
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPage(0);
              }}
              placeholder="ex.: Apex, sessão, fingerprint…"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            Categoria
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as 'all' | HistoryCategory);
                setPage(0);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            Status
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as typeof status);
                setPage(0);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            De
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(0);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            Até
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(0);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            Ordenar por
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              <option value="timestamp">Data</option>
              <option value="result">Resultado</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            title="Inverter direção"
          >
            {direction === 'desc' ? '↓ desc' : '↑ asc'}
          </button>
          {selectedRecords.length >= 2 && scenarioSelected.length === 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              className="h-9 rounded-lg border border-emerald-500 px-3 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
            >
              {compareOpen ? 'Fechar comparação' : 'Comparar cenários (2)'}
            </button>
          )}
        </div>
        <div className="mt-2 text-[11px] text-slate-500">
          {selectedRecords.length > 0
            ? `${selectedRecords.length} registro(s) selecionado(s) — a exportação usa a seleção.`
            : 'Sem seleção — a exportação usa o conjunto filtrado.'}
        </div>
      </div>

      {/* Comparação de versões de cenário (§C) */}
      {compareOpen && scenarioSelected.length === 2 && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/50 p-4 dark:bg-emerald-500/5">
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            Comparação de cenários — {scenarioSelected[0].id} vs {scenarioSelected[1].id}
          </h3>
          {comparisonNotice && (
            <p role="alert" className="mb-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              {comparisonNotice}
            </p>
          )}
          <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-[#0B0F17]">
            {(() => {
              const volatile = /^(scenarioId|scenarioName|createdAt)\b/;
              const diffs = diffHistorySnapshots(
                scenarioSelected[0].snapshot,
                scenarioSelected[1].snapshot,
              ).filter((d) => !volatile.test(d.path));
              if (diffs.length === 0) {
                return <p className="text-xs text-slate-500">Sem diferenças de parâmetros/resultados.</p>;
              }
              return (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="py-1 pr-3 font-medium">Campo</th>
                      <th className="py-1 pr-3 font-medium">Cenário A</th>
                      <th className="py-1 font-medium">Cenário B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffs.map((d) => (
                      <tr key={d.path} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-1 pr-3 font-mono">{d.path}</td>
                        <td className="py-1 pr-3 font-mono text-red-700 dark:text-red-300">{d.a ?? '—'}</td>
                        <td className="py-1 font-mono text-emerald-700 dark:text-emerald-300">{d.b ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })()}
          </div>
        </div>
      )}

      {/* Tabela / timeline */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0F17]">
        {queryResult.items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {records.length === 0
              ? 'Nenhum registro no histórico ainda — execute um Monte Carlo, gere uma sessão diária, salve um cenário ou importe um dataset.'
              : 'Nenhum registro corresponde aos filtros atuais.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#111827]">
                <tr>
                  <th className="px-3 py-2.5 w-8">
                    <input
                      type="checkbox"
                      aria-label="Selecionar página"
                      checked={
                        queryResult.items.length > 0 &&
                        queryResult.items.every((r) => selectedIds.has(r.id))
                      }
                      onChange={toggleSelectPage}
                    />
                  </th>
                  <th className="px-3 py-2.5">Data/hora (local)</th>
                  <th className="px-3 py-2.5">Tipo</th>
                  <th className="px-3 py-2.5">Mesa / Plano</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Resultado</th>
                  <th className="px-3 py-2.5 w-8" />
                </tr>
              </thead>
              <tbody>
                {queryResult.items.map((record) => {
                  const badge = statusBadge(record);
                  const result = recordResultUsd(record);
                  const quality = qualityBadge(record);
                  const firmName =
                    (typeof record.snapshot.firmName === 'string' && record.snapshot.firmName) ||
                    (typeof record.snapshot.datasetName === 'string' && record.snapshot.datasetName) ||
                    record.sourceRef?.name ||
                    '—';
                  const plan =
                    (typeof record.snapshot.plan === 'string' && record.snapshot.plan) || '—';
                  return (
                    <FragmentRow
                      key={record.id}
                      record={record}
                      badge={badge}
                      result={result}
                      quality={quality}
                      firmName={firmName}
                      plan={plan}
                      expanded={expandedId === record.id}
                      selected={selectedIds.has(record.id)}
                      onToggleSelect={() => toggleSelect(record.id)}
                      onToggleExpand={() =>
                        setExpandedId((prev) => (prev === record.id ? null : record.id))
                      }
                    >
                      {expandedId === record.id && (
                        <RecordDetail
                          record={record}
                          simulations={simulations}
                          onLoadSimulation={onLoadSimulation}
                          onNavigate={onNavigate}
                          onJumpTo={jumpToRecord}
                        />
                      )}
                    </FragmentRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Paginação (§4) */}
      {queryResult.total > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {queryResult.total} registro(s) · página {queryResult.page + 1} de {queryResult.pageCount}
            {summary.failedCount > 0 ? ` · ${summary.failedCount} com falha/rejeição` : ''}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={queryResult.page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              ← Anterior
            </button>
            <button
              type="button"
              disabled={queryResult.page >= queryResult.pageCount - 1}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Próxima →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentRow({
  record,
  badge,
  result,
  quality,
  firmName,
  plan,
  expanded,
  selected,
  onToggleSelect,
  onToggleExpand,
  children,
}: {
  record: HistoryRecord;
  badge: { label: string; className: string };
  result: number | null;
  quality: string | null;
  firmName: string;
  plan: string;
  expanded: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onToggleExpand: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <tr
        className={`cursor-pointer border-b border-slate-100 transition-colors hover:bg-slate-50 dark:border-slate-800/70 dark:hover:bg-slate-800/40 ${
          expanded ? 'bg-slate-50 dark:bg-slate-800/40' : ''
        }`}
        onClick={onToggleExpand}
      >
        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={`Selecionar ${record.id}`}
            checked={selected}
            onChange={onToggleSelect}
          />
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
          <span title={record.timestamp ?? 'sem timestamp (legacy)'}>
            {formatTimestampLocal(record.timestamp)}
          </span>
          {quality && (
            <span className="ml-2 rounded bg-slate-200 px-1 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-300">
              {quality}
            </span>
          )}
        </td>
        <td className="px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          {HISTORY_TYPE_LABELS[record.type] ?? record.type}
          <span className="ml-1.5 text-[10px] font-normal text-slate-400">
            {record.categories.map((c) => HISTORY_CATEGORY_LABELS[c]).join(' · ')}
          </span>
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
          {firmName}
          {typeof record.snapshot.firmName === 'string' && (
            <HedgeStatusTag firmId={firmIdFromName(firmName)} className="ml-1.5" />
          )}
          <span className="block text-[10px] text-slate-400">{plan}</span>
        </td>
        <td className="px-3 py-2.5">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        </td>
        <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold">
          {result === null ? (
            <span className="text-slate-400">—</span>
          ) : (
            <span className={result >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
              {formatUsd(result, true)}
            </span>
          )}
        </td>
        <td className="px-3 py-2.5 text-slate-400">
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40">
          <td colSpan={7} className="px-4 py-3">
            {children}
          </td>
        </tr>
      )}
    </>
  );
}

export function RecordDetail({
  record,
  simulations,
  onLoadSimulation,
  onNavigate,
  onJumpTo,
}: {
  record: HistoryRecord;
  simulations: SavedSimulation[];
  onLoadSimulation?: (sim: SavedSimulation) => void;
  onNavigate?: (section: WorkspaceSection) => void;
  onJumpTo: (id: string) => void;
}) {
  const scenarioId =
    typeof record.snapshot.scenarioId === 'string' ? record.snapshot.scenarioId : null;
  const linkedScenario = scenarioId
    ? simulations.find((s) => s.id === scenarioId) ?? null
    : null;
  const fingerprint =
    typeof record.snapshot.fingerprint === 'string' ? record.snapshot.fingerprint : null;
  const steps = Array.isArray(record.snapshot.steps)
    ? (record.snapshot.steps as Array<Record<string, unknown>>)
    : [];
  const maxDrawdown =
    steps.length > 0
      ? computeMaxDrawdownUsd(
          steps as unknown as Array<{
            d: number;
            p: string;
            s: string;
            mesa: number;
            bday: number;
            bcum: number;
            dd: number;
          }>,
        )
      : null;

  // H1 req. 7: sessão manual nunca implica execução/verificação por corretora.
  const disclaimer = dailyRunDisclaimer(record);
  const payoutCash = payoutCashFromRecord(record);

  return (
    <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
      {disclaimer && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          {disclaimer}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
        <span className="font-mono">{record.id}</span>
        <span>· schema v{record.version.recordSchema}</span>
        <span>· app v{record.version.app}</span>
        {record.version.engine && <span>· engine {record.version.engine}</span>}
        {record.timestamp && (
          <span title={record.timestamp}>· UTC {record.timestamp}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {linkedScenario && onLoadSimulation && (
          <button
            type="button"
            onClick={() => onLoadSimulation(linkedScenario)}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Abrir cenário nos inputs →
          </button>
        )}
        {fingerprint && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('dataset')}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Abrir aba Dados (dataset) →
          </button>
        )}
        {record.rerunOf && (
          <button
            type="button"
            onClick={() => onJumpTo(record.rerunOf!)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Ver registro original (rerun de {record.rerunOf}) →
          </button>
        )}
      </div>

      {maxDrawdown !== null && (
        <div className="text-xs text-slate-600 dark:text-slate-300">
          Max drawdown derivado da série registrada:{' '}
          <strong className="font-mono">{formatUsd(maxDrawdown)}</strong> · {steps.length} dias
          registrados
        </div>
      )}

      {payoutCash && <PayoutCashPanel figures={payoutCash} />}

      <DetailGrid snapshot={record.snapshot} />

      {steps.length > 0 && (
        <details className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#0B0F17]">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-300">
            Série de P&amp;L ({steps.length} dias)
            {typeof record.snapshot.firmName === 'string' && (
              <HedgeStatusTag firmId={firmIdFromName(record.snapshot.firmName)} className="ml-1.5" />
            )}
          </summary>
          <div className="mt-2 max-h-56 overflow-auto">
            <table className="w-full text-[11px] font-mono">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-2 text-left">Dia</th>
                  <th className="py-1 pr-2 text-left">Fase</th>
                  <th className="py-1 pr-2 text-right">Mesa (dia)</th>
                  <th className="py-1 pr-2 text-right">Hedge (dia)</th>
                  <th className="py-1 pr-2 text-right">Hedge (acum)</th>
                  <th className="py-1 text-right">DD restante</th>
                </tr>
              </thead>
              <tbody>
                {steps.map((step, idx) => (
                  <tr key={idx} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-0.5 pr-2">{String(step.d ?? idx + 1)}</td>
                    <td className="py-0.5 pr-2">{String(step.p ?? '—')}</td>
                    <td className="py-0.5 pr-2 text-right">{String(step.mesa ?? 0)}</td>
                    <td className="py-0.5 pr-2 text-right">{String(step.bday ?? 0)}</td>
                    <td className="py-0.5 pr-2 text-right">{String(step.bcum ?? 0)}</td>
                    <td className="py-0.5 text-right">{String(step.dd ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
