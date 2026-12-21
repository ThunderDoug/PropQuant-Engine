/**
 * Stage C · Lucid Trading — programa LucidDaily (3/4 da sequência
 * Pro → Flex → Daily → Direct).
 *
 * ESCOPO: somente LucidDaily. Pro/Flex/golden49 NÃO são modificados.
 *
 * ⚠️ CONFLITO BLOQUEANTE REGISTRADO (nunca resolvido por cronologia):
 *   consistência da AVALIAÇÃO = **50%** (artigo de avaliação `15996664`
 *   tabela "Consistency %" + artigo de consistência `15998336` "you must
 *   have … 50% or less") vs **40% (standard)** com opções30/40/50
 *   (artigo de customização `16033858`). →
 *   `evaluation.consistencyPct = conflict` (value null) ⇒ os 4 registros
 *   FALHAM na materialização estrita ⇒ NENHUM preset é gerado até
 *   arbitragem oficial documentada (checkpoint Stage C · Daily).
 *
 * ⚠️ RESET CLOCK SEM FONT OFICIAL: o artigo "Allowed Trading Times"
 *   (`11404729`) cobre apenas "LucidPro, LucidFlex and LucidDirect" e a
 *   General FAQ é escopada a Pro/Flex/Direct — LucidDaily NÃO tem horário
 *   publicado. Registrado como `clockStatus: 'technical_default'` com o
 *   fallback do motor (17:00 America/New_York) EXPLICITAMENTE rotulado como
 *   NÃO contratual — nunca `evidenced`/`verified`.
 *
 * CONFIG DE TERMOS REGISTRADA (termos publicados completos): drawdown
 * **Intraday** nas duas fases (base barata, "carries through" ao funded) +
 * **DLL ON** (valores fixos publicados nas duas fases) + news proibido.
 * Alternativas (EOD, DLL OFF, consistências30/40/50) documentadas.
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

const PROGRAM_ID = 'luciddaily';
const CONTRACT_VERSION = '2026.11';
const COLLECTED_AT = '2026-12-10';
const EFF = '2026-11-01';
export const LUCID_DAILY_SIZES = [25000, 50000, 100000, 150000] as const;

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

const SIZES = [...LUCID_DAILY_SIZES];

// ---------------------------------------------------------------------------
// Evidências PRÓPRIAS do LucidDaily
// ---------------------------------------------------------------------------

const E_EVAL: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-eval-15996664',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/15996664-luciddaily-evaluation',
  sourceTitle: 'LucidDaily Evaluation | Lucid Trading Help Center',
  sourceExcerpt:
    'Account Size · Profit Target · Max Loss Limit · Consistency % · Max Size — $25,000 · $1,250 · $1,000 · 50% · 2 mini or 20 micros · $50,000 · $3,000 · $2,000 · 50% · 4 mini or 40 micros · $100,000 · $6,000 · $3,000 · 50% · 6 mini or 60 micros · $150,000 · $9,000 · $4,500 · 50% · 10 mini or 100 micros · One-time fee, no monthly rebilling, take as long as you need to pass · No activation fees to upgrade to funded account · The LucidDaily evaluation 50% consistency has cushion built in, so you can pass in two days · Customizable drawdown type: Intraday for lower evaluation price, End-of-day for more flexibility.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FUNDED: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-funded-15997244',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/15997244-luciddaily-funded-account',
  sourceTitle: 'LucidDaily Funded Account | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidDaily funded accounts offer daily payout requests, no consistency rule, and a 90/10 profit split. · MLL $1.000/$2.000/$3.000/$4.500 · Daily Payouts Yes · Drawdown Intraday / EOD · Max Size 2 mini or 20 micros até 10 mini or 100 micros · There is no Consistency Percentage on LucidDaily funded accounts · Optional End-of-Day Drawdown add-on at the time of evaluation purchase · News Trading Not Permitted: Trading U.S high impact red folder news in a LucidDaily funded account is not permitted and is a hard breach — Impact = High AND Currency = USD — flat from 1 minute before through 1 minute after the news event. Your funded account will be breached.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DD: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-dd-15998425',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/15998425-luciddaily-drawdown-rules',
  sourceTitle: 'LucidDaily Drawdown | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidDaily evaluation accounts may have an End-of-Day drawdown or an Intraday drawdown depending on which option you select at check out. As standard, LucidDaily Funded accounts use an Intraday Drawdown, unless customized otherwise at the time of evaluation purchase. · Intraday drawdown brings your MLL up with your real-time P&L · EOD drawdown brings your MLL up based on your P&L at the end of a session · Once your account exceeds the Initial Trail Balance, the MLL locks and no longer moves · MLL $1.000/$2.000/$3.000/$4.500 · Initial Trail Balance $26.100/$52.100/$103.100/$154.600 · Locked MLL Balance $25.100/$50.100/$100.100/$150.100 · Once the account exceeds the trail, the MLL locks at the initial balance plus $100.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DLL: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-dll-16085900',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16085900-luciddaily-daily-loss-limit-rules',
  sourceTitle: 'LucidDaily Daily Loss Limit | Lucid Trading Help Center',
  sourceExcerpt:
    'If you chose DLL ON then you will have a fixed DLL on both your LucidDaily evaluation and funded accounts · All DLLs at Lucid Trading are considered soft breaches · The DLL remains fixed throughout the trading session and does not trail upward with the Max Loss Limit (MLL) · LucidDaily Evaluation and Funded Fixed DLL Amount: $600 ($25,000) / $1.200 ($50,000) / $1.800 ($100,000) / $2.700 ($150,000) · If you reach the DLL listed for your account size, you will be restricted from placing additional trades until the next trading session.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CONSIST: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-consist-15998336',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/15998336-luciddaily-consistency-rules',
  sourceTitle: 'LucidDaily Consistency | Lucid Trading Help Center',
  sourceExcerpt:
    'In LucidDaily evaluation accounts you must have Consistency Percentage of 50% or less to be eligible to upgrade to a LucidDaily funded account. · Largest Single Day Profit / Account Profit = Consistency Percentage · Consistency Cushion table: 25k Daily $1.250 target 50% $625 cushion $650.00 … 150k Daily $9.000 target 50% $4.500 cushion $4.680.00 · The 50% consistency requirement applies only during the evaluation stage.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CUSTOM: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-custom-16033858',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16033858-luciddaily-customization-options',
  sourceTitle: 'LucidDaily Customization | Lucid Trading Help Center',
  sourceExcerpt:
    'Two settings: Daily Loss Limit On or Off; Evaluation Drawdown End-of-Day (EOD) or Intraday; Consistency: 30%, 40% or 50% · 30% (add-on): optional for accounts that use End-of-Day Drawdown in both stages · 40% (standard): your largest day must be 40% or less of your evaluation profit. Mid tier price. · 50% (add-on): your largest day can be up to 50%, so you can pass in as few as 2 days. Added at checkout for a small fee. · DLL On: enforced on both evaluation and funded accounts, lower evaluation purchase price · If intraday drawdown is selected in the evaluation stage, this carries through to the Funded stage · Intraday: monitored continuously, unrealized profits and losses are included in the calculation · Option 1: DLL ON + Intraday Eval/Funded — Cheapest version of LucidDaily.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'DIVERGÊNCIA REGISTRADA: este artigo declara 40% (standard) como consistência padrão da avaliação, enquanto os artigos 15996664 e 15998336 declaram 50% como O requisito. Conflito oficial mantido em evaluation.consistencyPct — nunca resolvido por cronologia (Stage C · Daily).',
});

const E_PAYOUTS: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-payouts-15997266',
  scope: 'program',
  sourceType: 'official_payout_policy',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/15997266-luciddaily-payout-rules',
  sourceTitle: 'LucidDaily Payouts | Lucid Trading Help Center',
  sourceExcerpt:
    'All LucidDaily funded account payouts are split 90% to the trader and 10% to Lucid Trading · Profit Over Buffer Balance: profits must exceed the buffer balance; buffer = Initial Max Loss Limit + $100 (Buffer Balance $26.100/$52.100/$103.100/$154.600) · Net Profit Since Last Payout: positive net profit between each payout request · Maximum Daily Profit: $6.000/$8.000/$10.000/$12.000 — meet or exceed and you are automatically moved live · minimum payout request $500 · Payout maximum is the amount of sim profits built above the buffer — "it doesn\'t follow a strict payout cap per request structure" · There is no fixed payout window · disbursed within 2 business days.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_ACTIVITIES: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-activities-11404728',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404728-other-trading-activities',
  sourceTitle: 'Other Trading Activities | Lucid Trading Help Center',
  sourceExcerpt:
    'News Trading — Not allowed on Daily: Trading red folder news on the LucidDaily is a hard breach; Accounts with a News Trading Violation are not eligible for On-Demand payouts for 30 calendar days — Allowed on Flex, Pro and Direct · Automated Strategies: Automated trading systems and trade copiers are permitted · Genuine scalping is allowed · Scaling into trades (DCA) is allowed · Flipping is allowed.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_TIMES: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-times-11404729-daily-excluded',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404729-allowed-trading-times',
  sourceTitle: 'Allowed Trading Times | Lucid Trading Help Center',
  sourceExcerpt:
    '## LucidPro, LucidFlex and LucidDirect Accounts — All positions must be closed by 4:45 PM EST, Monday through Friday · Trading resumes at 6:00 PM EST, Sunday through Thursday · ## LucidLive Accounts — … (única outra seção do artigo). NENHUMA seção para LucidDaily: o horário de sessão/reset do LucidDaily não é publicado nesta fonte.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Evidência NEGATIVA de escopo: o artigo de horários NÃO cobre LucidDaily — sustenta clockStatus "technical_default" (nunca "evidenced") no registro Daily.',
});

const E_REFUNDS: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-refunds-policy-2026-11',
  scope: 'program',
  sourceType: 'official_terms',
  sourceUrl: 'https://lucidtrading.com/disclaimer-of-liability-refunds-and-chargeback-policy/',
  sourceTitle: 'Disclaimer of Liability, Refunds and Chargeback Policy — Lucid Trading',
  sourceExcerpt:
    'Last updated: November 11, 2026 · This Policy … applies to all purchases from Lucid Trading Group LLC · Refunds: Except where required by law, purchases are non-refundable once an account has been traded or a purchase has been applied. The Company may, in its sole discretion, consider refund requests for accounts that have never been traded.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Política FIRM-wide; registrada no escopo do programa LucidDaily nesta etapa para NÃO alterar a saída dos presets já materializados de Pro/Flex (escopo firm permanece sem regras/evidências até decisão de retrofit).',
});

const E_STORE: ContractualEvidence = makeEvidence({
  id: 'ev-luciddaily-store-2026-12',
  scope: 'program',
  sourceType: 'official_program_page',
  sourceUrl: 'https://lucidtrading.com/wp-json/wc/store/v1/products?search=daily&per_page=20',
  sourceTitle: 'Lucid Trading — WooCommerce Store API (SKUs LucidDaily por config de drawdown)',
  sourceExcerpt:
    'SKUs nomeados por configuração · Intraday Drawdown (eval): $74.86 (25K), $99.71 (50K), $162.74 (100K), $235.87 (150K) · Reset Intraday: $52.00 / $69.00 / $113.00 / $165.00 · EOD Drawdown (eval): $90.29 (25K), $129.14 (50K), $208.86 (100K), $297.44 (150K) · Reset EOD: $63.00 / $90.00 / $146.00 / $208.00 · preços idênticos entre SKUs TDV/NT e Rithmic (cross-check25K/100K/150K).',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Preços por configuração de drawdown (Intraday = base mais barata; EOD = add-on mais caro — customization 16033858). Registro usa a config Intraday. Consistency/DLL são escolhas de checkout com efeito de preço não itemizado nos SKUs.',
});

const DAILY_EVIDENCE: ContractualEvidence[] = [
  E_EVAL,
  E_FUNDED,
  E_DD,
  E_DLL,
  E_CONSIST,
  E_CUSTOM,
  E_PAYOUTS,
  E_ACTIVITIES,
  E_TIMES,
  E_REFUNDS,
  E_STORE,
];

// ---------------------------------------------------------------------------
// Programa LucidDaily
// ---------------------------------------------------------------------------

export const LUCID_DAILY_PROGRAM: PropFirmProgram = {
  firmId: LUCID_FIRM_ID,
  programId: PROGRAM_ID,
  programName: 'LucidDaily',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: EFF,
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...LUCID_DAILY_SIZES],
  sharedRules: {
    // Config registrada: Intraday nas DUAS fases (base; "carries through").
    // Intraday = "real-time P&L" / "unrealized … included" → basis equity.
    drawdownMethodology: sv('trailing_intraday_locked', 'verified', [E_DD.id, E_CUSTOM.id]),
    drawdownBasis: sv('equity', 'verified', [E_DD.id, E_CUSTOM.id]),
    // DLL ON (config com termos publicados): fixa nas duas fases, soft.
    dailyLossMethodology: sv('balance_based', 'verified', [E_DLL.id]),
    breachMode: sv('soft', 'verified', [E_DLL.id]),
    // "News Trading — Not allowed on Daily" (artigo geral) + hard breach
    // documentado na funded (15997244) → restrição em AMBAS as fases.
    newsTradingRestricted: sv(true, 'verified', [E_ACTIVITIES.id, E_FUNDED.id]),
    // Sem fonte Daily para overnight/weekend (FAQ e artigo de horários
    // excluem Daily) → missing explícito, nunca inferido.
    weekendHoldingRestricted: sv<boolean>(null, 'missing', [], undefined),
    permittedStrategies: sv(
      ['Futuros (produtos aprovados)', 'EA/bots automatizados', 'Copy trading (in-platform e terceiros)'],
      'verified',
      [E_ACTIVITIES.id, E_EVAL.id],
    ),
  },
  sharedRulesByPhase: {
    evaluation: {
      consistencyMethodology: sv('best_day_over_net_profit', 'verified', [E_CONSIST.id, E_EVAL.id]),
    },
    funded: {
      consistencyMethodology: sv('none', 'verified', [E_FUNDED.id, E_CONSIST.id]),
    },
  },
  evidence: DAILY_EVIDENCE,
  verificationStatus: 'conflict',
  history: [
    {
      id: 'h-luciddaily-2026-12-10',
      subject: {
        kind: 'program',
        key: { firmId: LUCID_FIRM_ID, programId: PROGRAM_ID, contractVersion: CONTRACT_VERSION },
      },
      contractVersion: CONTRACT_VERSION,
      recordedAt: COLLECTED_AT,
      changeSummary:
        'Registro inicial do programa LucidDaily (Stage C): 4 tamanhos oficiais; config registrada Intraday + DLL ON; CONFLITO de consistência da avaliação (50% vs 40% standard) mantido; reset clock sem fonte oficial (technical_default); 11 evidências próprias. Nenhum preset materializado até arbitragem.',
    },
  ],
};

// ---------------------------------------------------------------------------
// Valores por tamanho (config Intraday + DLL ON)
// ---------------------------------------------------------------------------

interface DailySizeTerms {
  fee: number;
  reset: number;
  target: number;
  mll: number;
  dll: number;
  maxDailyProfit: number;
  mini: number;
  micro: number;
}

const TERMS: Record<number, DailySizeTerms> = {
  25000: { fee: 74.86, reset: 52, target: 1250, mll: 1000, dll: 600, maxDailyProfit: 6000, mini: 2, micro: 20 },
  50000: { fee: 99.71, reset: 69, target: 3000, mll: 2000, dll: 1200, maxDailyProfit: 8000, mini: 4, micro: 40 },
  100000: { fee: 162.74, reset: 113, target: 6000, mll: 3000, dll: 1800, maxDailyProfit: 10000, mini: 6, micro: 60 },
  150000: { fee: 235.87, reset: 165, target: 9000, mll: 4500, dll: 2700, maxDailyProfit: 12000, mini: 10, micro: 100 },
};

function buildRecord(size: number): AccountSizeContractRecord {
  const t = TERMS[size];

  return {
    key: {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      contractVersion: CONTRACT_VERSION,
    },
    collectedAt: COLLECTED_AT,
    effectiveDate: EFF,
    verificationStatus: 'conflict',
    evidence: [],
    model: `LucidDaily ${size / 1000}K (2026.11)`,
    category: 'Futuros',
    evaluationType: '1-Step',
    viability: 'Ideal',
    rulesSummary: `LucidDaily ${size / 1000}K · CONFLITO ABERTO: consistência da avaliação 50% (artigos 15996664/15998336) vs 40% standard (customization 16033858) — preset NÃO materializado até arbitragem oficial. Termos registrados (config Intraday + DLL ON): meta $${t.target.toLocaleString('pt-BR')}, MLL $${t.mll.toLocaleString('pt-BR')} intraday trailing (trava $${(size + 100).toLocaleString('pt-BR')}), DLL fixa $${t.dll.toLocaleString('pt-BR')} (soft, ambas fases), passa em2 dias (cushion50%), news de impacto alto USD proibido (hard breach em funded), payout diário com buffer $${(t.mll + 100).toLocaleString('pt-BR')}, sem teto por solicitação, Max Daily Profit $${t.maxDailyProfit.toLocaleString('pt-BR')} → live, split90, refund não aplicável (política: não reembolsável após negociação). Reset clock SEM FONTE OFICIAL (artigo de horários exclui Daily) — technical_default do motor.`,
    operationalAlert:
      'Consistência da avaliação em CONFLITO (50% vs 40%) — bloqueia materialização. Reset clock = technical_default (17:00 America/New_York), NÃO é evidência contratual. News: proibido em Daily (hard breach funded;30 dias sem On-Demand após violação). Overnight/weekend: não publicado para Daily (missing). Preços por config: EOD é mais caro (25K $90.29 … 150K $297.44).',
    positionLimits: {
      maxMiniLots: t.mini,
      maxMicroLots: t.micro,
      notes: `Limite oficial: ${t.mini} mini or ${t.micro} micros (tabelas eval + funded)`,
    },
    pricing: {
      evaluationFee: sv(t.fee, 'verified', [E_STORE.id]),
      activationFee: sv(0, 'verified', [E_EVAL.id]),
      resetFee: sv(t.reset, 'verified', [E_STORE.id]),
      monthlySubscription: sv(0, 'verified', [E_EVAL.id]),
    },
    evaluation: {
      phase1TargetUsd: sv(t.target, 'verified', [E_EVAL.id]),
      phase2TargetUsd: sv(0, 'verified', [E_EVAL.id]),
      // "you can pass in two days" (cushion 50%) — piso oficial de2 dias.
      minTradingDays: sv(2, 'verified', [E_EVAL.id, E_CONSIST.id]),
      // "take as long as you need to pass".
      maxTradingDays: sv<number>(null, 'verified', [E_EVAL.id]),
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: sv(t.dll, 'verified', [E_DLL.id]),
      // ⚠️ CONFLITO: 50% (eval+consistency) vs 40% standard (customization).
      consistencyPct: sv<number>(null, 'conflict', [E_EVAL.id, E_CONSIST.id, E_CUSTOM.id]),
    },
    funded: {
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: sv(t.dll, 'verified', [E_DLL.id]),
      // "no Consistency Percentage on LucidDaily funded accounts".
      consistencyPct: sv<number>(null, 'verified', [E_FUNDED.id, E_CONSIST.id]),
      // Buffer = MLL + $100 (payouts: Buffer Balance).
      profitBufferUsd: sv(t.mll + 100, 'verified', [E_PAYOUTS.id]),
      // Lista fechada: buffer + net positivo desde o último payout.
      minProfitableDays: sv(0, 'verified', [E_PAYOUTS.id]),
      minDailyProfitUsd: sv(0, 'verified', [E_PAYOUTS.id]),
      minWithdrawalUsd: sv(500, 'verified', [E_PAYOUTS.id]),
      // "doesn't follow a strict payout cap per request structure".
      maxPayoutUsd: sv<number>(null, 'verified', [E_PAYOUTS.id]),
      maxWithdrawalPct: sv<number>(null, 'missing', [], undefined),
      payoutFrequency: 'Diário (daily payout requests, inclui múltiplas por sessão com DLL ON)',
      // "There is no fixed payout window".
      payoutCycleDays: sv(0, 'verified', [E_PAYOUTS.id]),
      profitSplitPct: sv(90, 'verified', [E_PAYOUTS.id]),
      // Política oficial: não reembolsável uma vez negociada a conta.
      refundOnFirstPayout: sv(false, 'verified', [E_REFUNDS.id]),
    },
    // SEM FONTE OFICIAL para Daily (FAQ + artigo de horários excluem o
    // programa) — technical_default rotulado, NUNCA evidenced.
    dailyLossResetClock: {
      time: '17:00',
      timezone: 'America/New_York',
      clockStatus: 'technical_default',
    },
    dailyLossSoftBreach: { maxOccurrences: null, windowDays: null },
  };
}

export const LUCID_DAILY_SIZE_RECORDS: AccountSizeContractRecord[] = [
  ...LUCID_DAILY_SIZES.map(buildRecord),
];

// ---------------------------------------------------------------------------
// Materialização estrita — OS 4 REGISTROS FALHAM no conflito de consistência
// (gate funcionando: incompletude/conflito nunca vira default).
// ---------------------------------------------------------------------------

export const LUCID_DAILY_PRESETS: PropFirmPreset[] = [];
export const LUCID_DAILY_MATERIALIZE_FAILURES: { key: string; issues: string[] }[] = [];

for (const record of LUCID_DAILY_SIZE_RECORDS) {
  const result = resolveAndMaterialize({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_DAILY_PROGRAM,
    account: record,
  });
  if (result.ok) {
    LUCID_DAILY_PRESETS.push(result.preset);
  } else {
    LUCID_DAILY_MATERIALIZE_FAILURES.push({ key: JSON.stringify(record.key), issues: result.issues });
  }
}

// ---------------------------------------------------------------------------
// Cobertura — conflito de consistência em todos os tamanhos
// ---------------------------------------------------------------------------

export const LUCID_DAILY_COVERAGE: CoverageEntry[] = [
  {
    scope: 'program',
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'conflict',
    checkedAt: COLLECTED_AT,
    notes:
      'CONFLITO: consistência da avaliação 50% (15996664/15998336) vs 40% standard (16033858) — nenhum preset até arbitragem. Reset clock sem fonte oficial (technical_default). Demais termos verified (DLL, drawdown intraday/equity, payouts, refund, news). Aberto: overnight/weekend Daily não publicado; preços por config de checkout.',
  },
  ...LUCID_DAILY_SIZES.map((size) => ({
    scope: 'account_size' as const,
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    accountSize: size,
    contractVersion: CONTRACT_VERSION,
    status: 'conflict' as CoverageEntry['status'],
    checkedAt: COLLECTED_AT,
    notes:
      'Fee/reset Intraday verificados, targets/MLL/DLL/drawdown/payouts verified; consistência da avaliação CONFLITANTE (bloqueia preset); clock technical_default; weekend missing.',
  })),
];

export const LUCID_DAILY_SIZES_NOT_OFFERED = [
  5000, 10000, 15000, 20000, 75000, 125000, 200000, 250000, 300000, 400000, 500000,
];
