/**
 * Stage F · Camada de apresentação de status contratuais (F1).
 *
 * Camada PURA entre os status existentes (enum de código `VerificationStatus`,
 * vocabulário do registro de incerteza, cobertura de programas) e a UI.
 *
 * Regras inegociáveis:
 *  - NUNCA altera o enum de código existente (sem `not_applicable` no código).
 *  - `not_applicable` só existe aqui como MAPEAMENTO de apresentação explícito —
 *    nunca é derivado de um status desconhecido.
 *  - Status desconhecido/ausente vira `unknown` (fail-safe) — NUNCA `verified`.
 *  - `technical_default` é sempre apresentado como NÃO contratual.
 *  - Um valor hipotético nunca recebe status `verified` por esta camada.
 */
import type { VerificationStatus } from '../types/quant';

/**
 * Status de apresentação suportados — cobre os status realmente presentes nos
 * dados-fonte: enum de código (7), vocabulário do registro (technical_default,
 * unresolved, resolved) e ownerStatus (needs_user_authorization), mais os
 * mapeados partially_verified (cobertura 'partial') e not_applicable.
 */
export type PresentationStatus =
  | 'verified'
  | 'partially_verified'
  | 'conflict'
  | 'unresolved'
  | 'needs_user_authorization'
  | 'technical_default'
  | 'not_applicable'
  | 'missing'
  | 'historical'
  | 'user_assumed'
  | 'calibrated'
  | 'unknown';

export interface PresentationStatusMeta {
  /** Rótulo curto (pt-BR) exibido no badge. */
  label: string;
  /** Semântica completa — tooltip/title do badge. */
  description: string;
  /**
   * Uso contratual deste status:
   *  - 'allowed': valor pode alimentar presets contratuais (sujeito à validação).
   *  - 'conditional': uso condicionado (ex.: precisa de autorização do usuário).
   *  - 'blocked': NUNCA pode virar valor contratual sem fonte nova.
   *  - 'none': o campo não se aplica — distinto de desconhecido.
   */
  contractualUse: 'allowed' | 'conditional' | 'blocked' | 'none';
  /** Regra oficial? `technical_default` e `not_applicable` são sempre false. */
  isOfficialRule: boolean;
  tone: 'green' | 'amber' | 'red' | 'slate' | 'blue' | 'violet';
  /** Classes Tailwind canônicas do badge (fonte única para a UI). */
  className: string;
}

const TONE_CLASSES: Record<PresentationStatusMeta['tone'], string> = {
  green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  red: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30',
  slate: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30',
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30',
};

function meta(
  label: string,
  description: string,
  contractualUse: PresentationStatusMeta['contractualUse'],
  isOfficialRule: boolean,
  tone: PresentationStatusMeta['tone'],
): PresentationStatusMeta {
  return { label, description, contractualUse, isOfficialRule, tone, className: TONE_CLASSES[tone] };
}

/**
 * Metadados canônicos por status de apresentação — fonte única de rótulo,
 * semântica e classes. A UI nunca redefine status logicamente por conta própria.
 */
export const PRESENTATION_STATUS_META: Record<PresentationStatus, PresentationStatusMeta> = {
  verified: meta(
    'Verificado',
    'Evidência oficial de suporte ao valor registrado. Pode alimentar presets contratuais, sujeito à validação existente.',
    'allowed',
    true,
    'green',
  ),
  partially_verified: meta(
    'Parcialmente Verificado',
    'Alguns campos têm evidência oficial, mas o programa/configuração permanece incompleto — os campos ausentes estão listados.',
    'conditional',
    true,
    'amber',
  ),
  conflict: meta(
    'Conflito',
    'Fontes oficiais divergem ou a evidência não estabelece qual regra controla. Nenhum valor é selecionado automaticamente.',
    'blocked',
    false,
    'red',
  ),
  unresolved: meta(
    'Não Resolvido',
    'A evidência disponível não estabelece um valor contratual. Nenhum valor assumido é exibido como contratual.',
    'blocked',
    false,
    'amber',
  ),
  needs_user_authorization: meta(
    'Requer Autorização',
    'O valor/ação exige autorização explícita do usuário. Nunca tratado como autorizado por padrão.',
    'conditional',
    false,
    'violet',
  ),
  technical_default: meta(
    'Padrão Técnico · não contratual',
    'Default técnico de sistema para fins operacionais — NÃO é regra contratual oficial. Exibido explicitamente como não contratual.',
    'blocked',
    false,
    'slate',
  ),
  not_applicable: meta(
    'Não Aplicável',
    'O campo contratual não se aplica a este programa — distinto de desconhecido ou informação ausente.',
    'none',
    false,
    'slate',
  ),
  missing: meta(
    'Dados Ausentes',
    'Nenhuma fonte publica a regra para este campo. Ausência de informação — nunca preenchida com default silencioso.',
    'blocked',
    false,
    'red',
  ),
  historical: meta(
    'Histórico',
    'Registro histórico preservado — pode não refletir a vigência atual.',
    'conditional',
    false,
    'slate',
  ),
  user_assumed: meta(
    'Premissa Usuário',
    'Valor assumido pelo usuário (não é evidência oficial).',
    'conditional',
    false,
    'blue',
  ),
  calibrated: meta(
    'Calibrado',
    'Derivado de dataset com método documentado — NÃO é verificado contratual.',
    'conditional',
    false,
    'blue',
  ),
  unknown: meta(
    'Não Classificado',
    'Status desconhecido ou ausente — fail-safe: nunca exibido como verificado.',
    'blocked',
    false,
    'slate',
  ),
};

/** Falha segura: qualquer entrada não reconhecida vira `unknown` (nunca `verified`). */
export function toPresentationStatus(raw: unknown): PresentationStatus {
  if (typeof raw === 'string' && raw in PRESENTATION_STATUS_META) {
    return raw as PresentationStatus;
  }
  return 'unknown';
}

/**
 * Enum de código `VerificationStatus` → apresentação.
 * `unverified` mapeia para `unresolved` (evidência não estabelece o valor);
 * valores fora do enum nunca viram `verified`.
 */
export function mapVerificationStatus(status: VerificationStatus | string | null | undefined): PresentationStatus {
  switch (status) {
    case 'verified':
      return 'verified';
    case 'conflict':
      return 'conflict';
    case 'missing':
      return 'missing';
    case 'historical':
      return 'historical';
    case 'user_assumed':
      return 'user_assumed';
    case 'calibrated':
      return 'calibrated';
    case 'unverified':
      return 'unresolved';
    default:
      return 'unknown';
  }
}

/** Vocabulário do registro de incerteza (`currentStatus`) → apresentação. */
export function mapRegisterCurrentStatus(status: string | null | undefined): PresentationStatus {
  switch (status) {
    case 'conflict':
      return 'conflict';
    case 'missing':
      return 'missing';
    case 'technical_default':
      return 'technical_default';
    case 'unresolved':
      return 'unresolved';
    case 'resolved':
      // Resolução documentada com evidência (ex.: Direct25K $1.000) — decisão
      // histórica preservada no registro; o VALOR é sustentado por fontes.
      return 'verified';
    default:
      return 'unknown';
  }
}

/**
 * `ownerStatus` do registro → apresentação (sobrepõe o currentStatus quando
 * exige ação do usuário). Retorna null quando o ownerStatus não muda a leitura.
 */
export function mapOwnerStatus(ownerStatus: string | null | undefined): PresentationStatus | null {
  if (ownerStatus === 'needs_user_authorization') return 'needs_user_authorization';
  return null;
}

/** Status de cobertura do programa (coverage JSON: verified/partial/conflict). */
export function mapProgramCoverageStatus(status: string | null | undefined): PresentationStatus {
  switch (status) {
    case 'verified':
      return 'verified';
    case 'partial':
      return 'partially_verified';
    case 'conflict':
      return 'conflict';
    default:
      return 'unknown';
  }
}

/**
 * Status de apresentação de uma entrada do registro: ownerStatus
 * `needs_user_authorization` prevalece; caso contrário o currentStatus.
 */
export function presentRegisterStatus(
  currentStatus: string | null | undefined,
  ownerStatus: string | null | undefined,
): PresentationStatus {
  return mapOwnerStatus(ownerStatus) ?? mapRegisterCurrentStatus(currentStatus);
}

/**
 * MAPEAMENTO EXPLÍCITO de `not_applicable` — único caminho de criação deste
 * status. Nunca derivado de unknown/missing (que permanecem distintos).
 */
export function notApplicable(reason: string): { status: PresentationStatus; reason: string } {
  return { status: 'not_applicable', reason };
}

/**
 * Status de apresentação de um preset (espelha a semântica histórica do badge
 * do PropFirmsModule: incompleto ou `missing` → 'missing'; senão o enum).
 */
export function presentPresetContractStatus(
  status: VerificationStatus | string | null | undefined,
  isCompleteForSimulation: boolean,
): PresentationStatus {
  if (!isCompleteForSimulation || status === 'missing') return 'missing';
  return mapVerificationStatus(status);
}

/** Badge legado `{label, className}` — delega à camada de apresentação. */
export function presentationBadge(
  status: PresentationStatus,
): { label: string; className: string } {
  const m = PRESENTATION_STATUS_META[status];
  return { label: m.label, className: m.className };
}

/** Rótulo curto de um tamanho de conta para apresentação. */
export function accountSizeLabel(accountSize: number | null): string {
  if (accountSize === null) return 'Todos os tamanhos';
  return `$${(accountSize / 1000).toLocaleString('en-US')}K`;
}
