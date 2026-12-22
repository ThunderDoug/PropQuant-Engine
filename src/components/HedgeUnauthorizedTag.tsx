import { AlertTriangle } from 'lucide-react';
import { findHedgingPolicy } from '../data/firmPolicies';

/** Marca os números de hedge quando a firma não o autoriza (os números continuam). */
export function HedgeUnauthorizedTag({
  firmId,
  firmName,
  className = '',
}: {
  firmId: string | undefined;
  /** Informado quando a tela mistura contas de várias firmas. */
  firmName?: string;
  className?: string;
}) {
  const policy = findHedgingPolicy(firmId);
  if (!policy) return null;
  return (
    <span
      data-testid="hedge-unauthorized"
      title={policy.notice}
      className={`inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold normal-case tracking-normal text-amber-700 dark:text-amber-300 ${className}`}
    >
      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
      {firmName ? `${firmName}: ${policy.badge}` : policy.badge}
    </span>
  );
}
