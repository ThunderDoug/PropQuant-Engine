/**
 * Políticas por firma: disponibilidade comercial, hedge e cobertura do modelo.
 *
 * Ficam no código, e não no preset, de propósito: o catálogo é salvo no
 * navegador, texto novo no preset não chega a quem já o tem salvo sem mudança
 * de versão, e presets editados pelo usuário nunca são sobrescritos.
 *
 * Artigos de help.topstep.com conferidos em 2026-12-22; Termos de Uso lidos em
 * 2026-12-21. Ver docs/audit/topstep-2026-12-auditoria.md. Lucid Trading e
 * Funding Pips conferidas em 2026-12-22: docs/audit/unified-contractual-reconciliation.md.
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
  {
    firmId: 'lucid-trading',
    status: 'blocked_contractual_input',
    badge: 'Hedge sem autorização',
    notice:
      'a Lucid proíbe todas as formas de hedge, inclusive entre contas suas, entre usuários e entre mesas diferentes. A corretora pessoal externa não é citada pelo nome, mas a lista não é exaustiva e nada a autoriza. A violação pode voltar o saldo ao do dia anterior e, na reincidência, encerrar a conta. Só faça com confirmação escrita da Lucid.',
    sourceUrls: ['https://support.lucidtrading.com/en/articles/11404734-prohibited-hedging'],
    openQuestion:
      'Does the Prohibited Hedging rule ("all forms of hedging, including but not limited to") cover a position held in a personal account at an outside retail broker, opposite to the one open in a Lucid account? Is the answer the same for LucidPro, LucidFlex, LucidDaily and LucidDirect, in evaluation and funded accounts?',
  },
  {
    firmId: 'funding-pips',
    status: 'blocked_contractual_input',
    badge: 'Hedge sem autorização',
    notice:
      'os termos da Funding Pips proíbem hedge e posições opostas entre contas na empresa ou em outros provedores, o que alcança a corretora externa. A violação pode custar a conta, os saques e a taxa.',
    sourceUrls: ['https://fundingpips.com/terms-and-conditions'],
    openQuestion:
      'Do T&C section 9 and Appendix B section 3 ("Opening opposing positions across accounts held with the Company or other providers") prohibit an opposite position in a personal account at an outside retail broker in every program and phase?',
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

// ---------------------------------------------------------------------------
// Lucid Trading: cada programa tem a própria cobertura; nada é herdado entre eles.
// ---------------------------------------------------------------------------

const LUCID_COMMON_COVERAGE: readonly FeatureCoverage[] = [
  {
    feature: 'Proibição de hedge: o motor calcula o hedge externo mesmo sem autorização',
    materialId: 'hedge_authorization',
    support: 'not_implemented',
    note: 'os números continuam, marcados como não autorizados',
  },
  {
    feature: 'Limite de contratos',
    materialId: 'contract_limits',
    support: 'not_implemented',
    note: 'a barra só avisa quando o lote passa do limite; as simulações não cortam',
    short: 'limite de contratos',
  },
  {
    feature: 'Zeragem às 16:45 ET e passagem para conta Live',
    support: 'not_implemented',
    short: 'horário de zeragem e conta Live',
  },
];

const LUCID_SCALE_DLL: FeatureCoverage = {
  feature: 'LucidScale: daily loss de 60% do maior lucro de fechamento depois do Initial Trail Balance',
  materialId: 'lucidscale_dll',
  support: 'not_implemented',
  note: 'o motor mantém o valor fixo inicial',
  short: 'daily loss LucidScale',
};

const LUCID_MODEL_COVERAGE: Record<string, readonly FeatureCoverage[]> = {
  lucidflex: [
    { feature: 'Piso em inicial + $100 após o 1º saque e lucro líquido positivo por ciclo', support: 'supported' },
    {
      feature: 'Scaling Plan da conta funded',
      materialId: 'flex_scaling',
      support: 'not_implemented',
      short: 'Scaling Plan do LucidFlex',
    },
    {
      feature: 'Limite de 5 saques antes da conta Live',
      materialId: 'flex_payout_limit',
      materialDomain: 'payout',
      support: 'not_implemented',
      short: 'limite de 5 saques',
    },
    ...LUCID_COMMON_COVERAGE,
  ],
  lucidpro: [
    { feature: 'Meta de lucro e consistência de 40% por ciclo de saque', support: 'supported' },
    {
      feature: 'Teto de saque maior a partir do 2º',
      materialId: 'payout_cap_by_number',
      materialDomain: 'payout',
      support: 'supported_with_limitations',
      note: 'usa sempre o teto do 1º saque (conservador)',
      short: 'teto por número do saque (usa sempre o menor)',
    },
    LUCID_SCALE_DLL,
    ...LUCID_COMMON_COVERAGE,
  ],
  luciddirect: [
    { feature: 'Metas de lucro (1º ciclo e seguintes) e consistência de 20% por ciclo', support: 'supported' },
    {
      feature: 'Teto de saque maior no 4º e no 5º',
      materialId: 'payout_cap_by_number',
      materialDomain: 'payout',
      support: 'supported_with_limitations',
      note: 'usa sempre o teto dos saques 1 a 3 (conservador); do 6º em diante não há teto publicado',
      short: 'teto por número do saque (usa sempre o menor)',
    },
    LUCID_SCALE_DLL,
    ...LUCID_COMMON_COVERAGE,
  ],
};

/** Registro anterior aos programas: os números não batem com o LucidFlex oficial. */
const LUCID_LEGACY_DIVERGENCE: FeatureCoverage = {
  feature:
    'registro legado diverge do LucidFlex oficial (drawdown, consistência e dias mínimos); números preservados para regressão',
  materialId: 'legacy_contract_divergence',
  materialDomain: 'drawdown',
  support: 'blocked_contractual_input',
};

export const FUNDING_PIPS_MODEL_COVERAGE: readonly FeatureCoverage[] = [
  {
    feature: 'Proibição de hedge: o motor calcula o hedge externo mesmo sem autorização',
    materialId: 'hedge_authorization',
    support: 'not_implemented',
    note: 'os números continuam, marcados como não autorizados',
  },
  {
    feature: 'Outros ciclos de saque (Weekly 60% no Standard; On Demand 100%)',
    materialId: 'alternative_payout_cycles',
    materialDomain: 'payout',
    support: 'not_implemented',
    short: 'outros ciclos de saque (On Demand)',
  },
  {
    feature: 'Janela de ±5 min em notícias na conta Master e encerramento por 30 dias sem operar',
    support: 'not_implemented',
    short: 'janela de notícias e inatividade',
  },
  {
    feature: 'Daily loss sobre o maior entre saldo e equity na abertura',
    materialId: 'daily_loss_opening_floating',
    support: 'supported_with_limitations',
    note: 'o Monte Carlo supõe abertura sem posição aberta',
    short: 'daily loss com posição aberta na virada do dia',
  },
];

/** A interface é pt-BR: os avisos consideram um cliente no Brasil. */
const UI_COUNTRY = 'BR';

/** firmId que o formulário dá a um preset a partir do nome da mesa. */
export const firmIdFromName = (name: string) =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Presets personalizados derivam o firmId do nome ("Topstep XFA meu"): é a mesma firma. */
const FIRM_ALIASES: readonly [RegExp, string][] = [
  [/(^|-)top-?step/, 'topstep'],
  [/(^|-)lucid(-|$|trading|flex|pro|daily|direct)/, 'lucid-trading'],
  [/(^|-)funding-?pips/, 'funding-pips'],
];
const policyFirmId = (firmId: string | undefined) =>
  FIRM_ALIASES.find(([pattern]) => firmId && pattern.test(firmId))?.[1] ?? firmId;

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

/** Preset, ou só o firmId quando não há preset (aí vale apenas o que é comum à firma). */
type FirmRef = string | Pick<PropFirmPreset, 'firmId' | 'id'> | undefined;

function lucidCoverage(presetId: string | undefined): readonly FeatureCoverage[] {
  if (presetId === 'lucid-50k-flex') {
    return [LUCID_LEGACY_DIVERGENCE, ...LUCID_MODEL_COVERAGE.lucidflex!];
  }
  const program = /(?:^|-)(lucid(?:flex|pro|direct))-/.exec(presetId ?? '')?.[1];
  const coverage = (program && LUCID_MODEL_COVERAGE[program]) || LUCID_COMMON_COVERAGE;
  // A conta de 25K não tem LucidScale (tabela oficial do LucidDirect: None).
  return presetId?.endsWith('-25k') ? coverage.filter((c) => c !== LUCID_SCALE_DLL) : coverage;
}

export function getModelCoverage(firm: FirmRef): readonly FeatureCoverage[] {
  const [firmId, presetId] = typeof firm === 'object' ? [firm.firmId, firm.id] : [firm, undefined];
  switch (policyFirmId(firmId)) {
    case 'topstep':
      return TOPSTEP_MODEL_COVERAGE;
    case 'lucid-trading':
      return lucidCoverage(presetId);
    case 'funding-pips':
      return FUNDING_PIPS_MODEL_COVERAGE;
    default:
      return [];
  }
}

export function getModelGapsNotice(firm: FirmRef): string | undefined {
  const coverage = getModelCoverage(firm);
  const shorts = (support: FeatureSupport) =>
    coverage.flatMap((c) => (c.support === support && c.short ? [c.short] : [])).join(', ');
  const missing = shorts('not_implemented');
  if (!missing) return undefined;
  const partial = shorts('supported_with_limitations');
  return `Modelo parcial — não são simulados: ${missing}.${partial ? ` Só em parte: ${partial}.` : ''}`;
}

/**
 * Registros salvos (legados) podem listar hedge como estratégia permitida;
 * numa firma que não o autoriza, essas entradas saem.
 */
export function withoutUnauthorizedHedge(firm: PropFirmPreset): PropFirmPreset {
  const strategies = firm.evaluationRules?.permittedStrategies;
  // Entradas que registram a proibição (Funding Pips) ficam.
  const permitsHedge = (s: string) => /hedg/i.test(s) && !/proib/i.test(s);
  if (!findHedgingPolicy(firm.firmId) || !strategies?.some(permitsHedge)) return firm;
  return {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      permittedStrategies: strategies.filter((s) => !permitsHedge(s)),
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
  if (!findHedgingPolicy(firm.firmId) || firm.isCustom || firm.verificationStatus !== 'user_assumed') {
    return undefined;
  }
  return 'Preset oficial editado por você: atualizações do catálogo não são aplicadas a ele. Confira os valores com as regras atuais.';
}
