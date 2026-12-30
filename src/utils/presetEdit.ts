import type { PropFirmPreset } from '../types/quant';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Igualdade estrutural; chave ausente e chave `undefined` contam como iguais. */
function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, i) => isSame(value, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => isSame(a[k], b[k]));
  }
  return false;
}

function merge(previous: unknown, baseline: unknown, edited: unknown, key?: string): unknown {
  if (isSame(baseline, edited)) return previous;
  if (!isRecord(previous) || !isRecord(baseline) || !isRecord(edited)) return edited;
  // Valor contratual é atômico: um valor novo não herda o 'verified' do antigo.
  if ('value' in edited && 'status' in edited) return edited;
  // Trocar o método de drawdown troca a regra inteira: trava e flags não valem para outro método.
  if (key === 'maxDrawdown' && baseline.methodology !== edited.methodology) return edited;

  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(previous), ...Object.keys(edited)])) {
    const value = merge(previous[k], baseline[k], edited[k], k);
    if (value !== undefined) out[k] = value;
  }
  return out;
}

/**
 * Merge de 3 vias para o formulário de edição, que só mostra parte do preset.
 *
 * `baseline` é o que o formulário geraria sem nenhuma alteração e `edited` o que
 * gerou com as alterações. Onde os dois coincidem o usuário não mexeu, então
 * vale `previous` — inclusive o que o formulário nem conhece (flags de
 * drawdown, fontes, assinatura, % máximo de saque, limites de posição…).
 */
export function mergeFormEdit(
  previous: PropFirmPreset,
  baseline: PropFirmPreset,
  edited: PropFirmPreset
): PropFirmPreset {
  if (isSame(baseline, edited)) return previous;
  const merged = merge(previous, baseline, edited) as PropFirmPreset;
  // Teto digitado vale para todos os saques: a tabela por número do saque sai.
  if (!isSame(baseline.fundedRules.maxPayoutUsd, edited.fundedRules.maxPayoutUsd)) {
    merged.fundedRules = { ...merged.fundedRules, payoutCapSchedule: undefined };
  }
  return {
    ...merged,
    // Qualquer alteração vira premissa do usuário, que a migração do catálogo preserva.
    verificationStatus: edited.verificationStatus,
    contractVersion: edited.contractVersion,
    // Renomear um preset oficial não muda a firma (os avisos dela continuam valendo).
    firmId: previous.isCustom ? edited.firmId : previous.firmId,
  };
}
