/**
 * R3.8 · Painel de confiabilidade estatística.
 *
 * Mostra, para cada saída estatística do Monte Carlo: o que é estimado
 * (estimand), sobre quem (população/denominador), o ponto, o intervalo com
 * nível e n — e ROTULA explicitamente as métricas sem intervalo defensável.
 * Nada aqui é intervalo de predição e nada substitui o resultado da jornada.
 */
import type { StatisticalReport, StatisticalRow } from '../../utils/quant/statisticalReporting';
import { describeRow } from '../../utils/quant/statisticalReporting';

function Row({ row }: { row: StatisticalRow }) {
  return (
    <tr data-id={row.id} data-kind={row.kind} className="align-top">
      <td className="py-1 pr-3">
        <span className="font-medium text-slate-700 dark:text-slate-200">{row.label}</span>
        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
          {row.estimand} · {row.population}
        </span>
      </td>
      <td className="py-1 pr-3 font-mono text-[11px] whitespace-nowrap">
        {describeRow(row)}
        {row.notes && row.notes.length > 0 ? (
          <span className="block text-[10px] font-sans text-slate-500 dark:text-slate-400">
            {row.notes.join(' · ')}
          </span>
        ) : null}
      </td>
      <td className="py-1 whitespace-nowrap text-[10px]">
        {row.interval ? (
          <span className="text-emerald-700 dark:text-emerald-400">
            {row.interval.method === 'clopper_pearson' ? 'exato' : 't'} · {(row.interval.level * 100).toFixed(0)}%
          </span>
        ) : (
          <span className="text-amber-700 dark:text-amber-400" data-unsupported="true">
            sem IC
          </span>
        )}
      </td>
    </tr>
  );
}

export function StatisticalReportPanel({ report }: { report: StatisticalReport }) {
  return (
    <section
      data-testid="statistical-report"
      className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-[#111827]"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Confiabilidade estatística (n = {report.totalRuns.toLocaleString('pt-BR')} · nível{' '}
          {(report.level * 100).toFixed(0)}%)
        </h3>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          {report.pathAccounting.sumMatchesTotal ? 'caminhos fecham' : 'caminhos NÃO fecham'} ·{' '}
          {report.pathAccounting.terminatedByStop} stop · {report.pathAccounting.atHorizon} no horizonte ·{' '}
          {report.pathAccounting.incomplete} sem payout
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-[10px] uppercase tracking-wide text-slate-400">
            <tr>
              <th className="pr-3 font-medium">Estimativa (o que · sobre quem)</th>
              <th className="pr-3 font-medium">Ponto · intervalo · n · método</th>
              <th className="font-medium">IC</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <Row key={row.id} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 border-t border-slate-200 pt-2 text-[10px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p>{report.pathAccounting.rule}</p>
        <ul className="mt-1 list-disc pl-4">
          {report.caveats.map((caveat) => (
            <li key={caveat}>{caveat}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
