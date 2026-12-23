/**
 * Políticas por firma: disponibilidade comercial, hedge e cobertura do modelo.
 *
 * Ficam no código, e não no preset, de propósito: o catálogo é salvo no
 * navegador, texto novo no preset não chega a quem já o tem salvo sem mudança
 * de versão, e presets editados pelo usuário nunca são sobrescritos.
 *
 * Artigos de help.topstep.com conferidos em 2026-12-22; Termos de Uso lidos em
 * 2026-12-21. Ver docs/audit/topstep-2026-12-auditoria.md.
 */
import type { PropFirmPreset } from '../types/quant';

/** Mesmos níveis da integração v4 (utils/integration/compatibility). */
export type FeatureSupport =
  | 'supported'
  | 'supported_with_limitations'
  | 'not_implemented'
  | 'blocked_contractual_input';

export interface FeatureCoverage {
  feature: string;
  /** Presente nas lacunas que mudam o resultado: entram na compatibilidade. */
  materialId?: string;
  /** Domínio da lacuna na compatibilidade (padrão: lifecycle). */
  materialDomain?: 'drawdown' | 'lifecycle' | 'payout';
  support: FeatureSupport;
  note?: string;
  /** Rótulo curto do aviso na tela (só o que muda o resultado). */
  short?: string;
}

export interface AvailabilityRestriction {
  firmId: string;
  /** Programa afetado. O preset continua no catálogo (clientes já ativos). */
  program: string;
  countryCode: string;
  countryName: string;
  affects: 'new_customers';
  effectiveFrom: string;
  alternative: string;
  sourceUrl: string;
  checkedAt: string;
}

export type CustomerStanding = 'new' | 'existing';

/**
 * `no_known_restriction` não confirma disponibilidade: só diz que nenhuma
 * restrição foi registrada para aquele país.
 */
export type AvailabilityStatus = 'unavailable' | 'not_affected' | 'no_known_restriction';

export interface HedgingPolicy {
  firmId: string;
  /** Sem autorização escrita da firma, nunca conta como permitido. */
  status: 'blocked_contractual_input';
  badge: string;
  notice: string;
  sourceUrls: string[];
  /** Pergunta a enviar à firma. */
  openQuestion: string;
}

export const AVAILABILITY_RESTRICTIONS: readonly AvailabilityRestriction[] = [
  {
    firmId: 'topstep',
    program: 'Trading Combine',
    countryCode: 'BR',
    countryName: 'Brasil',
    affects: 'new_customers',
    effectiveFrom: '2026-12-15',
    alternative: 'Topstep Challenges: outro programa, sem conta funded, não modelado aqui',
    sourceUrl: 'https://help.topstep.com/en/articles/8284116',
    checkedAt: '2026-12-22',
  },
];

export const HEDGING_POLICIES: readonly HedgingPolicy[] = [
  {
    firmId: 'topstep',
    status: 'blocked_contractual_input',
    badge: 'Hedge sem autorização',
    notice:
      'o hedge com outra conta não tem autorização: os termos proíbem operar em conjunto ou proteger posições com outras contas, inclusive não vinculadas ou de terceiros (o hedge em corretora externa pode ser enquadrado), e manter posições opostas entre contas suas. VPN/VPS também são proibidos. A violação pode encerrar a conta e barrar saques. Só faça com confirmação escrita da Topstep.',
    sourceUrls: [
      'https://help.topstep.com/en/articles/10296582',
      'https://help.topstep.com/en/articles/13747047',
      'https://help.topstep.com/en/articles/11187768',
      'https://www.topstep.com/terms-of-use/',
    ],
    openQuestion:
      'May a trader hold, in a personal account at an outside (non-Topstep) broker, a position opposite to the one open in a $50K Trading Combine or Express Funded Account (for example NQ/MNQ against a US100 CFD) in order to offset risk? Does this fall under "coordinated trading ... including unconnected accounts or third parties" (Prohibited Conduct) or Terms of Use section 27? Is the answer the same for Combine, XFA and Live accounts?',
  },
];

export const TOPSTEP_MODEL_COVERAGE: readonly FeatureCoverage[] = [
  {
    feature: 'Combine $50K: meta, consistência de 55%, mínimo de 2 dias e MLL trailing EOD com trava',
    support: 'supported',
  },
  {
    feature: 'XFA: MLL em $0 após o 1º saque; caminhos Standard e Consistency; teto, mínimo e split',
    support: 'supported',
  },
  {
    feature: 'MLL verificado em tempo real',
    materialId: 'realtime_mll',
    materialDomain: 'drawdown',
    support: 'supported_with_limitations',
    note: 'só com excursão adversa informada; o Monte Carlo padrão não a gera',
    short: 'MLL em tempo real (o Monte Carlo padrão não gera a excursão intradiária)',
  },
  {
    feature: 'Ciclo de saque',
    support: 'supported',
    // Artigo 8284233: o dia do pedido não conta para o ciclo seguinte; o dia de
    // negociação vira às 17h CT.
    note: 'supõe o pedido no fechamento do último dia, antes das 17h CT; depois disso mais um dia fica de fora',
  },
  {
    feature: 'Scaling Plan da XFA (contratos conforme o saldo)',
    materialId: 'xfa_scaling',
    support: 'not_implemented',
    short: 'Scaling Plan da XFA',
  },
  {
    feature: 'Limite de contratos e restrições de volatilidade',
    materialId: 'contract_limits',
    support: 'not_implemented',
    note: 'a barra só avisa quando o lote passa do limite; as simulações não cortam',
    short: 'limite de contratos',
  },
  {
    feature: 'DLL opcional e o teto de saque maior quando comprado junto do Combine',
    support: 'not_implemented',
    short: 'DLL opcional',
  },
  {
    feature: 'Taxa de $30 por saque em ACH ou wire (fora dos EUA, só wire)',
    materialId: 'payout_processing_fee',
    materialDomain: 'payout',
    support: 'not_implemented',
    short: 'taxa de $30 por saque',
  },
  {
    feature: 'Zeragem às 15:10 CT e encerramento da XFA por 30 dias sem operar',
    support: 'not_implemented',
    short: 'horário de zeragem e inatividade',
  },
  {
    feature: 'Resets, Back2Funded, limite de 5 XFAs e Live Funded Account',
    support: 'not_implemented',
  },
  { feature: 'Challenges, Static/Labs e Combine de $500K', support: 'not_implemented' },
  {
    feature: 'Proibição de hedge coordenado: o motor calcula o hedge externo mesmo sem autorização',
    materialId: 'hedge_authorization',
    support: 'not_implemented',
    note: 'os números continuam, marcados como não autorizados',
  },
];

/** A interface é pt-BR: os avisos consideram um cliente no Brasil. */
const UI_COUNTRY = 'BR';

/** firmId que o formulário dá a um preset a partir do nome da mesa. */
export const firmIdFromName = (name: string) =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Presets personalizados derivam o firmId do nome ("Topstep XFA meu"): é a mesma firma. */
const policyFirmId = (firmId: string | undefined) =>
  firmId && /(^|-)top-?step/.test(firmId) ? 'topstep' : firmId;

const findRestriction = (firmId: string | undefined, countryCode: string) =>
  AVAILABILITY_RESTRICTIONS.find(
    (r) => r.firmId === policyFirmId(firmId) && r.countryCode === countryCode
  );

export const findHedgingPolicy = (firmId: string | undefined) =>
  HEDGING_POLICIES.find((p) => p.firmId === policyFirmId(firmId));

/** Para exportações: o arquivo sai do app sem os selos da tela. */
export const isHedgeUnauthorized = (firmName: unknown): boolean =>
  typeof firmName === 'string' && Boolean(findHedgingPolicy(firmIdFromName(firmName)));

const formatDate = (iso: string) => iso.split('-').reverse().join('/');

export function getProgramAvailability(
  firmId: string | undefined,
  countryCode: string,
  standing: CustomerStanding
): AvailabilityStatus {
  if (!findRestriction(firmId, countryCode)) return 'no_known_restriction';
  return standing === 'new' ? 'unavailable' : 'not_affected';
}

export function getAvailabilityNotice(firmId: string | undefined): string | undefined {
  const rule = findRestriction(firmId, UI_COUNTRY);
  if (!rule) return undefined;
  return `${rule.countryName}: desde ${formatDate(rule.effectiveFrom)}, novos clientes não podem comprar o ${rule.program} (${rule.alternative}). Clientes que já eram ativos não são afetados.`;
}

/** Selos curtos para listas e seletores. */
export function getPolicyBadges(firmId: string | undefined): string[] {
  const rule = findRestriction(firmId, UI_COUNTRY);
  return [
    findHedgingPolicy(firmId)?.badge,
    rule ? `Indisponível p/ novos no ${rule.countryName}` : undefined,
  ].filter((badge): badge is string => Boolean(badge));
}

/** Aviso completo da firma: hedge e disponibilidade. */
export function getFirmPolicyAlert(firmId: string | undefined): string | undefined {
  const parts = [findHedgingPolicy(firmId)?.notice, getAvailabilityNotice(firmId)].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export function getModelCoverage(firmId: string | undefined): readonly FeatureCoverage[] {
  return policyFirmId(firmId) === 'topstep' ? TOPSTEP_MODEL_COVERAGE : [];
}

export function getModelGapsNotice(firmId: string | undefined): string | undefined {
  const coverage = getModelCoverage(firmId);
  const shorts = (support: FeatureSupport) =>
    coverage.flatMap((c) => (c.support === support && c.short ? [c.short] : [])).join(', ');
  if (!shorts('not_implemented')) return undefined;
  return `Modelo parcial — não são simulados: ${shorts('not_implemented')}. Só em parte: ${shorts('supported_with_limitations')}.`;
}

/**
 * Registros salvos (legados) podem listar hedge como estratégia permitida;
 * numa firma que não o autoriza, essas entradas saem.
 */
export function withoutUnauthorizedHedge(firm: PropFirmPreset): PropFirmPreset {
  const strategies = firm.evaluationRules?.permittedStrategies;
  if (!findHedgingPolicy(firm.firmId) || !strategies?.some((s) => /hedg/i.test(s))) return firm;
  return {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      permittedStrategies: strategies.filter((s) => !/hedg/i.test(s)),
    },
  };
}

/**
 * Preset oficial editado pelo usuário fica como está nas migrações do catálogo;
 * avisa que correções de regras não chegam a ele.
 */
export function getEditedPresetNotice(
  firm: Pick<PropFirmPreset, 'firmId' | 'isCustom' | 'verificationStatus'>
): string | undefined {
  if (firm.firmId !== 'topstep' || firm.isCustom || firm.verificationStatus !== 'user_assumed') {
    return undefined;
  }
  return 'Preset oficial editado por você: atualizações do catálogo não são aplicadas a ele. Confira os valores com as regras atuais.';
}
