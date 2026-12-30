import { PAYOUT_CASH_DISCLOSURE, type PayoutCashFigures } from '../utils/payoutCash';
import { formatUsd } from '../utils/quantEngine';

const SCOPE_LABELS: Record<PayoutCashFigures['scope'], string> = {
  mc_mean_per_run: 'média por jornada',
  daily_total: 'total da simulação',
};

/** As quatro grandezas do saque, lado a lado e com o aviso que as separa. */
export function PayoutCashPanel({ figures }: { figures: PayoutCashFigures }) {
  const items: Array<[string, number | null]> = [
    ['Débito bruto na conta da mesa', figures.grossAccountDebitUsd],
    ['Recebimento líquido do trader', figures.netPayoutReceiptUsd],
    ['Resultado no caixa externo', figures.externalCashNetUsd],
    ['Equity de trading final', figures.endingTradingEquityUsd],
  ];
  return (
    <section
      aria-label="Saques e caixa"
      data-testid="payout-cash-panel"
      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
    >
      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
        Saques e caixa ({SCOPE_LABELS[figures.scope]})
      </h3>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {value === null ? 'não registrado' : formatUsd(value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{PAYOUT_CASH_DISCLOSURE}</p>
    </section>
  );
}
