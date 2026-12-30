/**
 * Stage H · G8 — Economic compatibility display.
 *
 * Apresenta o relatório de compatibilidade econômica (G5) sem duplicar
 * lógica: o nível vem de `assessEconomicCompatibility` (fonte única) e os
 * rótulos/cores do vocabulário de apresentação. Incerteza do registro
 * Stage E aparece linkada — nunca como status novo inventado.
 */
import type { PropFirmPreset } from '../../types/quant';
import {
  assessEconomicCompatibility,
  type CompatibilityOverall,
  type EconomicCompatibilityReport,
} from '../../utils/integration/compatibility';

const OVERALL_META: Record<
  CompatibilityOverall,
  { label: string; className: string; description: string }
> = {
  simulation_compatible: {
    label: 'Sim compatível',
    className:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    description:
      'Todas as regras materiais do contrato têm suporte no motor econômico.',
  },
  compatible_with_limitations: {
    label: 'Sim · com limitações',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
    description:
      'Simulação possível, mas alguma regra material não está totalmente implementada — veja as lacunas.',
  },
  blocked: {
    label: 'Cálculo bloqueado',
    className: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30',
    description:
      'Input contratual material ausente ou conflitante — o motor falha fechado (fail-closed).',
  },
};

export function EconomicCompatibilityBadge({
  preset,
  report,
  className = '',
}: {
  preset: PropFirmPreset;
  /** Permite reaproveitar um relatório já computado (evita recálculo). */
  report?: EconomicCompatibilityReport;
  className?: string;
}) {
  const result = report ?? assessEconomicCompatibility(preset);
  const meta = OVERALL_META[result.overall];
  const titleParts = [
    meta.description,
    result.materialGaps.length > 0
      ? `Lacunas materiais: ${result.materialGaps.join(', ')}`
      : null,
    result.uncertaintyEntryIds.length > 0
      ? `Incertezas do registro: ${result.uncertaintyEntryIds.join(', ')}`
      : null,
  ].filter(Boolean);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.className} ${className}`}
      title={titleParts.join(' · ')}
      data-testid="economic-compatibility"
      data-level={result.overall}
      data-material-gaps={String(result.materialGaps.length)}
      data-uncertainty-entries={String(result.uncertaintyEntryIds.length)}
    >
      {meta.label}
    </span>
  );
}

/** Detalhe por domínio (painéis/testes) — mesma fonte do badge. */
export function EconomicCompatibilityDetail({
  report,
}: {
  report: EconomicCompatibilityReport;
}) {
  return (
    <div className="space-y-1" data-testid="economic-compatibility-detail">
      <div
        className="text-xs font-semibold"
        data-level={report.overall}
      >
        {OVERALL_META[report.overall].label}
      </div>
      <ul className="space-y-0.5">
        {report.domains.map((d) => (
          <li
            key={`${d.domain}.${d.capability}`}
            className="text-[11px] text-slate-600 dark:text-slate-400"
            data-domain={d.domain}
            data-capability={d.capability}
            data-level={d.level}
            data-material={d.material ? 'true' : 'false'}
          >
            <span className="font-medium">{d.domain}.{d.capability}</span>
            {' — '}
            <span>{d.level}</span>
            {d.material ? ' (material)' : ''}: {d.reason}
          </li>
        ))}
      </ul>
      {report.uncertaintyEntryIds.length > 0 && (
        <div
          className="text-[11px] text-slate-500 dark:text-slate-400"
          data-testid="compatibility-uncertainty-links"
        >
          Incerteza Stage E: {report.uncertaintyEntryIds.join(', ')}
        </div>
      )}
    </div>
  );
}
