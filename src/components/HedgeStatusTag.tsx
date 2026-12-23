import { AlertTriangle } from 'lucide-react';
import { getHedgingAssessment, type HedgingStatus } from '../data/firmPolicies';

const TONE: Record<HedgingStatus, string> = {
  PROHIBITED: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
  NOT_AUTHORIZED: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  UNVERIFIED: 'border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  PERMITTED: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
};

/** Situação contratual do hedge ao lado dos números, que continuam calculados. */
export function HedgeStatusTag({
  firmId,
  firmName,
  className = '',
}: {
  firmId: string | undefined;
  /** Informado quando a tela mistura contas de várias firmas. */
  firmName?: string;
  className?: string;
}) {
  if (!firmId) return null;
  const { status, badge, notice } = getHedgingAssessment(firmId);
  return (
    <span
      data-testid="hedge-status"
      data-status={status}
      title={notice}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-sans text-[10px] font-semibold normal-case tracking-normal ${TONE[status]} ${className}`}
    >
      {status !== 'PERMITTED' && <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />}
      {firmName ? `${firmName}: ${badge}` : badge}
    </span>
  );
}
