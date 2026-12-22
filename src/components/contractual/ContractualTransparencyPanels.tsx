/**
 * Stage F · Painéis de transparência contratual (F2 explorador de evidência,
 * F3 resumo/cards do portfólio, F4 classificação de cenários, F1 registro de
 * incerteza).
 *
 * Todos os dados vêm de `contractualTransparencyData` (derivado dos artefatos
 * de auditoria) — nenhum painel mantém lógica de status própria.
 */
import { useState } from 'react';
import type { PresentationStatus } from '../../utils/contractualPresentation';
import {
  LUCID_COVERAGE,
  UNCERTAINTY_REGISTER,
  buildLucidProgramCards,
  buildTransparencySummary,
  getDocumentedScenarios,
  getHypotheticalScenarios,
  presentRegisterEntry,
  programEvidence,
  registerEntriesFor,
  transparencyCatalogVersion,
} from '../../utils/contractualTransparencyData';
import { ContractualStatusBadge, ContractualFieldDetail } from './ContractualStatus';

const PROGRAM_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'lucidpro', label: 'LucidPro' },
  { id: 'lucidflex', label: 'LucidFlex' },
  { id: 'luciddaily', label: 'LucidDaily' },
  { id: 'luciddirect', label: 'LucidDirect' },
];

// ---------------------------------------------------------------------------
// F2 · Explorador de evidência contratual
// ---------------------------------------------------------------------------

export function EvidenceExplorer({
  programFilter: controlledProgram,
  scopeFilter: controlledScope,
}: {
  programFilter?: string;
  scopeFilter?: 'all' | 'shared' | 'program';
}) {
  const [internalProgram, setInternalProgram] = useState('all');
  const [internalScope, setInternalScope] = useState<'all' | 'shared' | 'program'>('all');
  const program = controlledProgram ?? internalProgram;
  const scope = controlledScope ?? internalScope;

  const programIds = program === 'all' ? ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect'] : [program];
  const rows = programIds.flatMap((id) => programEvidence(id)).filter((e) => {
    if (scope === 'shared') return e.isShared;
    if (scope === 'program') return !e.isShared;
    return true;
  });

  const conflictEntries = UNCERTAINTY_REGISTER.entries.filter(
    (e) => e.conflictingEvidenceRefs.length > 0,
  );
  const unresolvedEntries = UNCERTAINTY_REGISTER.entries.filter(
    (e) => e.currentStatus === 'unresolved' || e.currentStatus === 'missing',
  );

  return (
    <div className="space-y-4" data-testid="evidence-explorer">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Programa:</span>
        {PROGRAM_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setInternalProgram(f.id)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              program === f.id
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Escopo:</span>
        {(
          [
            { id: 'all', label: 'Todos' },
            { id: 'shared', label: 'Compartilhada (firm)' },
            { id: 'program', label: 'Programa' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setInternalScope(f.id)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              scope === f.id
                ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Cada fonte pertence ao programa que a coletou — sem herança cross-program. Escopo 'firm' marca regra
        compartilhada com aplicabilidade explícita ({rows.length} fontes listadas).
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-3 py-2">Fonte</th>
              <th className="px-3 py-2">Programa</th>
              <th className="px-3 py-2">Escopo</th>
              <th className="px-3 py-2">Campos citados</th>
              <th className="px-3 py-2">Coletado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {rows.map((e) => (
              <tr key={e.id} data-evidence-id={e.id} data-program={e.programId} data-scope={e.scope}>
                <td className="px-3 py-2">
                  {e.sourceUrl ? (
                    <a
                      href={e.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-medium text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400"
                    >
                      {e.sourceTitle}
                    </a>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-400">
                      {e.sourceTitle} — URL não disponível (referência: <code>{e.id}</code>)
                    </span>
                  )}
                  <div className="mt-0.5 max-w-xl truncate text-[10px] text-slate-400" title={e.sourceExcerpt ?? ""}>
                    {(e.sourceExcerpt ?? "").slice(0, 140)}…
                  </div>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{e.programName}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      e.isShared
                        ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
                        : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {e.isShared ? 'Compartilhada (firm)' : `Programa · ${e.programName}`}
                  </span>
                  <div className="mt-0.5 text-[9px] text-slate-400">
                    tamanhos: {e.appliesToAccountSizes.map((s) => `${s / 1000}K`).join(', ')}
                  </div>
                </td>
                <td className="px-3 py-2">
                  {e.fieldCitations.length === 0 ? (
                    <span className="text-[10px] text-slate-400">regras gerais do programa</span>
                  ) : (
                    <ul className="space-y-0.5">
                      {e.fieldCitations.map((c) => (
                        <li key={c} className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                          {c}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-slate-500">{e.collectedAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-red-200 bg-red-50/50 p-3 dark:border-red-900/60 dark:bg-red-950/20">
          <p className="text-xs font-semibold text-red-800 dark:text-red-300">
            Conflitos — todas as fontes em disputa ({conflictEntries.length})
          </p>
          <ul className="mt-2 space-y-2">
            {conflictEntries.map((e) => (
              <li key={e.id} className="text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-mono font-semibold">{e.field}</span> ({e.program}) —{' '}
                {e.conflictingEvidenceRefs.length} fontes conflitantes:
                <ul className="mt-0.5 ml-3 list-disc space-y-0.5">
                  {e.conflictingEvidenceRefs.map((ref) => (
                    <li key={ref}>
                      <code className="text-[10px]">{ref}</code>
                    </li>
                  ))}
                </ul>
                <span className="mt-0.5 block text-[10px] text-red-700 dark:text-red-300/90">
                  Nenhum valor é selecionado automaticamente.
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Não resolvidos / ausentes ({unresolvedEntries.length})
          </p>
          <ul className="mt-2 space-y-2">
            {unresolvedEntries.map((e) => (
              <li key={e.id} className="text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-mono font-semibold">{e.field}</span> ({e.program}) —{' '}
                <ContractualStatusBadge status={e.currentStatus} />
                <span className="mt-0.5 block text-[10px] text-slate-500">{e.question.slice(0, 160)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// F1 · Registro de incerteza na UI
// ---------------------------------------------------------------------------

export function UncertaintyRegisterPanel() {
  const [program, setProgram] = useState('all');
  const [status, setStatus] = useState<'all' | PresentationStatus>('all');

  const entries = UNCERTAINTY_REGISTER.entries.filter((e) => {
    if (program !== 'all' && e.program !== program) return false;
    if (status !== 'all' && presentRegisterEntry(e).status !== status) return false;
    return true;
  });

  return (
    <div className="space-y-4" data-testid="uncertainty-register-panel">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Programa:</span>
        <select
          value={program}
          onChange={(e) => setProgram(e.target.value)}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-[#111827]"
        >
          <option value="all">Todos</option>
          <option value="lucidpro">LucidPro</option>
          <option value="lucidflex">LucidFlex</option>
          <option value="luciddaily">LucidDaily</option>
          <option value="luciddirect">LucidDirect</option>
        </select>
        <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Status:</span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as 'all' | PresentationStatus)}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-[#111827]"
        >
          <option value="all">Todos</option>
          <option value="conflict">Conflito</option>
          <option value="unresolved">Não resolvido</option>
          <option value="missing">Dados ausentes</option>
          <option value="technical_default">Padrão técnico</option>
          <option value="needs_user_authorization">Requer autorização</option>
          <option value="verified">Verificado</option>
        </select>
        <span className="ml-auto text-[11px] text-slate-500">
          {entries.length}/{UNCERTAINTY_REGISTER.entries.length} entradas · vocabulário:{' '}
          {UNCERTAINTY_REGISTER.statusVocabulary.join(', ')}
        </span>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">{UNCERTAINTY_REGISTER.rules.join(' · ')}</p>

      <div className="space-y-3">
        {entries.map((e) => {
          const presentation = presentRegisterEntry(e);
          return (
            <div key={e.id} data-entry-id={e.id} data-entry-status={presentation.status}>
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">{e.id}</code>
                <ContractualStatusBadge status={presentation.status} />
                <span className="text-[10px] text-slate-500">
                  {presentation.programName} · {presentation.accountSize} · owner: {e.ownerStatus}
                </span>
              </div>
              <ContractualFieldDetail presentation={presentation} title={`Detalhe — ${e.field}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// F4 · Classificação de cenários (hipotético vs documentado vs contrato)
// ---------------------------------------------------------------------------

export function ScenarioClassificationPanel() {
  const hypothetical = getHypotheticalScenarios();
  const documented = getDocumentedScenarios();
  return (
    <div className="space-y-4" data-testid="scenario-classification-panel">
      <div className="rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-800/70 dark:bg-violet-950/20">
        <p className="text-xs font-semibold text-violet-900 dark:text-violet-200">
          Cenários hipotéticos — {hypothetical.length} · NÃO são presets contratuais (contractual=false)
        </p>
        <p className="mt-1 text-[11px] text-violet-800 dark:text-violet-300/90">
          Servem apenas para análise de sensibilidade e estresse. Nunca entram em contagens de presets, rankings
          verificados ou exports como dados contratuais.
        </p>
        <ul className="mt-3 space-y-3">
          {hypothetical.map((s) => (
            <li key={s.id} data-scenario-id={s.id} data-contractual="false" className="rounded-lg border border-violet-200/80 bg-white/70 p-3 dark:border-violet-900/60 dark:bg-[#0F1624]/70">
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-[11px] font-semibold">{s.id}</code>
                <span className="rounded border border-violet-500/40 bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-700 dark:text-violet-300">
                  Hipotético — não contratual
                </span>
                {s.id === 'scen-direct-tier-c' && (
                  <span className="rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-700 dark:text-red-300">
                    Proibido interpretar como regra contratual (ilimitado)
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Premissa:</span> {s.assumption}
              </p>
              <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Efeito econômico esperado:</span> {s.expectedFinancialEffect}
              </p>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Limitações de evidência:</span> {s.evidenceLimitations}
              </p>
              <p className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 dark:bg-red-950/30 dark:text-red-300">
                {s.prohibited}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-emerald-300 bg-emerald-50/60 p-3 dark:border-emerald-800/70 dark:bg-emerald-950/20">
        <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          Cenário documentado — {documented.length} · aritmética auditada (contractual=true)
        </p>
        <ul className="mt-3 space-y-3">
          {documented.map((s) => (
            <li key={s.id} data-scenario-id={s.id} data-contractual="true" className="rounded-lg border border-emerald-200/80 bg-white/70 p-3 dark:border-emerald-900/60 dark:bg-[#0F1624]/70">
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-[11px] font-semibold">{s.id}</code>
                <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  Documentado — aritmética de tabela
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Premissa:</span> {s.assumption}
              </p>
              <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Efeito:</span> {s.expectedFinancialEffect}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Aritmética documentada (3 × tier1 + 2 × tier2) — NÃO é garantia de payout futuro.
              </p>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Limitações:</span> {s.evidenceLimitations}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// F3 · Resumo de transparência (contagens distintas: presets/programas/cenários)
// ---------------------------------------------------------------------------

function KpiTile({ value, unit, label, tone }: { value: number; unit: string; label: string; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
      <p className={`font-mono text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{unit}</p>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{label}</p>
    </div>
  );
}

export function ContractualTransparencySummary() {
  const s = buildTransparencySummary();
  return (
    <div className="space-y-2" data-testid="contractual-transparency-summary">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Transparência contratual do catálogo
        </h2>
        <span className="rounded bg-slate-500/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
          v{transparencyCatalogVersion()} · sem release
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          value={s.verifiedPresets}
          unit={`presets de ${s.totalCatalogPresets}`}
          label="Presets com status verificado"
          tone="text-emerald-600 dark:text-emerald-400"
        />
        <KpiTile
          value={s.partiallyVerifiedPrograms}
          unit="programas"
          label="Parcialmente verificados (lacunas listadas)"
          tone="text-amber-600 dark:text-amber-400"
        />
        <KpiTile
          value={s.conflictPrograms}
          unit="programas"
          label="Com conflito contratual não resolvido (Daily)"
          tone="text-red-600 dark:text-red-400"
        />
        <KpiTile
          value={s.unresolvedPayoutPrograms}
          unit="programas"
          label="Com regra de payout não resolvida (Direct6+)"
          tone="text-red-600 dark:text-red-400"
        />
        <KpiTile
          value={s.hypotheticalScenarios}
          unit="cenários"
          label="Hipotéticos (não contratuais — nunca presets)"
          tone="text-violet-600 dark:text-violet-400"
        />
        <KpiTile
          value={s.documentedScenarios}
          unit="cenários"
          label="Documentados com aritmética auditada"
          tone="text-emerald-600 dark:text-emerald-400"
        />
        <KpiTile
          value={s.excludedPresets}
          unit="presets"
          label="Excluídos por configuração incompleta (Pro25K + Daily4)"
          tone="text-slate-600 dark:text-slate-400"
        />
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Presets, programas e cenários são contagens DISTINTAS. Cenários hipotéticos nunca entram no catálogo
        ({s.totalCatalogPresets} presets inalterados) nem em rankings verificados. Cobertura por programa:{' '}
        {LUCID_COVERAGE.programs
          .map((p) => `${p.programName}=${p.status}`)
          .join(' · ')}
        .
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// F3 · Cards por programa (Daily/Direct/Flex/Refunds)
// ---------------------------------------------------------------------------

export function LucidProgramStatusCards() {
  const cards = buildLucidProgramCards();
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="lucid-program-status-cards">
      {cards.map((card) => (
        <div
          key={card.programId}
          data-program={card.programId}
          data-status={card.status}
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{card.programName}</h3>
            <ContractualStatusBadge status={card.status} />
            <span className="text-[11px] text-slate-500">
              {card.presetCount} presets · tamanhos:{' '}
              {card.coveredAccountSizes.map((s) => `${s / 1000}K`).join(', ')}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">{card.statusReason}</p>

          {card.zeroPresetReason && (
            <div className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-900/70 dark:bg-red-950/25" data-testid="daily-zero-presets">
              <p className="text-xs font-bold text-red-800 dark:text-red-300">{card.zeroPresetReason}</p>
              <p className="mt-1 text-[11px] text-red-700 dark:text-red-300/90">
                Zero presets contratuais disponíveis: nenhum valor foi selecionado no conflito (50% vs40%) e a
                arbitragem permanece pendente. O programa permanece VISÍVEL — nunca é removido silenciosamente.
              </p>
              <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                Campo afetado: <code>phases.evaluation.consistencyPct</code>
              </p>
              <ul className="mt-2 space-y-1">
                {card.conflictSources.map((src) => (
                  <li key={src.id} className="text-[11px]">
                    {src.url ? (
                      <a href={src.url} target="_blank" rel="noreferrer noopener" className="text-emerald-700 underline dark:text-emerald-400">
                        {src.title}
                      </a>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-400">{src.title}</span>
                    )}{' '}
                    <code className="text-[9px] text-slate-400">{src.id}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {card.directTiers && (
            <div className="mt-3 space-y-2" data-testid="direct-payout-tiers">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Estrutura de payout por solicitação (LucidDirect)
              </p>
              <table className="w-full text-left text-[11px]">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">Faixa</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1">Teto por solicitação</th>
                  </tr>
                </thead>
                <tbody>
                  {card.directTiers.map((tier) => (
                    <tr key={tier.band} data-tier={tier.band} data-tier-status={tier.status}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-200">{tier.band}</td>
                      <td className="py-1.5 pr-2">
                        <ContractualStatusBadge status={tier.status} />
                      </td>
                      <td className="py-1.5">
                        <span className="font-mono text-slate-800 dark:text-slate-200">{tier.capDisplay}</span>
                        <div className="text-[10px] text-slate-500">{tier.note}</div>
                        {tier.prohibitedRenderings.length > 0 && (
                          <div className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 dark:bg-red-950/30 dark:text-red-300">
                            A UI NUNCA pode exibir: {tier.prohibitedRenderings.join(' · ')}.
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                O teto contratual máximo após a5ª solicitação NÃO é estabelecido pela evidência disponível:
                <code> capUsd: null</code> = desconhecido (não zero, não ilimitado, não continuação garantida).
              </p>
            </div>
          )}

          {card.flexAlternative && (
            <div className="mt-3 rounded-lg border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-[#0B1220]/70" data-testid="flex-alternative">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Configuração verificada: padrão (DLL base) — {card.presetCount} presets registrados
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {card.flexAlternative.label}
                </span>
                <ContractualStatusBadge status={card.flexAlternative.status} />
                <span className="text-[10px] text-slate-500">
                  {card.flexAlternative.registeredAsPreset ? 'registrado como preset' : 'NÃO é preset contratual registrado'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{card.flexAlternative.note}</p>
            </div>
          )}

          {card.refundAuthorization && (
            <div className="mt-3 rounded-lg border border-violet-300 bg-violet-50 p-3 dark:border-violet-800/70 dark:bg-violet-950/25" data-testid="refund-authorization">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-violet-900 dark:text-violet-200">Reembolso</span>
                <ContractualStatusBadge status={card.refundAuthorization.status} />
              </div>
              <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">{card.refundAuthorization.note}</p>
              <p className="mt-1 text-[11px] font-bold text-violet-800 dark:text-violet-300">
                NUNCA exibir como reembolso garantido — requer autorização explícita do usuário.
              </p>
            </div>
          )}

          <details className="mt-3 rounded-lg border border-slate-200 p-2 dark:border-slate-800">
            <summary className="cursor-pointer list-none text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              ▸ Aberturas e pendências ({card.openQuestions.length})
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
              {card.openQuestions.map((q) => (
                <li key={q.slice(0, 80)}>{q}</li>
              ))}
            </ul>
          </details>

          {registerEntriesFor(card.programId).length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Campos do registro de incerteza
              </p>
              {registerEntriesFor(card.programId).map((entry) => (
                <ContractualFieldDetail
                  key={entry.id}
                  presentation={presentRegisterEntry(entry)}
                  title={`${entry.field} — ${entry.id}`}
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
