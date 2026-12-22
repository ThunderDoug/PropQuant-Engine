/**
 * Reconciliação FP × Stage H — evidência estruturada + registros de PROGRAMA do
 * Funding Pips para o catálogo contratual (Stage C/E architecture).
 *
 * Escopo autorizado (missão): nível de PROGRAMA + EVIDÊNCIA apenas —
 * NENHUM account-size record e NENHUM preset gerado (presets FP seguem
 * canônicos em propFirms2026.ts). Fontes: pesquisa oficial de 2026-12-21
 * (T&C, páginas de programa, trading-objectives, blog) + leads third-party
 * (nunca estabelecem regra sozinhos). Registros por programa com ids ÚNICOS
 * (D3 proíbe o mesmo id em dois programas) e excerpt específico do programa
 * (objetos de evidência nunca copiados entre escopos).
 *
 * Verificação: campos materiais permanecem NÃO verificados (decisão 1) —
 * os sharedRules usam 'verified' apenas onde a auditoria FP verificou o
 * aspecto; `dailyLossMethodology: 'max_balance_equity'` é default TÉCNICO
 * (decisão 3A) e fica 'unverified' para nunca promover.
 */
import { makeEvidence } from '../utils/contractualCatalog.ts';
import type {
  ContractualEvidence,
  ContractualHistoryEntry,
  CoverageEntry,
  PropFirmProgram,
  ScopedRuleValue,
} from '../types/contractualCatalog.ts';
import type { ConsistencyMethodology, VerificationStatus } from '../types/quant.ts';

export const FUNDING_PIPS_FIRM_ID = 'funding-pips';
export const FUNDING_PIPS_STD_PROGRAM_ID = 'funding-pips-std';
export const FUNDING_PIPS_PRO_PROGRAM_ID = 'funding-pips-pro';
const CONTRACT_VERSION = '2026.11';
const COLLECTED_AT = '2026-12-21';
const SIZES = [5000, 10000, 25000, 50000, 100000, 200000];

function sv<T>(
  value: T | null,
  status: VerificationStatus,
  evidenceRefs: string[],
): ScopedRuleValue<T> {
  return { value, status, evidenceRefs, collectedAt: COLLECTED_AT };
}

// ---------------------------------------------------------------------------
// Evidência por programa (ids únicos globais; excerpt específico do programa)
// ---------------------------------------------------------------------------

const STD_EVIDENCE: ContractualEvidence[] = [
  makeEvidence({
    id: 'fp-ev-std-terms-2026-12',
    scope: 'program',
    sourceType: 'official_terms',
    sourceUrl: 'https://fundingpips.com/terms-and-conditions',
    sourceTitle: 'Funding Pips — Terms & Conditions (§§5.2/8/9, Appendices A/B)',
    sourceExcerpt:
      '§8(a): Maximum Loss — 2-Step Standard 10% (static, equity based). §8(b): Daily Loss — 2-Step Standard 3% or 5% depending on the selected configuration; baseline = higher of account balance or equity at 00:00 CEST, equity-based calculation. §8(c): Profit Targets — Phase 1 8%, Phase 2 5%. §8(d): Min Trading Days — no minimum with 3% daily loss; 3 days with 5%. §5.2: Bi-Weekly reward scheme (80% split, request once every 2nd consecutive reward). Appendix B: hedging, arbitrage, HFT, tick scalping, copy trading, news/gap trading prohibited. Fee refund at 4th reward (Standard only, per official blog).',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-std-page-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/2-step-standard',
    sourceTitle: 'Funding Pips — 2-Step Standard',
    sourceExcerpt:
      '2-Step Standard: 10% Maximum Drawdown (static), 3%/5% Daily Loss (configuration dependent), Phase 1 target 8% / Phase 2 target 5%, Minimum Trading Days 3 per phase (both phases), Bi-Weekly profit split, $349 for the 50K account (3% configuration list price at collection), Swap Free add-on +10% on the Master account. Program page corroborates the T&C table for Standard.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-std-objectives-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/trading-objectives',
    sourceTitle: 'Funding Pips — Trading Objectives',
    sourceExcerpt:
      'On Demand payout: 100% of the profit split, 35% consistency requirement, 7 qualifying days with minimum daily profit of 0.5% of account size, Striking threshold 1% of profit per trade idea. Bi-Weekly schemes: 80% split (95% requires 3 profitable days). News trading restricted ±5 minutes around listed events (exempt ≥5h before). Swing add-on (+10% on Master) for overnight/weekend holding; without it positions auto-close 20:45–21:00 UTC. 30 days inactivity breach. Leverage FX 1:100, Metals 1:30, Energies 1:10, Indices 1:20, Crypto 1:2.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-std-blog-2026-12',
    scope: 'program',
    sourceType: 'official_faq',
    sourceUrl: 'https://fundingpips.com/blog',
    sourceTitle: 'Blog oficial Funding Pips',
    sourceExcerpt:
      'Official posts (Dec/2026): evaluation fee refund applies ONLY to 2-Step Standard, at the 4th reward (Pro has no refund). Reset/repurchase pricing within 7 days: 12% (Phase 2), 10% (Phase 1) and 7% (Funded) of the account size. Without the Swing add-on, positions are auto-closed 20:45–21:00 UTC during summer schedule. The 35% consistency rule is scoped to On Demand only. Aug/Sep 2026 posts document rule changes (minimum trading days, risk-per-trade-idea removal) whose exact effective dates CONFLICT across sources.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-std-home-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/',
    sourceTitle: 'Funding Pips — homepage',
    sourceExcerpt:
      'Homepage (marketing, dec/2026): 2-Step Flex headline 12% maximum loss / 2% daily loss / 3% target / 12% static floor; $5K from $74 (Flex); LABS001 $100K for $99. Marketing copy CONFLICTS with the T&C/objectives figures for Flex P2 target (6% vs 8%) — conflict preserved, never resolved by marketing. Prices are entry-point claims, not full price tables.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-std-lead-rules-2026-12',
    scope: 'program',
    sourceType: 'third_party_lead',
    sourceUrl: 'https://bestprops.com/fundingpips-evaluation-rules/',
    sourceTitle: 'bestprops — Funding Pips evaluation rules (lead)',
    sourceExcerpt:
      'Third-party lead (não estabelece regra): tabela completa de modelos; confirma baseline do daily loss como maior entre saldo e equity; lot caps 20/trade (1 crypto); afirma min days 0 para Pro a partir de 26/Ago/2026 — CONFLITA com proptradingvibes/prop-memo (28/Set/2026). Útil apenas para direcionar re-verificação.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
    verificationNotes:
      'third_party_lead: nunca estabelece regra sozinho (Stage D). Conflito de data do Pro minDays preservado.',
  }),
  makeEvidence({
    id: 'fp-ev-std-lead-prices-2026-12',
    scope: 'program',
    sourceType: 'third_party_lead',
    sourceUrl: 'https://prop-memo.com/en/firms/fundingpips',
    sourceTitle: 'prop-memo — Funding Pips (lead)',
    sourceExcerpt:
      'Third-party lead: lista de preços de 12/Out/2026 — Standard $36–$544 (config 3%) e $44–$652 (config 5%); Pro $33–$919; mudança de 28/Set/2026 (minDays 0, remoção de Risk Per Trade Idea/Striking/concentration, daily loss selecionável) — CONFLITA com a data 26/Ago/2026 de outras fontes. Preço por configuração diária NÃO resolvido.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
    verificationNotes: 'third_party_lead: nunca estabelece regra sozinho; preços e datas de mudança não verificados; conflitos preservados.',
  }),
];

const PRO_EVIDENCE: ContractualEvidence[] = [
  makeEvidence({
    id: 'fp-ev-pro-terms-2026-12',
    scope: 'program',
    sourceType: 'official_terms',
    sourceUrl: 'https://fundingpips.com/terms-and-conditions',
    sourceTitle: 'Funding Pips — Terms & Conditions (§§5.2/8/9, Appendices A/B)',
    sourceExcerpt:
      '§8(a): Maximum Loss — 2-Step Pro 6% (static, equity based). §8(b): Daily Loss — 2-Step Pro 3%; baseline = higher of account balance or equity at 00:00 CEST, equity-based calculation. §8(c): Profit Targets — Phase 1 6%, Phase 2 6%. §8(d): Min Trading Days — none for Pro (current text). §5.2: Weekly reward scheme, once per reward cycle; profit split up to 100%; On Demand 100% with 35% consistency + 7 qualifying days ≥0.5% and Striking 1%; Weekly 60% split tier exists in the text without published conditions. Appendix B: hedging, arbitrage (hedge/latency), HFT, tick scalping, copy trading, news/gap trading, opposite-account trading prohibited.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-pro-page-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/2-step-pro',
    sourceTitle: 'Funding Pips — 2-Step Pro',
    sourceExcerpt:
      '2-Step Pro: 6% Maximum Loss, 3% Daily Loss, Phase 1 target 6% / Phase 2 target 6%, Minimum Trading Days 0, Weekly profit split, $249 for the 50K account, profit split up to 100%. Program page corroborates the T&C table for Pro and the weekly cadence.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-pro-objectives-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/trading-objectives',
    sourceTitle: 'Funding Pips — Trading Objectives',
    sourceExcerpt:
      'On Demand payout: 100% of the profit split, 35% consistency requirement (best day vs net profit), 7 qualifying days with minimum daily profit of 0.5% of account size, Striking threshold 1% of profit per trade idea (NOT modeled — C-7). Weekly schemes: Pro 80% base / up to 100%; the 60% tier has no published eligibility. News trading restricted ±5 minutes around listed events. Swing add-on +10% for overnight/weekend; 30 days inactivity breach.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-pro-blog-2026-12',
    scope: 'program',
    sourceType: 'official_faq',
    sourceUrl: 'https://fundingpips.com/blog',
    sourceTitle: 'Blog oficial Funding Pips',
    sourceExcerpt:
      'Official posts (Dec/2026): Pro does NOT receive the evaluation fee refund (refund is Standard-only at the 4th reward). Minimum trading days for Pro dropped to 0 in the Aug/Sep 2026 change window — the exact effective date (26/Ago vs 28/Set/2026) CONFLICTS across sources and is preserved as a conflict. Reset/repurchase within 7 days: 10% (Phase 1) / 7% (Funded) for Pro. The 35% consistency rule is scoped to On Demand only.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-pro-home-2026-12',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://fundingpips.com/',
    sourceTitle: 'Funding Pips — homepage',
    sourceExcerpt:
      'Homepage (marketing, dec/2026): Pro headline "up to 100% profit split"; $5K entry prices from $74 (Flex marketing); LABS001 $100K $99. Marketing claims do NOT establish the Pro split schedule (80% base + On Demand 100% + 60% tier) — conflicts with T&C §5.2 preserved.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
  }),
  makeEvidence({
    id: 'fp-ev-pro-lead-rules-2026-12',
    scope: 'program',
    sourceType: 'third_party_lead',
    sourceUrl: 'https://proptradingvibes.com/blog/fundingpips-rules',
    sourceTitle: 'proptradingvibes — Funding Pips rules (lead)',
    sourceExcerpt:
      'Third-party lead (não estabelece regra): Pro minDays 0 a partir de 28/Set/2026 (CONFLITA com 26/Ago/2026 de bestprops); Standard 10% target discontinued 24/Jul/2026; trade ideas acima de 60% exigiriam 4 dias lucrativos antes de recompensas (legado, não confirmado nas fontes oficiais atuais).',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
    verificationNotes: 'third_party_lead: nunca estabelece regra sozinho; datas de vigência em conflito preservadas (nunca por cronologia).',
  }),
  makeEvidence({
    id: 'fp-ev-pro-lead-cycles-2026-12',
    scope: 'program',
    sourceType: 'third_party_lead',
    sourceUrl: 'https://copygram.app',
    sourceTitle: 'copygram — Funding Pips payout cycles (lead)',
    sourceExcerpt:
      'Third-party lead: Standard weekly 60% / bi-weekly 80% / on-demand 100%; Pro weekly 80% / on-demand 100%; On Demand = pedido a qualquer momento com 35% + incrementos de 0.5% até 100%, 7 dias qualificados ≥0.5%, Striking 1%. Corrobora parcialmente o T&C; o tier semanal 60% continua SEM condições publicadas.',
    collectedAt: COLLECTED_AT,
    appliesToAccountSizes: [...SIZES],
    verificationNotes: 'third_party_lead: nunca estabelece regra sozinho; corroboração de ciclos; nunca substitui o T&C.',
  }),
];

// ---------------------------------------------------------------------------
// Programas (regras compartilhadas por fase + evidência + histórico)
// ---------------------------------------------------------------------------

const STD_PERMITTED = [
  'Discretionário/manual com gestão de risco ≤1% por trade-idea (guideline App. A)',
  'Swing trading via add-on Swing (+10% no Master) para overnight/weekend',
  'News trading fora da janela ±5 min de eventos listados (≥5h antes é isento)',
];

const PRO_PERMITTED = [
  'Discretionário/manual com gestão de risco ≤1% por trade-idea (guideline App. A)',
  'Swing trading via add-on Swing (+10% no Master) para overnight/weekend',
  'News trading fora da janela ±5 min de eventos listados (≥5h antes é isento)',
];

function makeHistoryEntry(
  programId: string,
  summary: string,
): ContractualHistoryEntry {
  return {
    id: `h-fp-${programId}-2026-12-21`,
    subject: {
      kind: 'program',
      key: {
        firmId: FUNDING_PIPS_FIRM_ID,
        programId,
        contractVersion: CONTRACT_VERSION,
      },
    },
    contractVersion: CONTRACT_VERSION,
    recordedAt: COLLECTED_AT,
    changeSummary: summary,
  };
}

export const FUNDING_PIPS_STD_PROGRAM: PropFirmProgram = {
  firmId: FUNDING_PIPS_FIRM_ID,
  programId: FUNDING_PIPS_STD_PROGRAM_ID,
  programName: 'Funding Pips 2-Step Standard',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: '2026-11-01',
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...SIZES],
  sharedRules: {
    // §8a: 10% static (equity based) — verificado na auditoria FP.
    drawdownMethodology: sv('static', 'verified', ['fp-ev-std-terms-2026-12']),
    drawdownBasis: sv('equity', 'verified', ['fp-ev-std-terms-2026-12']),
    // §8b: base = maior(saldo, equity) às 00:00 CEST — modelado como
    // max_balance_equity (3A). DEFAULT TÉCNICO: o valor do enum é o nosso
    // modelo da fórmula oficial; os limites 3%/5% são não verificados ⇒
    // NUNCA 'verified' aqui.
    dailyLossMethodology: sv('max_balance_equity', 'unverified', [
      'fp-ev-std-terms-2026-12',
    ]),
    breachMode: sv('hard', 'verified', ['fp-ev-std-terms-2026-12']),
    newsTradingRestricted: sv(true, 'verified', ['fp-ev-std-objectives-2026-12']),
    weekendHoldingRestricted: sv(false, 'verified', ['fp-ev-std-objectives-2026-12']),
    permittedStrategies: sv(STD_PERMITTED, 'verified', ['fp-ev-std-terms-2026-12']),
  },
  sharedRulesByPhase: {
    evaluation: {
      consistencyMethodology: sv('none', 'verified', ['fp-ev-std-terms-2026-12']),
    },
    funded: {
      // Preset modela o ciclo Weekly/Bi-Weekly (sem consistência), mas o MESMO
      // funded aceita On Demand com 35% (escopo de ciclo, não de fase) e o tier
      // 60% é não modelado ⇒ consistência de fase = honestamente ausente.
      consistencyMethodology: sv<ConsistencyMethodology>(null, 'missing', []),
    },
  },
  evidence: STD_EVIDENCE,
  verificationStatus: 'unverified',
  history: [
    makeHistoryEntry(
      FUNDING_PIPS_STD_PROGRAM_ID,
      'Registro inicial do programa 2-Step Standard (reconciliação FP×Stage H): regras coletadas de T&C/páginas oficiais (2026-12-21); 6 tamanhos cobertos SEM account-size records (presets seguem canônicos em propFirms2026.ts); diária max_balance_equity é default técnico (3A); caps/fees/reset não verificados.',
    ),
  ],
};

export const FUNDING_PIPS_PRO_PROGRAM: PropFirmProgram = {
  firmId: FUNDING_PIPS_FIRM_ID,
  programId: FUNDING_PIPS_PRO_PROGRAM_ID,
  programName: 'Funding Pips 2-Step Pro',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: '2026-11-01',
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...SIZES],
  sharedRules: {
    // §8a: 6% static (equity based) — verificado na auditoria FP.
    drawdownMethodology: sv('static', 'verified', ['fp-ev-pro-terms-2026-12']),
    drawdownBasis: sv('equity', 'verified', ['fp-ev-pro-terms-2026-12']),
    // §8b: base = maior(saldo, equity) às 00:00 CEST — default técnico (3A).
    dailyLossMethodology: sv('max_balance_equity', 'unverified', [
      'fp-ev-pro-terms-2026-12',
    ]),
    breachMode: sv('hard', 'verified', ['fp-ev-pro-terms-2026-12']),
    newsTradingRestricted: sv(true, 'verified', ['fp-ev-pro-objectives-2026-12']),
    weekendHoldingRestricted: sv(false, 'verified', ['fp-ev-pro-objectives-2026-12']),
    permittedStrategies: sv(PRO_PERMITTED, 'verified', ['fp-ev-pro-terms-2026-12']),
  },
  sharedRulesByPhase: {
    evaluation: {
      consistencyMethodology: sv('none', 'verified', ['fp-ev-pro-terms-2026-12']),
    },
    funded: {
      // Semana 80%/até 100% + On Demand 35% + tier 60% sem modelo ⇒ fase
      // funded sem consistência declarada única (missing honesto).
      consistencyMethodology: sv<ConsistencyMethodology>(null, 'missing', []),
    },
  },
  evidence: PRO_EVIDENCE,
  verificationStatus: 'unverified',
  history: [
    makeHistoryEntry(
      FUNDING_PIPS_PRO_PROGRAM_ID,
      'Registro inicial do programa 2-Step Pro (reconciliação FP×Stage H): regras coletadas de T&C/páginas oficiais (2026-12-21); 6 tamanhos cobertos SEM account-size records; diária max_balance_equity default técnico (3A); conflito de data do minDays 0 preservado (26/Ago vs 28/Set/2026).',
    ),
  ],
};

// ---------------------------------------------------------------------------
// Coverage (§3.10) — nível programa APENAS (sem sizes; sem registro de firma)
// ---------------------------------------------------------------------------

export const FUNDING_PIPS_STD_COVERAGE: CoverageEntry[] = [
  {
    scope: 'program',
    firmId: FUNDING_PIPS_FIRM_ID,
    programId: FUNDING_PIPS_STD_PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes:
      'Reconciliação FP×Stage H: estrutura verificada (T&C §8/páginas) mas split 80%, caps, mínimo de saque, fees e reset NÃO verificados (decisão 1). Diária max_balance_equity é default técnico (3A). On Demand modelado em payoutCycle (3B); tier 60% sem modelo. Sem account-size records (presets canônicos em propFirms2026.ts).',
  },
];

export const FUNDING_PIPS_PRO_COVERAGE: CoverageEntry[] = [
  {
    scope: 'program',
    firmId: FUNDING_PIPS_FIRM_ID,
    programId: FUNDING_PIPS_PRO_PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes:
      'Reconciliação FP×Stage H: estrutura verificada (T&C §8/páginas) mas split/caps/mínimo/fees não verificados; minDays 0 com conflito de vigência (26/Ago vs 28/Set/2026) preservado; diária max_balance_equity default técnico (3A); On Demand modelado em payoutCycle (3B); tier 60% sem modelo; sem refund (verificado via blog). Sem account-size records.',
  },
];

export const FUNDING_PIPS_PROGRAMS: PropFirmProgram[] = [
  FUNDING_PIPS_STD_PROGRAM,
  FUNDING_PIPS_PRO_PROGRAM,
];

export const FUNDING_PIPS_COVERAGE: CoverageEntry[] = [
  ...FUNDING_PIPS_STD_COVERAGE,
  ...FUNDING_PIPS_PRO_COVERAGE,
];
