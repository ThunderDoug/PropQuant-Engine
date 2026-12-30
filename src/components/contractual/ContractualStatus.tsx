/**
 * Stage F · Componentes reutilizáveis de status contratual (F1) e avisos
 * econômicos (F5).
 *
 * A lógica de status vive em `contractualPresentation` (fonte única) — estes
 * componentes apenas apresentam. Status desconhecido nunca vira "verificado";
 * `technical_default` sempre exibe "não contratual"; `not_applicable` é
 * distinto de "não resolvido".
 */
import type { PresentationStatus } from '../../utils/contractualPresentation';
import {
  PRESENTATION_STATUS_META,
  toPresentationStatus,
} from '../../utils/contractualPresentation';
import type { ContractualFieldPresentation, EconomicUncertaintyNotice } from '../../utils/contractualTransparencyData';

/** Badge canônico de status — toda a UI usa este componente. */
export function ContractualStatusBadge({
  status,
  className = '',
}: {
  status: PresentationStatus | string;
  className?: string;
}) {
  const safe = toPresentationStatus(status);
  const meta = PRESENTATION_STATUS_META[safe];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.className} ${className}`}
      title={meta.description}
      data-status={safe}
      data-official-rule={meta.isOfficialRule ? 'true' : 'false'}
      data-contractual-use={meta.contractualUse}
    >
      {meta.label}
    </span>
  );
}

function SourceLine({ source }: { source: ContractualFieldPresentation['sources'][number] }) {
  return (
    <li className="flex flex-wrap items-center gap-1.5" data-source-role={source.role}>
      <span
        className={`rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${
          source.role === 'conflicting'
            ? 'bg-red-500/10 text-red-700 dark:text-red-300'
            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        }`}
      >
        {source.role === 'conflicting' ? 'fonte conflitante' : 'fonte de suporte'}
      </span>
      {source.url ? (
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer noopener"
          className="text-xs text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400"
        >
          {source.title}
        </a>
      ) : (
        <span className="text-xs text-slate-600 dark:text-slate-400">
          {source.title} — URL não disponível; referência: <code>{source.id}</code>
        </span>
      )}
      <code className="text-[9px] text-slate-400">{source.id}</code>
    </li>
  );
}

/**
 * Detalhe expansível de um campo contratual: firma, programa, tamanho, campo,
 * status, valor (se verificado), fontes, questão, presets impactados e última
 * verificação — sem exigir que o usuário abra os JSONs.
 */
export function ContractualFieldDetail({
  presentation,
  title,
}: {
  presentation: ContractualFieldPresentation;
  title?: string;
}) {
  const p = presentation;
  return (
    <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-[#0B1220]/60">
      <summary className="cursor-pointer list-none text-xs font-semibold text-slate-800 dark:text-slate-200">
        ▸ {title ?? `${p.programName} · ${p.field}`}
      </summary>
      <dl className="mt-3 space-y-2 text-xs">
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Firma / Programa</dt>
            <dd className="text-slate-800 dark:text-slate-200">
              {p.firm} · {p.programName}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Tamanho de conta</dt>
            <dd className="text-slate-800 dark:text-slate-200">{p.accountSize}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Campo contratual</dt>
            <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200">{p.field}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Status</dt>
            <dd>
              <ContractualStatusBadge status={p.status} />
            </dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Valor verificado</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-200">
              {p.verifiedValue ?? '— não estabelecido por esta entrada —'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Última verificação</dt>
            <dd className="text-slate-800 dark:text-slate-200">{p.lastVerifiedAt}</dd>
          </div>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-slate-500">Questão / incerteza</dt>
          <dd className="text-slate-700 dark:text-slate-300">{p.unresolvedIssue}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-slate-500">Decisão registrada</dt>
          <dd className="text-slate-700 dark:text-slate-300">{p.decision}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-slate-500">
            Presets impactados ({p.impactedPresets.length})
          </dt>
          <dd className="flex flex-wrap gap-1">
            {p.impactedPresets.length === 0 ? (
              <span className="text-slate-500">Nenhum (campo sem preset afetado ou programa sem presets)</span>
            ) : (
              p.impactedPresets.map((id) => (
                <code key={id} className="rounded bg-slate-200 px-1 py-0.5 text-[10px] dark:bg-slate-800">
                  {id}
                </code>
              ))
            )}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-slate-500">Fontes</dt>
          <dd>
            <ul className="mt-1 space-y-1">
              {p.sources.length === 0 ? (
                <li className="text-slate-500">
                  Nenhuma fonte registrada — ausência explícita (nunca fabricada).
                </li>
              ) : (
                p.sources.map((source) => <SourceLine key={`${source.id}-${source.role}`} source={source} />)
              )}
            </ul>
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-slate-500">Próxima ação</dt>
          <dd className="text-slate-700 dark:text-slate-300">{p.nextAction}</dd>
        </div>
      </dl>
    </details>
  );
}

/**
 * Aviso de incerteza econômica (F5): identifica a regra afetada, a saída
 * impactada, valores conhecidos vs premissas e usa a string oficial
 * "Economic impact not quantified — contractual rule unresolved." quando não
 * quantificável. NUNCA substitui por zero, infinito ou default.
 */
export function ContractualUncertaintyNotice({ notices }: { notices: EconomicUncertaintyNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <div
      className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800/70 dark:bg-amber-950/30"
      data-testid="contractual-uncertainty-notices"
    >
      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
        Limitações contratuais nas estimativas econômicas ({notices.length})
      </p>
      <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300/90">
        As regras abaixo não estão resolvidas contratualmente — os outputs afetados são identificados; valores
        conhecidos e premissas ficam separados. Nenhum default silencioso é aplicado.
      </p>
      <ul className="mt-3 space-y-3">
        {notices.map((n) => (
          <li key={n.entryId} className="rounded-lg border border-amber-200/70 bg-white/60 p-3 dark:border-amber-900/60 dark:bg-[#0F1624]/70">
            <div className="flex flex-wrap items-center gap-2">
              <code className="text-[10px] font-semibold text-amber-900 dark:text-amber-200">{n.affectedRule}</code>
              {n.authorizationRequired && <ContractualStatusBadge status="needs_user_authorization" />}
              {n.technicalDefault && <ContractualStatusBadge status="technical_default" />}
            </div>
            <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
              <span className="font-semibold">Output afetado:</span> {n.outputAffected}
            </p>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              <span className="font-semibold">Conhecido:</span> {n.knownValues}
            </p>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              <span className="font-semibold">Premissa:</span> {n.assumptions}
            </p>
            <p className="mt-2 rounded bg-amber-100/80 px-2 py-1 font-mono text-[11px] text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
              {n.disclaimer}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
