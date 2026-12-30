/**
 * Stage C · Lucid Trading — programa LucidDirect (4/4 da sequência
 * Pro → Flex → Daily → Direct).
 *
 * ESCOPO: somente LucidDirect. Pro/Flex/Daily/golden49 NÃO são modificados.
 *
 * CONTA INSTANTÂNEA (sem avaliação): `evaluationType: 'Instant'`. O artigo
 * oficial "does not have an evaluation phase" (`12890148`) — os campos de
 * `evaluation.*` do registro espelham os termos PUBLICADOS da conta única
 * (mapeamento documentado, nunca default silencioso):
 *   - phase1Target = 0 + verified (não há avaliação); as metas de saque
 *     (Profit Goal 1 e 2+) ficam em `funded.cycleProfitGoalUsd`;
 *   - phase2 = 0 + verified (não existe segunda fase);
 *   - minTradingDays = 0 (lista FECHADA de critérios de payout não inclui
 *     dias; listing da store "Trading Days:8/10" = cópia divergente,
 *     documentada — regra vem do help center);
 *   - maxTradingDays = null (sem fase de avaliação);
 *   - consistência da avaliação = none/null (a consistência20% aplica-se
 *     somente ao estágio funded).
 *
 * ÚNICA CONFIGURAÇÃO (sem add-ons — "LucidDirect has no add-ons"):
 * drawdown EOD trailing locked (basis balance) + Fixed DLL por tamanho
 * (25K = None;50/100/150K =1.200/2.100/3.000) que vira **LucidScale DLL**
 * (60% × maior lucro EOD — DINÂMICO, não expressível em preset; documentado
 * em operationalAlert) após a Initial Trail Balance.
 *
 * Reset clock: `evidenced` 18:00 America/New_York — FAQ e o artigo de
 * horários `11404729` incluem LucidDirect EXPLICITAMENTE (fontes próprias
 * do Direct; nada é herdado de Pro/Flex/Daily).
 */
import type {
  AccountSizeContractRecord,
  ContractualEvidence,
  CoverageEntry,
  PropFirmProgram,
  ScopedRuleValue,
} from '../../types/contractualCatalog';
import type { PropFirmPreset, VerificationStatus } from '../../types/quant';
import { makeEvidence } from '../../utils/contractualCatalog';
import { resolveAndMaterialize } from '../../utils/contractualResolver';
import { LUCID_FIRM_ID, LUCID_TRADING_FIRM } from './lucidTrading';

const PROGRAM_ID = 'luciddirect';
const CONTRACT_VERSION = '2026.11';
const COLLECTED_AT = '2026-12-10';
const EFF = '2026-11-01';
export const LUCID_DIRECT_SIZES = [25000, 50000, 100000, 150000] as const;

function sv<T>(
  value: T | null,
  status: VerificationStatus,
  evidenceRefs: string[],
  effectiveDate: string = EFF,
): ScopedRuleValue<T> {
  return {
    value,
    status,
    evidenceRefs,
    collectedAt: COLLECTED_AT,
    ...(effectiveDate !== undefined ? { effectiveDate } : {}),
  };
}

const SIZES = [...LUCID_DIRECT_SIZES];

// ---------------------------------------------------------------------------
// Evidências PRÓPRIAS do LucidDirect (nada herdado de outros programas)
// ---------------------------------------------------------------------------

const E_FUNDED: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-funded-12890148',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890148-luciddirect-funded-account',
  sourceTitle: 'LucidDirect Funded Account | Lucid Trading Help Center',
  sourceExcerpt:
    'The LucidDirect is a simulated straight-to-funded account which does not have an evaluation phase. · Account Size · Max Loss Limit · Fixed DLL · Scaling DLL · Max Size — $25.000 · $1.000 · None · None · 2 mini or 20 micros · $50.000 · $2.000 · $1.200 · 60% of Peak EOD Balance · 4 mini or 40 micros · $100.000 · $3.500 · $2.100 · 60% of Peak EOD Balance · 6 mini or 60 micros · $150.000 · $5.000 · $3.000 · 60% of Peak EOD Balance · 10 mini or 100 micros · Skip the evaluation phase and go straight-to-funded · Scaling DLL that grows with your account balance provides flexible risk · No scaling plan, access to max contract size immediately · No simulated payout caps.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_PAYOUTS: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-payouts-12890164',
  scope: 'program',
  sourceType: 'official_payout_policy',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890164-luciddirect-payout-objectives',
  sourceTitle: 'LucidDirect Payout Objectives | Lucid Trading Help Center',
  sourceExcerpt:
    'All funded account payouts are split 90% to the trader and 10% to Lucid Trading. · Payout Eligibility Criteria — All of the following requirements must be met … These conditions reset after every approved payout: 1. Consistency Percentage: largest single-day profit no more than 20% of total profit during the payout cycle (resets after each payout). 2. Payout Profit Goal: minimum profit goal during each payout cycle, resets to $0 after each approved payout — Profit Goal 1: $1.500/$3.000/$6.000/$9.000; Profit Goal 2+: $1.250/$2.500/$3.500/$4.500. · Minimum payout request: $500. · Maximum payout amounts — Payouts 1-3: $1.000/$2.000/$2.500/$3.000; Payouts 4-5: $1.000/$2.500/$3.000/$3.500 (Each payout cycle resets these thresholds). · There is no fixed payout window, you may request a payout any day after meeting all eligibility criteria · disbursed within 2 business days.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CONSIST: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-consist-12890178',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890178-luciddirect-consistency-percentage',
  sourceTitle: 'LucidDirect Consistency Percentage | Lucid Trading Help Center',
  sourceExcerpt:
    'In our LucidDirect funded accounts you must meet a Consistency Percentage of 20% to be eligible to request a payout. The Consistency Percentage resets and must be met again after each payout. · Largest Single Day Profit / Account Profit = Consistency Percentage · Example: $500 / $3.000 = 16.7% … if your largest day had exceeded 20% of your Account Profit, you would need to continue trading until your largest day is below 20% · The 20% consistency requirement applies only during the funded account stage.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DLL: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-dll-12890185',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890185-luciddirect-daily-loss-limit',
  sourceTitle: 'LucidDirect Daily Loss Limit | Lucid Trading Help Center',
  sourceExcerpt:
    'All DLLs at Lucid Trading are considered soft breaches … If you reach the DLL listed for your account size, you will be restricted from placing additional trades until the next trading session. · LucidDirect accounts start with a Fixed DLL, which transitions to LucidScale after surpassing the Initial Trail Balance — Fixed DLL / Initial Trail Balance: $25.000 None None · $50.000 $1.200 $52.100 · $100.000 $2.100 $103.600 · $150.000 $3.000 $155.100 · LucidScale DLL Formula: Highest end-of-day account profit × 60% = LucidScale DLL (increases as your account grows; does not decrease) · Example: highest EOD profit $4.000 → $4.000 × 0.60 = $2.400. · On Demand Payouts: $50K/$100K/$150K have a DLL, so they can request payouts during the trading session (6:00 PM to 3:45 PM ET); $25K has no DLL, so payouts follow the regular end-of-day schedule · LucidDirect has no add-ons; the Daily Loss Limit is set by account size.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DD: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-drawdown-12890192',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890192-luciddirect-drawdown',
  sourceTitle: 'LucidDirect Drawdown | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidDirect funded accounts use an End-of-Day Drawdown (EOD Drawdown) system to calculate the Max Loss Limit (MLL). · At the end of each trading session, the system calculates the account\'s highest closing balance · Once your account exceeds the Initial Trail Balance, the MLL locks and no longer moves — Account Size · MLL Amount · Initial Trail Balance · Locked MLL Balance: $25.000 $1.000 $26.100 $25.100 · $50.000 $2.000 $52.100 $50.100 · $100.000 $3.500 $103.600 $100.100 · $150.000 $5.000 $155.100 $150.100 · The MLL rises with your closing balance until it reaches the trail · Once the account exceeds the trail, the MLL locks at the initial balance plus $100 · If your account balance reached the MLL, your account will be breached.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FAQ: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-faq-direct-2026-12',
  scope: 'program',
  sourceType: 'official_faq',
  sourceUrl: 'https://lucidtrading.com/general-faq/',
  sourceTitle: 'Futures Trading & Prop Firm FAQ — Lucid Trading',
  sourceExcerpt:
    'Frequently asked questions about LucidPro, LucidFlex, and LucidDirect. · LucidDirect (Instant Funding): Simulated straight-to-funded account — no evaluation stage … work toward payouts immediately. · Trading times: For LucidPro, LucidFlex, and LucidDirect, positions must be closed by 4:45 PM EST (Mon–Fri) and trading resumes at 6:00 PM EST (Sun–Thu). · Overnight holding is not permitted on sim accounts (Pro/Flex/Direct). · Hedging is prohibited. · Automated strategies and in-platform/third party trade copiers are permitted. · Lucid accounts are one-time fees (no monthly subscriptions). · Resets are available for evaluation accounts, but not funded accounts. · LucidDirect payout: Requires meeting profit goal + consistency (≤20%) for the payout cycle. · Funded payouts on LucidPro/LucidFlex/LucidDirect are 90% to the trader / 10% to Lucid Trading.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'A FAQ é escopada EXPLICITAMENTE a LucidPro, LucidFlex e LucidDirect — aplicabilidade ao Direct estabelecida pela própria fonte (regra do mandato). Não é usada como evidência de LucidDaily.',
});

const E_TIMES: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-times-direct-11404729',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404729-allowed-trading-times',
  sourceTitle: 'Allowed Trading Times | Lucid Trading Help Center',
  sourceExcerpt:
    '## LucidPro, LucidFlex and LucidDirect Accounts — All positions must be closed by 4:45 PM EST, Monday through Friday · Any open positions will be automatically closed by Lucid Trading at 4:45 PM EST · Important: Holding a position past this time does not result in a failed account · Market Reopen Times: Trading resumes at 6:00 PM EST, Sunday through Thursday · On market holidays with altered closing times, all positions must be closed before the market closes.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Seção do artigo nomeia LucidDirect explicitamente — base do reset clock `evidenced` 18:00 America/New_York do Direct (fonte própria; nada copiado de Pro/Flex).',
});

const E_ACTIVITIES: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-activities-direct-11404728',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404728-other-trading-activities',
  sourceTitle: 'Other Trading Activities | Lucid Trading Help Center',
  sourceExcerpt:
    'News Trading — Allowed on Flex, Pro and Direct: Traders may enter or exit positions around scheduled or unscheduled news events on these plans without it being a breach · Automated Strategies: Automated trading systems and trade copiers are permitted · Genuine scalping is allowed · Scaling into trades (DCA) is allowed · Flipping is allowed.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'O artigo nomeia "Direct" em "Allowed on Flex, Pro and Direct" — aplicabilidade ao Direct explícita. A proibição de news em "Daily" NÃO se aplica a este programa.',
});

const E_REFUNDS: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-refunds-direct-2026-11',
  scope: 'program',
  sourceType: 'official_terms',
  sourceUrl: 'https://lucidtrading.com/disclaimer-of-liability-refunds-and-chargeback-policy/',
  sourceTitle: 'Disclaimer of Liability, Refunds and Chargeback Policy — Lucid Trading',
  sourceExcerpt:
    'Last updated: November 11, 2026 · This Policy … applies to all purchases from Lucid Trading Group LLC · Refunds: Except where required by law, purchases are non-refundable once an account has been traded or a purchase has been applied. The Company may, in its sole discretion, consider refund requests for accounts that have never been traded.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Política firm-wide registrada no escopo do LucidDirect nesta etapa (evidência própria do programa; não altera registros já materializados de Pro/Flex/Daily).',
});

const E_STORE: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-store-2026-12',
  scope: 'program',
  sourceType: 'official_program_page',
  sourceUrl: 'https://lucidtrading.com/wp-json/wc/store/v1/products?search=direct&per_page=20',
  sourceTitle: 'Lucid Trading — WooCommerce Store API (SKUs LucidDirect)',
  sourceExcerpt:
    'LucidDirect (one-time, sem resets na store): 25K TDV/NT $329,00 (listing: Initial Profit Target $1.500, Daily Loss Limit None, Max Loss Limit $1.500, 2 Minis/20 Micros, Consistency 20%, Trading Days 8, EOD) · 25K Rithmic $329,00 (mesmos termos, Max Loss Limit $1.000) · 50K TDV/NT e Rithmic $515,00 (Target $3.000, DLL $1.200, MLL $2.000, 4/40, 20%, Trading Days 10, EOD) · 100K TDV/NT e Rithmic $700,00 · 150K TDV/NT e Rithmic $836,00 · LucidXDirect 25K/50K/150K = outra linha de produto (fora de escopo).',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'DIVERGÊNCIAS DE LISTING (canal de preço ≠ regra): (1) listing 25K TDV/NT declara MLL $1.500 vs $1.000 do help center (12890148+12890192) e do listing Rithmic; (2) "Trading Days: 8/10" nos listings vs lista FECHADA de critérios de payout (12890164) sem requisito de dias. Precedência: help center (regra) sobre cópia de listagem — NÃO facet conflict; documentado aqui e no relatório.',
});


const E_LIVE_NEW: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-live-new-16558826',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16558826-new-live-structure',
  sourceTitle: 'New Live Structure | Lucid Trading Help Center',
  sourceExcerpt:
    'Traders enter the live review pool when one or more of the following conditions are met: · After receiving the final payout (Payout 5) on their Flex, Pro, or Direct plan · After being paid out a significant amount of capital lifetime · If they earn the Maximum Daily Profit for their LucidDaily account size · … · Payout 5 represents the maximum payout level, not a guaranteed minimum for live eligibility. This maximum payout level applies to Flex, Pro, and Direct plans. · All live transitions occur at the discretion of the Lucid risk team. · Each funded account must have received at least one payout to qualify · Cashout option:50% of live starting balance,90/10 split.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Evidência da Stage E: a ESTRUTURA ATUAL limita o Direct a5 payouts (Payout5 = máximo) antes do move-to-live — não existe6ª solicitação na estrutura atual. Aplicabilidade ao Direct explícita no texto.',
});

const E_LIVE_LEGACY: ContractualEvidence = makeEvidence({
  id: 'ev-luciddirect-live-legacy-13425070',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/13425070-luciddirect-live-legacy',
  sourceTitle: 'LucidDirect Live (Legacy) | Lucid Trading Help Center',
  sourceExcerpt:
    'Traders are transitioned from LucidDirect funded accounts to live trading under one of the following conditions: · After completing their sixth and final LucidDirect payout · At the discretion of the Lucid risk team, before the sixth payout · Account Size · Max Moved Live (Per Account): $25.000 $4.000 · $50.000 $8.000 · $150.000 $16.000 (excess profits forfeited) · escrow release criteria · Minimum Time to Withdraw: Must wait60 days from account opening.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Evidência da Stage E (estrutura LEGADA, contas com cutoff1/18): a6ª solicitação existia e era a "sixth and final" — o TETO dessa6ª solicitação não é publicado. Preservada para o intervalo [6+] do artefato de tiers; nunca interpretado como ilimitado.',
});

const DIRECT_EVIDENCE: ContractualEvidence[] = [
  E_FUNDED,
  E_PAYOUTS,
  E_CONSIST,
  E_DLL,
  E_DD,
  E_FAQ,
  E_TIMES,
  E_ACTIVITIES,
  E_REFUNDS,
  E_STORE,
  E_LIVE_NEW,
  E_LIVE_LEGACY,
];

// ---------------------------------------------------------------------------
// Programa LucidDirect
// ---------------------------------------------------------------------------

export const LUCID_DIRECT_PROGRAM: PropFirmProgram = {
  firmId: LUCID_FIRM_ID,
  programId: PROGRAM_ID,
  programName: 'LucidDirect',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: EFF,
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...LUCID_DIRECT_SIZES],
  sharedRules: {
    // EOD "highest closing balance" → basis balance; trava no initial+$100.
    drawdownMethodology: sv('trailing_eod_locked', 'verified', [E_DD.id]),
    drawdownBasis: sv('balance', 'verified', [E_DD.id]),
    // Fixed DLL = valores fixos; o LucidScale (60% × maior lucro EOD) entra em
    // `funded.dailyLossScaling`.
    dailyLossMethodology: sv('balance_based', 'verified', [E_DLL.id]),
    breachMode: sv('soft', 'verified', [E_DLL.id]),
    // "Allowed on Flex, Pro and Direct" — aplicabilidade explícita ao Direct.
    newsTradingRestricted: sv(false, 'verified', [E_ACTIVITIES.id]),
    // FAQ + artigo de horários nomeiam Direct (sim accounts Pro/Flex/Direct).
    weekendHoldingRestricted: sv(true, 'verified', [E_FAQ.id, E_TIMES.id]),
    permittedStrategies: sv(
      ['Futuros (produtos aprovados)', 'EA/bots automatizados', 'Copy trading (in-platform e terceiros)'],
      'verified',
      [E_FAQ.id, E_ACTIVITIES.id],
    ),
  },
  sharedRulesByPhase: {
    evaluation: {
      // Sem fase de avaliação — consistência aplica-se só ao funded.
      consistencyMethodology: sv('none', 'verified', [E_FUNDED.id, E_CONSIST.id]),
    },
    funded: {
      consistencyMethodology: sv('best_day_over_net_profit', 'verified', [E_CONSIST.id, E_PAYOUTS.id]),
    },
  },
  evidence: DIRECT_EVIDENCE,
  verificationStatus: 'verified',
  history: [
    {
      id: 'h-luciddirect-2026-12-10',
      subject: {
        kind: 'program',
        key: { firmId: LUCID_FIRM_ID, programId: PROGRAM_ID, contractVersion: CONTRACT_VERSION },
      },
      contractVersion: CONTRACT_VERSION,
      recordedAt: COLLECTED_AT,
      changeSummary:
        'Registro inicial do programa LucidDirect (Stage C): conta Instant sem avaliação;4 tamanhos; EOD trailing locked + Fixed DLL por tamanho (25K sem DLL) com LucidScale dinâmico documentado; consistência20% funded-only; clock evidenced 18:00 (FAQ+11404729 nomeiam Direct);10 evidências próprias. Divergências de listing (MLL25K $1.500; "Trading Days") documentadas — regra vem do help center.',
    },
  ],
};

// ---------------------------------------------------------------------------
// Valores por tamanho (conta única — sem avaliação)
// ---------------------------------------------------------------------------

interface DirectSizeTerms {
  fee: number;
  target1: number; // Profit Goal 1 (1º ciclo de saque)
  target2: number; // Profit Goal 2+ (ciclos seguintes)
  mll: number;
  dll: number | null; // Fixed DLL (25K = None)
  capTier1: number; // Payouts 1-3
  capTier2: number; // Payouts 4-5 (documentado, não é campo)
  mini: number;
  micro: number;
}

const TERMS: Record<number, DirectSizeTerms> = {
  25000: { fee: 329, target1: 1500, target2: 1250, mll: 1000, dll: null, capTier1: 1000, capTier2: 1000, mini: 2, micro: 20 },
  50000: { fee: 515, target1: 3000, target2: 2500, mll: 2000, dll: 1200, capTier1: 2000, capTier2: 2500, mini: 4, micro: 40 },
  100000: { fee: 700, target1: 6000, target2: 3500, mll: 3500, dll: 2100, capTier1: 2500, capTier2: 3000, mini: 6, micro: 60 },
  150000: { fee: 836, target1: 9000, target2: 4500, mll: 5000, dll: 3000, capTier1: 3000, capTier2: 3500, mini: 10, micro: 100 },
};

function buildRecord(size: number): AccountSizeContractRecord {
  const t = TERMS[size];
  const noDll = t.dll === null;

  return {
    key: {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      contractVersion: CONTRACT_VERSION,
    },
    collectedAt: COLLECTED_AT,
    effectiveDate: EFF,
    verificationStatus: 'verified',
    evidence: [],
    model: `LucidDirect ${size / 1000}K (2026.11)`,
    category: 'Futuros',
    evaluationType: 'Instant',
    viability: 'Moderada',
    // 25K: sem DLL nenhuma fase; demais: Fixed DLL nas duas fases (conta
    // única). Override `none` no registro25K com evidência própria.
    ...(noDll
      ? {
          sharedRuleOverrides: {
            dailyLossMethodology: sv<'none' | 'balance_based' | 'equity_based' | 'unknown'>(
              'none',
              'verified',
              [E_DLL.id, E_FUNDED.id],
            ),
          },
        }
      : {}),
    rulesSummary: `LucidDirect ${size / 1000}K · conta Instant SEM avaliação (artigo: "does not have an evaluation phase") — phase1Target =0 verified (sem meta de avaliação; motor usa input do usuário). Metas de saque por ciclo (aplicadas pelo motor): Profit Goal1 $${t.target1.toLocaleString('pt-BR')} / Goal2+ recorrente por ciclo (artigo de payouts). MLL $${t.mll.toLocaleString('pt-BR')} EOD trailing (trava initial+$100), basis balance. DLL: ${noDll ? 'NENHUMA (25K — payouts em schedule EOD; sem LucidScale)' : `Fixed $${t.dll!.toLocaleString('pt-BR')} que vira LucidScale (60% × maior lucro EOD, aplicado pelo motor) após a trail`}. Consistência20% só no funded (maior dia ≤20% do lucro do ciclo). Payout: meta reseta a $0 por ciclo, min $${(t.capTier1).toLocaleString('pt-BR')}–${(t.capTier2).toLocaleString('pt-BR')} por request (tiers1-3/4-5), sem janela fixa, split90, sem buffer, refund não aplicável. Clock18:00 America/New_York (evidenced — FAQ+11404729 nomeiam Direct). News permitida; hedging/microscalping/HFT proibidos.`,
    operationalAlert:
      `LucidScale DLL (50K+): acima do Initial Trail Balance o limite diário vira 60% do maior lucro de fechamento, aplicado pelo motor. Metas de saque por ciclo aplicadas pelo motor: Profit Goal1 $${t.target1.toLocaleString('pt-BR')} + Goal2+ $${t.target2.toLocaleString('pt-BR')} (recorrente por ciclo; phase1Target =0 verified por ser conta Instant sem avaliação). Tetos por saque aplicados pelo motor: "Payouts 1-3" e "Payouts 4-5" (estrutura ATUAL: Payout5 = máximo → move-to-live, sem6ª; estrutura legada: "sixth and final" com teto de payouts 6+ não publicado — ver artefato LUCID_DIRECT_PAYOUT_TIERS). Listing store divergente:25K TDV/NT MLL $1.500 (vs $1.000 help center+Rithmic) e "Trading Days:8/10" vs critérios de payout sem requisito de dias. Payouts On-Demand (50K+): janela6:00 PM–3:45 PM ET;25K segue schedule EOD.`,
    positionLimits: {
      maxMiniLots: t.mini,
      maxMicroLots: t.micro,
      notes: `Limite oficial (tabela do funded): ${t.mini} mini or ${t.micro} micros — acesso máximo imediato (sem scaling plan)`,
    },
    pricing: {
      evaluationFee: sv(t.fee, 'verified', [E_STORE.id]),
      activationFee: sv(0, 'verified', [E_FAQ.id, E_FUNDED.id]),
      resetFee: sv<number>(null, 'missing', [], undefined),
      monthlySubscription: sv(0, 'verified', [E_FAQ.id]),
    },
    evaluation: {
      // Conta SEM avaliação: valor0 EXPLÍCITO + verified (audit-data:
      // Instant ⇒ phase1Target ≤0; builder exige valor não-null — precedente
      // do phase2=0). As metas de PAYOUT (Profit Goal 1 = $1.500/$3.000/
      // $6.000/$9.000 e Goal 2+ recorrente) não são metas de avaliação: ficam
      // em `funded.cycleProfitGoalUsd`, nunca aqui.
      phase1TargetUsd: sv(0, 'verified', [E_FUNDED.id, E_PAYOUTS.id]),
      // Não existe segunda fase de avaliação (fonte: funded "does not have
      // an evaluation phase").
      phase2TargetUsd: sv(0, 'verified', [E_FUNDED.id]),
      // Lista FECHADA de critérios de payout (12890164) não exige dias —
      // listing "Trading Days" documentado como divergência de cópia.
      minTradingDays: sv(0, 'verified', [E_PAYOUTS.id]),
      // Sem fase de avaliação → sem teto de dias.
      maxTradingDays: sv<number>(null, 'verified', [E_FUNDED.id]),
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id, E_FUNDED.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      // 25K: null (Fixed DLL None); demais: Fixed DLL por tamanho.
      dailyLossAmountUsd: sv<number>(t.dll, t.dll === null ? 'verified' : 'verified', [E_DLL.id, E_FUNDED.id]),
      // Sem avaliação → sem regra de consistência nesta fase (method none).
      consistencyPct: sv<number>(null, 'verified', [E_FUNDED.id, E_CONSIST.id]),
    },
    funded: {
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id, E_FUNDED.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: sv<number>(t.dll, 'verified', [E_DLL.id, E_FUNDED.id]),
      consistencyPct: sv(20, 'verified', [E_CONSIST.id, E_PAYOUTS.id]),
      // Lista FECHADA de critérios (consistência + meta) — sem buffer.
      profitBufferUsd: sv(0, 'verified', [E_PAYOUTS.id]),
      minProfitableDays: sv(0, 'verified', [E_PAYOUTS.id]),
      minDailyProfitUsd: sv(0, 'verified', [E_PAYOUTS.id]),
      minWithdrawalUsd: sv(500, 'verified', [E_PAYOUTS.id]),
      // Tier "Payouts 1-3" (mais conservador); tier4-5 documentado no
      // excerpt/alerta; payouts 6+ não publicados (aberto).
      maxPayoutUsd: sv(t.capTier1, 'verified', [E_PAYOUTS.id]),
      maxWithdrawalPct: sv<number>(null, 'missing', [], undefined),
      payoutFrequency: 'A qualquer dia (sem janela fixa; On-Demand na sessão para tamanhos com DLL)',
      // "There is no fixed payout window".
      payoutCycleDays: sv(0, 'verified', [E_PAYOUTS.id]),
      profitSplitPct: sv(90, 'verified', [E_PAYOUTS.id, E_FUNDED.id]),
      // Política firm-wide: não reembolsável uma vez negociada a conta.
      refundOnFirstPayout: sv(false, 'verified', [E_REFUNDS.id]),
      // Reconferido em 2026-12-22: consistência de 20% e metas são do ciclo e
      // reiniciam a cada saque.
      requireCycleNetProfit: sv(true, 'verified', [E_PAYOUTS.id]),
      payoutCapSchedule: [{ fromPayout: 4, capUsd: sv(t.capTier2, 'verified', [E_PAYOUTS.id]) }],
      maxPayoutCount: sv(5, 'verified', [E_LIVE_NEW.id]),
      ...(t.dll !== null
        ? {
            dailyLossScaling: sv(
              { pctOfPeakProfit: 60, activationProfitUsd: t.mll + 100 },
              'verified',
              [E_DLL.id],
            ),
          }
        : {}),
      cycleProfitGoalUsd: {
        first: sv(t.target1, 'verified', [E_PAYOUTS.id]),
        subsequent: sv(t.target2, 'verified', [E_PAYOUTS.id]),
      },
    },
    // Evidenced: FAQ Q01 + artigo 11404729 nomeiam LucidDirect
    // ("positions must be closed by4:45 PM … resumes at6:00 PM EST").
    dailyLossResetClock: {
      time: '18:00',
      timezone: 'America/New_York',
      clockStatus: 'evidenced',
    },
    dailyLossSoftBreach: { maxOccurrences: null, windowDays: null },
  };
}

export const LUCID_DIRECT_SIZE_RECORDS: AccountSizeContractRecord[] = [
  ...LUCID_DIRECT_SIZES.map(buildRecord),
];

// ---------------------------------------------------------------------------
// Materialização estrita — 4 registros, gate de completude
// ---------------------------------------------------------------------------

export const LUCID_DIRECT_PRESETS: PropFirmPreset[] = [];
export const LUCID_DIRECT_MATERIALIZE_FAILURES: { key: string; issues: string[] }[] = [];

for (const record of LUCID_DIRECT_SIZE_RECORDS) {
  const result = resolveAndMaterialize({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_DIRECT_PROGRAM,
    account: record,
  });
  if (result.ok) {
    LUCID_DIRECT_PRESETS.push(result.preset);
  } else {
    LUCID_DIRECT_MATERIALIZE_FAILURES.push({ key: JSON.stringify(record.key), issues: result.issues });
  }
}


// ---------------------------------------------------------------------------
// E2 · Estrutura de intervalos de payout por solicitação (Stage E)
//
// Representa os caps POR CONTA por intervalo de número de solicitação, com
// datas de coleta, refs de evidência e intervalos NÃO resolvidos explícitos.
// Regras: um cap null NUNCA significa "ilimitado"; o intervalo [6+] da
// estrutura atual é `unresolved` (não existe6ª na estrutura atual — Payout5 é
// o máximo; na estrutura legada a6ª existia e era final, com teto não
// publicado). Este artefato é DADOS, não preset — nada dele entra no catálogo.
// ---------------------------------------------------------------------------

export type DirectPayoutTierStatus = 'verified' | 'unresolved' | 'not_applicable';

export interface DirectPayoutTierInterval {
  firmId: string;
  programId: string;
  accountSize: number;
  /** Primeira solicitação do intervalo (inclusiva). */
  fromRequest: number;
  /** Última solicitação do intervalo (inclusiva); null = aberto. */
  toRequest: number | null;
  /** Teto USD por solicitação; null = não publicado — NUNCA "ilimitado". */
  capUsd: number | null;
  status: DirectPayoutTierStatus;
  evidenceRefs: string[];
  collectedAt: string;
  notes: string;
}

export const LUCID_DIRECT_PAYOUT_TIERS: DirectPayoutTierInterval[] = [];

for (const size of LUCID_DIRECT_SIZES) {
  const t = TERMS[size];
  LUCID_DIRECT_PAYOUT_TIERS.push(
    {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      fromRequest: 1,
      toRequest: 3,
      capUsd: t.capTier1,
      status: 'verified',
      evidenceRefs: [E_PAYOUTS.id],
      collectedAt: COLLECTED_AT,
      notes: 'Teto "Payouts1-3" da tabela oficial — limite por solicitação individual (não cumulativo; a tabela não publica semântica cumulativa).',
    },
    {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      fromRequest: 4,
      toRequest: 5,
      capUsd: t.capTier2,
      status: 'verified',
      evidenceRefs: [E_PAYOUTS.id],
      collectedAt: COLLECTED_AT,
      notes: 'Teto "Payouts4-5" da tabela oficial; "Each payout cycle resets these thresholds".',
    },
    {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      fromRequest: 6,
      toRequest: null,
      capUsd: null,
      status: 'unresolved',
      evidenceRefs: [E_PAYOUTS.id, E_LIVE_NEW.id, E_LIVE_LEGACY.id],
      collectedAt: COLLECTED_AT,
      notes:
        'ESTRUTURA ATUAL: Payout5 = "maximum payout level"/"final payout" para Flex/Pro/Direct → move-to-live (não há6ª solicitação;16558826). ESTRUTURA LEGADA: "sixth and final LucidDirect payout" (13425070) — o TETO da6ª não é publicado. capUsd null = não publicado — NUNCA interpretar como ilimitado. Sub-abertos: gross vs withdrawable, split antes/depois do teto, efeito da payout no drawdown, frequência entre tiers.',
    },
  );
}

// ---------------------------------------------------------------------------
// Cobertura — termos abertos documentados (listing divergente ≠ conflict)
// ---------------------------------------------------------------------------

export const LUCID_DIRECT_COVERAGE: CoverageEntry[] = [
  {
    scope: 'program',
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes:
      'Conta Instant sem avaliação: todos os facet crítica verified (10 evidências próprias; clock evidenced 18:00 via FAQ+11404729 que nomeiam Direct). PARCIAL por termos abertos: semântica dos tiers de max payout (1-3/4-5; payouts 6+ não publicados), LucidScale só no motor (dailyLossLimit.scaling), divergências de listing (MLL25K $1.500; "Trading Days") resolvidas por precedência help center — não conflict.',
  },
  ...LUCID_DIRECT_SIZES.map((size) => ({
    scope: 'account_size' as const,
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    accountSize: size,
    contractVersion: CONTRACT_VERSION,
    status: 'partial' as CoverageEntry['status'],
    checkedAt: COLLECTED_AT,
    notes:
      'Fee/resets/termos verified; MLL/DLL/drawdown/payouts/consistência verified com evidência própria; parcial devido aos abertos do programa (tiers de payout, listing divergente).',
  })),
];

export const LUCID_DIRECT_SIZES_NOT_OFFERED = [
  5000, 10000, 15000, 20000, 75000, 125000, 200000, 250000, 300000, 400000, 500000,
];
