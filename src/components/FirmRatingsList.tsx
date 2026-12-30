import { rateFirm } from '../data/firmRatings';
import type { PropFirmPreset } from '../types/quant';

const GOOD = 'text-emerald-600 dark:text-emerald-400';
const WARN = 'text-amber-600 dark:text-amber-400';
const BAD = 'text-red-600 dark:text-red-400';
const MUTED = 'text-slate-500 dark:text-slate-400';

const TONE: Record<string, string> = {
  Favorável: GOOD,
  Moderada: WARN,
  Desfavorável: BAD,
  'Não calculada': MUTED,
  Compatível: GOOD,
  Incompatível: BAD,
  'Não autorizada': WARN,
  'Não verificada': MUTED,
  'Somente simulação': WARN,
  'Exige revisão do titular': WARN,
};

/** As três avaliações do preset, sempre separadas. */
export function FirmRatingsList({
  firm,
  className = '',
}: {
  firm: PropFirmPreset;
  className?: string;
}) {
  const { economic, entryCostPct, contractual, execution } = rateFirm(firm);
  const rows = [
    {
      label: 'Econômica',
      value: economic,
      title:
        entryCostPct === null
          ? 'Sem taxa ou drawdown para calcular.'
          : `Custo de entrada (avaliação + ativação) de ${entryCostPct}% do drawdown. Não prevê lucro e não considera regras de hedge.`,
    },
    {
      label: 'Contratual',
      value: contractual,
      title: 'Situação do hedge nas regras da mesa. Não altera a avaliação econômica.',
    },
    {
      label: 'Execução',
      value: execution,
      title: 'O app simula e nunca autoriza operação real.',
    },
  ];
  return (
    <dl data-testid="firm-ratings" className={`text-[11px] ${className}`}>
      {rows.map(({ label, value, title }) => (
        <div key={label} title={title} className="flex gap-1 whitespace-nowrap">
          <dt className={MUTED}>{label}:</dt>
          <dd className={`font-semibold ${TONE[value]}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
