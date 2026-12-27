/**
 * R3.7 · UI de validação de entrada.
 *
 * - `NumericField`: o valor digitado é guardado como TEXTO e convertido com
 *   `parseNumericInput`. Campo vazio devolve `null` (≠ `0`), então "não
 *   informei" nunca vira "informei zero". Texto não numérico devolve `null` e o
 *   campo mostra erro no próprio lugar.
 * - `InputIssuesPanel`: lista os erros de campo (bloqueiam a simulação) e os
 *   avisos (ajustes divulgados: piso contratual, padrão do motor).
 */
import type { InputIssue, InputNotice } from '../../utils/quant/inputValidation';

export function NumericField({
  id,
  label,
  raw,
  onRawChange,
  min,
  max,
  step,
  hint,
  unit,
}: {
  id: string;
  label: string;
  raw: string;
  onRawChange: (raw: string) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  unit?: string;
}) {
  const trimmed = raw.trim();
  const empty = trimmed === '';
  const invalidFormat = !empty && Number.isNaN(Number(trimmed.replace(',', '.')));
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] text-slate-500 dark:text-slate-400">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={raw}
        min={min}
        max={max}
        step={step}
        aria-invalid={empty || invalidFormat}
        aria-describedby={empty || invalidFormat ? `${id}-error` : undefined}
        onChange={(e) => onRawChange(e.target.value)}
        className={`mt-1 h-9 w-full rounded-lg border bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:outline-none dark:bg-[#0B0F17] dark:text-slate-100 ${
          empty || invalidFormat
            ? 'border-rose-400 focus:border-rose-500 dark:border-rose-700'
            : 'border-slate-300 focus:border-emerald-500 dark:border-slate-700'
        }`}
      />
      {empty ? (
        <p id={`${id}-error`} className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400">
          informe um número{unit ? ` (${unit})` : ''} — vazio não é zero
        </p>
      ) : invalidFormat ? (
        <p id={`${id}-error`} className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400">
          &quot;{raw}&quot; não é um número
        </p>
      ) : hint ? (
        <p className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

const codeLabel: Record<InputIssue['code'], string> = {
  missing: 'ausente',
  not_a_number: 'não numérico',
  not_finite: 'não finito',
  below_minimum: 'abaixo do mínimo',
  above_maximum: 'acima do máximo',
  not_integer: 'não inteiro',
  wrong_type: 'tipo errado',
  not_allowed: 'valor não permitido',
};

/**
 * Painel de bloqueio: erros de campo que impedem a simulação. Nunca mostra
 * resultado ao lado de um erro — o número não existe.
 */
export function InputIssuesPanel({
  issues,
  notices,
  title = 'Entrada inválida — simulação não executada',
}: {
  issues: readonly InputIssue[];
  notices?: readonly InputNotice[];
  title?: string;
}) {
  if (issues.length === 0) return null;
  return (
    <section
      data-testid="input-issues-panel"
      className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-[11px] text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
    >
      <h4 className="mb-1 text-xs font-semibold">{title}</h4>
      <ul className="space-y-0.5">
        {issues.map((issue) => (
          <li key={`${issue.field}:${issue.code}`} data-field={issue.field} data-code={issue.code}>
            <span className="font-semibold">{issue.label}</span> · {issue.message}{' '}
            <span className="opacity-70">({codeLabel[issue.code]}; aceito: {issue.expected})</span>
          </li>
        ))}
      </ul>
      {notices && notices.length > 0 ? <NoticeList notices={notices} /> : null}
    </section>
  );
}

/**
 * Avisos de ajuste aplicado (piso contratual, padrão documentado). Não bloqueiam.
 */
export function NoticeList({ notices }: { notices: readonly InputNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <div data-testid="input-notices" className="mt-1">
      <p className="font-semibold">Ajustes divulgados:</p>
      <ul className="space-y-0.5 opacity-90">
        {notices.map((notice) => (
          <li key={`${notice.field}:${notice.message}`} data-field={notice.field} data-kind={notice.kind}>
            <span className="font-semibold">{notice.label}</span> · {notice.message}
            {notice.from !== undefined || notice.to !== undefined
              ? ` (${notice.from ?? '—'} → ${notice.to ?? '—'})`
              : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Avisos sem erro (ex.: piso contratual aplicado com entrada válida). */
export function InputNoticesPanel({ notices }: { notices: readonly InputNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <section
      data-testid="input-notices-panel"
      className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <NoticeList notices={notices} />
    </section>
  );
}
