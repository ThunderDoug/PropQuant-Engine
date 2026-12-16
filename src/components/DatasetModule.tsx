import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, FileSearch, ShieldAlert } from 'lucide-react';
import type {
  DatasetMeta,
  DatasetQualityReport,
  DatasetSourceClass,
  DatasetValidationResult,
  ParsedDataset,
  ValidationIssue,
} from '../types/dataset';
import { maskAccountId, type DatasetRef } from '../types/dataset';
import { parseAndAnalyze } from '../utils/dataset/intake';
import { sourceClassAllowsCalibration } from '../utils/dataset/quality';
import { historyConfigHash, newHistoryId, safeAppendHistoryRecord } from '../utils/history';
import {
  calibrationGate,
  clusteredBootstrapPositiveRate,
  computeFrequencies,
  describeSourceClass,
  R5_SAMPLE_TARGETS,
  stratumEstimates,
  temporalStability,
  type CalibrationGateResult,
  type ClusteredBootstrapResult,
} from '../utils/dataset/calibrationStats';

interface DatasetModuleProps {
  onDatasetReady?: (ref: DatasetRef | null) => void;
  /** Compatível com SavedSimulation['datasetRef'] (sourceClass é string lá). */
  activeDatasetRef?: { fingerprint: string; name: string; version: string; periodStart: string | null; periodEnd: string | null; nAccountDays: number; nAccounts: number; sourceClass: string } | null;
}

const SOURCE_OPTIONS: Array<{ value: DatasetSourceClass; label: string }> = [
  { value: 'user_provided', label: 'Fornecido pelo usuário' },
  { value: 'official', label: 'Fonte oficial (firmante)' },
  { value: 'independently_verified', label: 'Dataset verificado independentemente' },
  { value: 'secondary_research', label: 'Pesquisa secundária' },
  { value: 'synthetic_test', label: 'SINTÉTICO / TESTE (nunca é evidência)' },
];

const STATUS_TONE: Record<string, string> = {
  valid: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  valid_warnings: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  invalid: 'bg-red-500/15 text-red-700 dark:text-red-300',
  manual_review: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
};

const STATUS_LABEL: Record<string, string> = {
  valid: 'Válido',
  valid_warnings: 'Válido com avisos',
  invalid: 'Inválido',
  manual_review: 'Requer revisão manual',
};

function issueTone(severity: ValidationIssue['severity']): string {
  if (severity === 'error') return 'text-red-600 dark:text-red-400';
  if (severity === 'review') return 'text-sky-600 dark:text-sky-400';
  return 'text-amber-700 dark:text-amber-400';
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function DatasetModule({ onDatasetReady, activeDatasetRef }: DatasetModuleProps) {
  const [fileText, setFileText] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [datasetName, setDatasetName] = useState('');
  const [datasetVersion, setDatasetVersion] = useState('v1');
  const [sourceClass, setSourceClass] = useState<DatasetSourceClass>('user_provided');
  const [methodology, setMethodology] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [parsed, setParsed] = useState<(ParsedDataset & { buildIssues: Array<{ row: number; field: string; reason: string }> }) | null>(null);
  const [validation, setValidation] = useState<DatasetValidationResult | null>(null);
  const [report, setReport] = useState<DatasetQualityReport | null>(null);
  const [gate, setGate] = useState<CalibrationGateResult | null>(null);
  const [clustered, setClustered] = useState<ClusteredBootstrapResult | null>(null);
  const [populationMatch, setPopulationMatch] = useState(false);
  const [evidenceApproved, setEvidenceApproved] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const meta: DatasetMeta = useMemo(
    () => ({
      name: datasetName || fileName || 'dataset-sem-nome',
      version: datasetVersion,
      sourceClass,
      methodologyNotes: methodology.trim() || null,
      sourceUrl: sourceUrl.trim() || null,
    }),
    [datasetName, fileName, datasetVersion, sourceClass, methodology, sourceUrl],
  );

  const frequencies = useMemo(
    () => (parsed ? computeFrequencies(parsed.records) : null),
    [parsed],
  );
  const strata = useMemo(() => (parsed ? stratumEstimates(parsed.records) : []), [parsed]);
  const stability = useMemo(
    () => (parsed ? temporalStability(parsed.records) : null),
    [parsed],
  );

  const handleFile = (file: File) => {
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setFileText(String(reader.result ?? ''));
      setFileName(file.name);
      if (!datasetName) setDatasetName(file.name.replace(/\.(csv|json)$/i, ''));
      setParsed(null);
      setValidation(null);
      setReport(null);
      setGate(null);
      setClustered(null);
      onDatasetReady?.(null);
    };
    reader.onerror = () => setError('Falha ao ler o arquivo.');
    reader.readAsText(file);
  };

  const runValidation = () => {
    setError(null);
    if (!fileText) {
      setError('Selecione um arquivo .csv ou .json primeiro.');
      return;
    }
    try {
      // R7 · parse+análise composidos num único call com o MESMO meta
      const run = parseAndAnalyze(fileName || 'dataset.csv', fileText, meta);
      setParsed(run.parsed);
      setValidation(run.validation);
      setReport(run.report);
      setClustered(null);
      setGate(null);
      onDatasetReady?.(null);
      // Histórico · Data Import History — registro imutável da importação (metadados
      // + fingerprint + contagens; NUNCA as linhas de dados nem credenciais).
      safeAppendHistoryRecord({
        type: 'dataset_import',
        status: run.validation.status === 'invalid' ? 'rejected' : 'completed',
        id: newHistoryId('dataset_import'),
        sourceRef: {
          kind: 'dataset',
          id: `ds-${run.report.fingerprint.slice(0, 12)}`,
          name: run.report.datasetName,
        },
        relatedIds: [run.report.fingerprint],
        configHash: historyConfigHash({ fingerprint: run.report.fingerprint, meta }),
        snapshot: {
          fileName: fileName || 'dataset.csv',
          datasetName: run.report.datasetName,
          datasetVersion: run.report.datasetVersion,
          fingerprint: run.report.fingerprint,
          sourceClass: run.report.sourceClass,
          rawRowCount: run.parsed.rawRowCount,
          recordsImported: run.parsed.records.length,
          validRows: run.validation.counts.validRows,
          rejectedRows: Math.max(0, run.parsed.records.length - run.validation.counts.validRows),
          errors: run.validation.counts.errors,
          warnings: run.validation.counts.warnings,
          reviews: run.validation.counts.reviews,
          validationStatus: run.validation.status,
          issueCount: run.validation.issues.length,
          periodStart: run.report.periodStart,
          periodEnd: run.report.periodEnd,
          accounts: run.report.accounts,
          accountDays: run.report.accountDays,
        },
      });
    } catch (e) {
      setParsed(null);
      setValidation(null);
      setReport(null);
      setError(e instanceof Error ? e.message : 'Erro ao processar o dataset.');
      // §6 · import malformado: registrado como FALHA, sem corromper o resto.
      safeAppendHistoryRecord({
        type: 'dataset_import',
        status: 'failed',
        id: newHistoryId('dataset_import'),
        snapshot: {
          fileName: fileName || 'dataset.csv',
          error: e instanceof Error ? e.message : String(e),
        },
      });
    }
  };

  const runAnalysis = () => {
    if (!parsed || !fileText) {
      setError('Valide um dataset antes de analisar.');
      return;
    }
    setAnalyzing(true);
    try {
      // R7 · RE-PARSA com o meta ATUAL do formulário e analisa num único call:
      // relatório, gate e DatasetRef nascem do MESMO meta (fecha o bypass de
      // trocar a fonte para 'official' depois da validação sem re-importar —
      // antes, report ficava com o meta congelado da importação enquanto o gate
      // recebia o meta vivo do formulário).
      const fresh = parseAndAnalyze(fileName || 'dataset.csv', fileText, meta);
      setParsed(fresh.parsed);
      setValidation(fresh.validation);
      setReport(fresh.report);
      const cb = clusteredBootstrapPositiveRate(fresh.parsed.records, { iterations: 1000, seed: 424242 });
      setClustered(cb);
      const g = calibrationGate({
        meta,
        report: fresh.report,
        freq: computeFrequencies(fresh.parsed.records),
        clustered: cb,
        stability: temporalStability(fresh.parsed.records),
        populationMatchesEstimand: populationMatch,
        evidenceApproved,
        methodologyDocumented: Boolean(meta.methodologyNotes),
      });
      setGate(g);
      const ref: DatasetRef = {
        id: `ds-${fresh.report.fingerprint.slice(0, 12)}`,
        name: fresh.report.datasetName,
        version: fresh.report.datasetVersion,
        fingerprint: fresh.report.fingerprint,
        periodStart: fresh.report.periodStart,
        periodEnd: fresh.report.periodEnd,
        nAccountDays: fresh.report.accountDays,
        nAccounts: fresh.report.accounts,
        sourceClass: fresh.report.sourceClass,
      };
      onDatasetReady?.(ref);
      // Histórico · Audit — avaliação do gate de calibração. Apenas DOCUMENTA o
      // status; não altera o gate nem o fundedWinRate (92% ilustrativo).
      safeAppendHistoryRecord({
        type: 'dataset_gate',
        status: 'completed',
        sourceRef: { kind: 'dataset', id: ref.id, name: ref.name },
        relatedIds: [ref.fingerprint],
        snapshot: {
          datasetName: ref.name,
          fingerprint: ref.fingerprint,
          sourceClass: ref.sourceClass,
          readyForCalibration: g.readyForCalibration,
          blockedReasons: g.blockedReasons,
          checks: g.checks.map((c) => ({ id: c.id, passed: c.passed })),
          methodologyDocumented: Boolean(meta.methodologyNotes),
          evidenceApproved,
          populationMatchesEstimand: populationMatch,
        },
      });
    } catch (e) {
      // §6 · falha na avaliação fica registrada como falha (e continua
      // propagando para a UI, comportamento original preservado).
      safeAppendHistoryRecord({
        type: 'dataset_gate',
        status: 'failed',
        snapshot: {
          fileName: fileName || 'dataset.csv',
          error: e instanceof Error ? e.message : String(e),
        },
      });
      throw e;
    } finally {
      setAnalyzing(false);
    }
  };

  const synthetic = sourceClass === 'synthetic_test';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Database className="h-5 w-5 text-slate-500" />
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Dados de Contas Funded — Importação & Validação
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Processamento 100% local — nada é enviado ao consultor IA. Os dados importados ficam em
            memória volátil (fechar/recarregar descarta); apenas METADADOS da importação (filename,
            fingerprint, contagens — sem as linhas) são registrados no Histórico. Identificadores de
            conta são exibidos mascarados.
          </p>
        </div>
      </div>

      {synthetic && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Dado sintético/teste:</strong> nunca será apresentado como evidência empírica e
            está permanentemente bloqueado do gate de calibração.
          </span>
        </div>
      )}

      {/* Entrada */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0B0F17] space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="ds-file" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Arquivo (CSV ou JSON — formato account-day)
            </label>
            <input
              id="ds-file"
              type="file"
              accept=".csv,.json,application/json,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
              className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 dark:text-slate-400 dark:file:bg-slate-800 dark:file:text-slate-200"
            />
            <p className="mt-1 text-[10px] text-slate-500">
              Colunas mínimas: accountId, date, dailyNetPnlUsd. Campos ausentes ficam{' '}
              <code>null</code> (≠ 0).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ds-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">Nome</label>
              <input id="ds-name" value={datasetName} onChange={(e) => setDatasetName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200" />
            </div>
            <div>
              <label htmlFor="ds-version" className="block text-xs font-medium text-slate-700 dark:text-slate-300">Versão</label>
              <input id="ds-version" value={datasetVersion} onChange={(e) => setDatasetVersion(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200" />
            </div>
            <div className="col-span-2">
              <label htmlFor="ds-source" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Classificação da fonte (R5 §A.4)
              </label>
              <select id="ds-source" value={sourceClass} onChange={(e) => setSourceClass(e.target.value as DatasetSourceClass)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200">
                {SOURCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label htmlFor="ds-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Metodologia de coleta (obrigatória p/ gate de calibração)
              </label>
              <textarea id="ds-method" rows={2} value={methodology} onChange={(e) => setMethodology(e.target.value)}
                placeholder="Como os dados foram coletados, quem coletou, filtros aplicados…"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200" />
            </div>
            <div className="col-span-2">
              <label htmlFor="ds-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">URL/documento da fonte (opcional)</label>
              <input id="ds-url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={runValidation}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white">
            <FileSearch className="h-3.5 w-3.5" /> Importar e validar
          </button>
          <button type="button" onClick={runAnalysis} disabled={!parsed || analyzing}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <CheckCircle2 className="h-3.5 w-3.5" /> {analyzing ? 'Analisando…' : 'Analisar & testar gate de calibração'}
          </button>
          <span className="self-center text-[11px] text-slate-500">
            {describeSourceClass(sourceClass)}
          </span>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* Validação */}
      {validation && report && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0B0F17] space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_TONE[validation.status] ?? STATUS_TONE.manual_review}`}>
              {STATUS_LABEL[validation.status] ?? validation.status}
            </span>
            <span className="text-xs text-slate-500">
              {report.accountDays} conta-dias · {report.accounts} contas · {report.firms} firmantes ·{' '}
              {report.plans} planos · {report.periodStart ?? '—'} → {report.periodEnd ?? '—'}
            </span>
            <span className="text-[11px] font-mono text-slate-400" title="SHA-256 canônico">
              fp {report.fingerprint.slice(0, 16)}…
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            {[
              ['Erros', report.validation.errors],
              ['Avisos', report.validation.warnings],
              ['Revisões', report.validation.reviews],
              ['Duplicatas', report.duplicateCount],
              ['Falhas (contas)', report.statusCounts.failed],
              ['Cohorte ≥30d', `${report.cohort.pct}%`],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{value}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-1 font-semibold text-slate-700 dark:text-slate-200">Sobrevivência & coorte</div>
              <p className={report.survivorship.suspect ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}>
                {report.survivorship.suspect
                  ? `⚠ ${report.survivorship.reason}`
                  : '✓ Sem suspeita de viés de sobrevivência declarada nos dados.'}
              </p>
              <p className="mt-1 text-slate-500">
                Ausências por campo (principais): net={pct(report.missingness.dailyNetPnlUsd ?? 0)} ·
                status={pct(report.missingness.accountStatus ?? 0)} · payout={pct(report.missingness.payoutEvent ?? 0)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-1 font-semibold text-slate-700 dark:text-slate-200">Fonte</div>
              <p className="text-slate-600 dark:text-slate-400">{describeSourceClass(report.sourceClass)}</p>
              <p className="mt-1 text-slate-500">
                {report.datasetName} @ {report.datasetVersion} — {sourceClassAllowsCalibration(report.sourceClass)
                  ? 'elegível a gate (com demais critérios)'
                  : 'NÃO elegível sozinho a calibração'}
              </p>
            </div>
          </div>

          {validation.issues.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Issues ({validation.issues.length}) — IDs mascarados
              </div>
              <ul className="space-y-1 text-[11px]">
                {validation.issues.slice(0, 80).map((iss, i) => (
                  <li key={i} className={issueTone(iss.severity)}>
                    [{iss.code}] {iss.accountId ? maskAccountId(iss.accountId) : '—'}
                    {iss.date ? ` @ ${iss.date}` : ''} — {iss.message.replace(iss.accountId ?? '§', maskAccountId(iss.accountId ?? '§'))}
                  </li>
                ))}
                {validation.issues.length > 80 && (
                  <li className="text-slate-400">… +{validation.issues.length - 80} (relatório completo no download local)</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Análise estatística */}
      {parsed && frequencies && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0B0F17] space-y-4">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Análise de calibração (não altera produção)
          </h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Dias com net > 0', `${pct(frequencies.posRate)} (${frequencies.positive}/${frequencies.n})`],
              ['Dias com net < 0', `${pct(frequencies.negRate)} (${frequencies.negative}/${frequencies.n})`],
              ['Dias zerados', `${pct(frequencies.zeroRate)} (${frequencies.zero})`],
              ['IC95 Wilson (positivo)', `[${pct(frequencies.wilsonCi95[0])}, ${pct(frequencies.wilsonCi95[1])}]`],
              [
                'Bootstrap cluster (1.000 it.)',
                clustered
                  ? `[${pct(clustered.ci95[0])}, ${pct(clustered.ci95[1])}] DEFF ${clustered.deff}`
                  : '— (<2 contas)',
              ],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{value}</div>
              </div>
            ))}
          </div>

          {clustered && (
            <p className="text-[11px] text-slate-500">
              n bruto = {clustered.rawN} conta-dias · n efetivo ≈ {clustered.effectiveN} (DEFF{' '}
              {clustered.deff}) · {clustered.nAccounts} contas (cluster = conta; dias da mesma conta
              NÃO são tratados como iid).
            </p>
          )}

          {stability && (
            <p className={`text-[11px] ${stability.meetsMinPeriod && !stability.unstable ? 'text-slate-500' : 'text-amber-700 dark:text-amber-400'}`}>
              Estabilidade: metade inicial {pct(stability.earlyRate)} vs final {pct(stability.lateRate)} (Δ{' '}
              {(stability.delta * 100).toFixed(1)}pp) · janela {stability.spanMonths} meses{' '}
              {stability.meetsMinPeriod ? '✓ ≥12m' : '✗ <12m mínimo R5'}
              {stability.unstable ? ' · ⚠ variação >5pp entre metades' : ''}
            </p>
          )}

          {strata.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500 dark:border-slate-800">
                    <th className="py-1.5 pr-3">Firmante</th>
                    <th className="py-1.5 pr-3">Plano</th>
                    <th className="py-1.5 pr-3 text-right">n</th>
                    <th className="py-1.5 pr-3 text-right">Dias +</th>
                    <th className="py-1.5 pr-3 text-right">IC95</th>
                    <th className="py-1.5 pr-3 text-right">Meses</th>
                  </tr>
                </thead>
                <tbody>
                  {strata.slice(0, 12).map((st, i) => (
                    <tr key={i} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 pr-3 text-slate-700 dark:text-slate-200">{st.firmId ?? '—'}</td>
                      <td className="py-1.5 pr-3 text-slate-700 dark:text-slate-200">{st.planId ?? '—'}</td>
                      <td className="py-1.5 pr-3 text-right font-mono">{st.freq.n}</td>
                      <td className="py-1.5 pr-3 text-right font-mono">{pct(st.freq.posRate)}</td>
                      <td className="py-1.5 pr-3 text-right font-mono">
                        [{pct(st.freq.wilsonCi95[0])}, {pct(st.freq.wilsonCi95[1])}]
                      </td>
                      <td className="py-1.5 pr-3 text-right font-mono">{st.months.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 text-xs">
            <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <input type="checkbox" checked={populationMatch} onChange={(e) => setPopulationMatch(e.target.checked)} className="mt-0.5" />
              <span className="text-slate-600 dark:text-slate-300">
                Declaro que a população deste dataset corresponde ao estimand alvo
                (ex.: P(dia funded fecha na barreira TP/SL)) — sem esta declaração o gate bloqueia.
              </span>
            </label>
            <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <input type="checkbox" checked={evidenceApproved} onChange={(e) => setEvidenceApproved(e.target.checked)} className="mt-0.5" />
              <span className="text-slate-600 dark:text-slate-300">
                Aprovação explícita de evidência para calibração (nunca automática; exige revisão humana).
              </span>
            </label>
          </div>

          {gate && (
            <div className={`rounded-lg border p-4 ${gate.readyForCalibration ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-amber-500/50 bg-amber-500/10'}`}>
              <div className={`text-sm font-bold ${gate.readyForCalibration ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>
                {gate.readyForCalibration
                  ? 'Gate de calibração: PRONTO (requer aprovação de implementação — nada muda automaticamente)'
                  : `Gate de calibração: BLOQUEADO (${gate.blockedReasons.length} condição(ões))`}
              </div>
              <ul className="mt-2 space-y-1 text-[11px]">
                {gate.checks.map((c) => (
                  <li key={c.id} className={c.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'}>
                    {c.passed ? '✓' : '✗'} {c.label} <span className="opacity-70">({c.detail})</span>
                  </li>
                ))}
              </ul>
              {!gate.readyForCalibration && (
                <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-300">
                  Enquanto bloqueado: <strong>fundedWinRate = 92%</strong> permanece ilustrativo e
                  inalterado (regras R5/R6 — nenhum parâmetro de produção é afinado por este painel).
                </p>
              )}
            </div>
          )}

          <p className="text-[10px] text-slate-500">
            Metas de amostra R5 preservadas: ±5pp → {R5_SAMPLE_TARGETS.plusMinus5pp} conta-dias · ±3pp →{' '}
            {R5_SAMPLE_TARGETS.plusMinus3pp} · ±2pp → {R5_SAMPLE_TARGETS.plusMinus2pp} · DEFF{' '}
            {R5_SAMPLE_TARGETS.deffLow}–{R5_SAMPLE_TARGETS.deffHigh} · 92% vs 85% →{' '}
            {R5_SAMPLE_TARGETS.plan92vs85}/plano · período ≥ {R5_SAMPLE_TARGETS.minMonths} meses.
            Estatísticas são ANALÍTICAS — resultados das simulações continuam condicionais aos
            parâmetros selecionados, não são recomendação financeira.
          </p>
        </div>
      )}

      {activeDatasetRef && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          Dataset ativo anexado ao próximo cenário salvo: <strong>{activeDatasetRef.name}</strong> @{' '}
          {activeDatasetRef.version} · fp {activeDatasetRef.fingerprint.slice(0, 12)}… ·{' '}
          {activeDatasetRef.nAccountDays} conta-dias ({activeDatasetRef.periodStart ?? '—'} →{' '}
          {activeDatasetRef.periodEnd ?? '—'})
        </div>
      )}
    </div>
  );
}
