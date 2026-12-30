/**
 * Stage C · Lucid Trading — programa LucidFlex (2/4 da sequência
 * Pro → Flex → Daily → Direct).
 *
 * ESCOPO DESTE MÓDULO: somente LucidFlex. Nada é herdado do LucidPro —
 * evidências, regras e cobertura são PRÓPRIAS (§3.3, sem contaminação
 * cross-program). Identidade: `firmId + programId + contractVersion` (+size).
 *
 * CONFIGURAÇÃO REGISTRADA (uma de quatro oficiais — customization 16226050):
 *   **DLL OFF + consistência 40% (standard)** — a única cujos termos estão
 *   COMPLETAMENTE publicados no help center (DLL-ON: valores por tamanho não
 *   publicados; 50%: add-on pago). DLL OFF ⇒ sem daily loss (metodologia
 *   `none`, ambos os fases) e payouts no fim do dia (EOD).
 *
 * DESCOPERTA DE TAMANHOS: $25K/$50K/$100K/$150K (tabelas oficiais eval +
 * funded + SKUs da loja). Não oferecido: demais tamanhos do universo.
 *
 * Conflito de listagem documentado (NÃO facet conflict): o short_description
 * dos SKUs da loja traz "Consistency Rule: None", contradizendo os artigos de
 * regra do help center (40% padrão, artigos de 2026-10-19). A loja é canal de
 * PREÇO/SKU (e contém artefatos de teste nas imagens); a regra vem do help
 * center — divergência registrada em verificationNotes + relatório Stage C.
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

const PROGRAM_ID = 'lucidflex';
const CONTRACT_VERSION = '2026.11';
const COLLECTED_AT = '2026-12-10';
const EFF = '2026-11-01';
export const LUCID_FLEX_SIZES = [25000, 50000, 100000, 150000] as const;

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

const SIZES = [...LUCID_FLEX_SIZES];

// ---------------------------------------------------------------------------
// Evidências PRÓPRIAS do LucidFlex (URLs podem coincidir com outras programas;
// os registros de evidência são separados por programa)
// ---------------------------------------------------------------------------

const E_EVAL: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-eval-12945790',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945790-lucidflex-evaluation-account',
  sourceTitle: 'LucidFlex Evaluation Account | Lucid Trading Help Center',
  sourceExcerpt:
    'Account Size · Profit Target · Max Loss Limit · Consistency % · Max Size — $25,000 · $1,250 · $1,000 · 40% (50% with add-on) · 2 mini or 20 micros · $50,000 · $3,000 · $2,000 · 40% (50% with add-on) · 4 mini or 40 micros · $100,000 · $6,000 · $3,000 · 40% (50% with add-on) · 6 mini or 60 micros · $150,000 · $9,000 · $4,500 · 40% (50% with add-on) · 10 mini or 100 micros · One-time fee, no monthly rebilling, take as long as you need to pass · No activation fees to upgrade to funded account · Customize at checkout: Daily Loss Limit On or Off, and 40% or 50% consistency · Pass in as few as 3 days with 40% consistency, or 2 days with the 50% consistency add-on',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FUNDED: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-funded-12945795',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945795-lucidflex-funded-account',
  sourceTitle: 'LucidFlex Funded Account | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidFlex funded accounts have an optional Daily Loss Limit, no consistency rule and no payout buffer. 90/10 profit split. EOD trailing drawdown. Account sizes: $25K–$150K. · MLL $1.000/$2.000/$3.000/$4.500 · DLL Optional · Scaling Plan: Yes · Max Size 2 mini or 20 micros até 10 mini or 100 micros · There is no Consistency Percentage on LucidFlex funded accounts.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DD: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-dd-12945815',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945815-lucidflex-drawdown-rules',
  sourceTitle: 'LucidFlex Drawdown | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidFlex evaluation and funded accounts use an End-of-Day Drawdown (EOD Drawdown) system to calculate the Max Loss Limit (MLL). At the end of each trading session, the system calculates the account’s highest closing balance · Once your account exceeds the Initial Trail Balance, the MLL locks and no longer moves · Once you request a payout from LucidFlex, your MLL automatically adjusts to the Locked MLL Balance · MLL $1.000/$2.000/$3.000/$4.500 · Initial Trail Balance $26.100/$52.100/$103.100/$154.600 · Locked MLL Balance $25.100/$50.100/$100.100/$150.100 · Once the account exceeds the trail, the MLL locks at the initial balance plus $100.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CONSIST: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-consist-12945805',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945805-lucidflex-consistency-percentage',
  sourceTitle: 'LucidFlex Consistency Percentage | Lucid Trading Help Center',
  sourceExcerpt:
    'In LucidFlex evaluation accounts your Consistency Percentage must be 40% or less to be eligible to upgrade to a LucidFlex funded account. If you added the 50% consistency add-on at checkout, it must be 50% or less. · Largest Single Day Profit / Account Profit = Consistency Percentage · The consistency requirement (40%, or 50% with the add-on) applies only during the evaluation stage.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_PAYOUTS: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-payouts-12945796',
  scope: 'program',
  sourceType: 'official_payout_policy',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945796-lucidflex-payout-rules',
  sourceTitle: 'LucidFlex Payouts | Lucid Trading Help Center',
  sourceExcerpt:
    'All LucidFlex funded account payouts are split 90% to the trader and 10% to Lucid Trading · Trading Days with Profit: at least the minimum required profit on 5 separate days during the payout cycle; minimum profit resets after every approved payout — $100 (25K) / $150 (50K) / $200 (100K) / $250 (150K) · Traders must have positive net profit (even just $1) during each payout cycle in order to request a payout · Minimum payout request: $500 · Maximum payout request: 50% of their account balance up to a maximum dollar amount — $1.000/$2.000/$2.500/$3.000 · up to 5 payouts then moved live · There is no buffer balance that must be maintained in LucidFlex funded accounts · There is no fixed payout window · disbursed within 2 business days.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CUSTOM: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-custom-16226050',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16226050-lucidflex-customization-options',
  sourceTitle: 'LucidFlex Customization | Lucid Trading Help Center',
  sourceExcerpt:
    'Two settings: Daily Loss Limit On or Off; Consistency 40% or 50% — four unique LucidFlex account configurations · The DLL is a soft breach, so if you hit it you will simply be locked out until the next trading session · DLL On: enforced on both evaluation and funded accounts, lower evaluation purchase price, On Demand Payouts · DLL Off: No Daily Loss Limit is applied during either the evaluation or funded phase, higher evaluation purchase price, payouts follow the regular end-of-day schedule · Consistency applies to the evaluation only. Funded LucidFlex accounts have no consistency rule · Once selected, these settings cannot be changed for an active account.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_STORE: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-store-2026-12',
  scope: 'program',
  sourceType: 'official_program_page',
  sourceUrl: 'https://lucidtrading.com/wp-json/wc/store/v1/products?search=flex&per_page=20',
  sourceTitle: 'Lucid Trading — WooCommerce Store API (SKUs LucidFlex)',
  sourceExcerpt:
    'LucidFlex eval regular_price: $77.43 (25K TDV/NT e Rithmic), $128.43 (50K), $221.46 (100K), $332.69 (150K) · Resets: $54.00 (25K), $89.00 (50K), $155.00 (100K), $232.00 (150K) — idênticos entre SKUs TDV/NT e Rithmic · short_description 25K: "Profit Target: $1,250 / Daily Loss Limit: None / Max Loss Limit: $1,000 / Sizing: 2 Minis or 20 Micros / Consistency Rule: None / EOD Drawdown" · short_description 100K: "Daily Loss Limit: $1,800 / Consistency Rule: None".',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'Preços de listagem dos SKUs; o preço final varia conforme a configuração de checkout (DLL On/Off, add-on 50% — customization 16226050). Divergência de listagem: "Consistency Rule: None" contradiz os artigos de regra (40% padrão) — cópia de listagem tratada como desatualizada; a regra registrada vem do help center (canal de regras). Divergência mantida documentada no relatório Stage C.',
});

const E_FAQ: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-faq-general-flex',
  scope: 'program',
  sourceType: 'official_faq',
  sourceUrl: 'https://lucidtrading.com/general-faq/',
  sourceTitle: 'Lucid Trading — General FAQ',
  sourceExcerpt:
    'What time does the account reset?: Evaluation accounts reset daily at 4:45 PM EST and trading resumes at 6:00 PM EST, Sunday through Thursday · Can I hold trades overnight?: Overnight positions are not permitted in simulation accounts · Is news trading allowed?: Yes, news trading is allowed · EAs, bots and copy trading: You may use EAs, bots, and copy trading (in-platform and third-party) · Hedging: Hedging is strictly prohibited across accounts and with other firms · Profit Split: 90/10 for LucidPro, LucidFlex, and LucidDirect',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_HEDGING: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-hedging-11404734-flex',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404734-prohibited-hedging',
  sourceTitle: 'Lucid Trading — Prohibited Hedging',
  sourceExcerpt:
    'Hedging is strictly prohibited across accounts and with other firms · A detected hedge results in resetting the account to the prior day’s balance and you will not qualify for the on-demand option.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_SCALING: ContractualEvidence = makeEvidence({
  id: 'ev-lucidflex-scaling-12945808',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12945808-lucidflex-scaling-plan',
  sourceTitle: 'LucidFlex Scaling Plan | Lucid Trading Help Center',
  sourceExcerpt:
    'Simulated Profits → Contract Limits (minis, 1 mini = 10 micros): $25K 1 ($0–999), 2 ($1,000+) · $50K 2 ($0–999), 3 ($1,000–1,999), 4 ($2,000+) · $100K 3, 4, 5 ($2,000–2,999), 6 ($3,000+) · $150K 4, 5, 6 ($2,000–2,999), 8 ($3,000–4,499), 10 ($4,500+) · There is no scaling plan in the evaluation phase · The scaling plan updates at the end of each session · Since payouts reduce your simulated balance, your scaling tier may adjust downward',
  collectedAt: '2026-12-22',
  appliesToAccountSizes: SIZES,
});

const FLEX_EVIDENCE: ContractualEvidence[] = [
  E_SCALING,
  E_EVAL,
  E_FUNDED,
  E_DD,
  E_CONSIST,
  E_PAYOUTS,
  E_CUSTOM,
  E_STORE,
  E_FAQ,
  E_HEDGING,
];

// ---------------------------------------------------------------------------
// Programa LucidFlex
// ---------------------------------------------------------------------------

export const LUCID_FLEX_PROGRAM: PropFirmProgram = {
  firmId: LUCID_FIRM_ID,
  programId: PROGRAM_ID,
  programName: 'LucidFlex',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: EFF,
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...LUCID_FLEX_SIZES],
  sharedRules: {
    // EOD "highest closing balance" + trava initial+$100 (artigo de drawdown).
    drawdownMethodology: sv('trailing_eod_locked', 'verified', [E_DD.id]),
    drawdownBasis: sv('balance', 'verified', [E_DD.id]),
    // CONFIG REGISTRADA = DLL OFF: sem daily loss em nenhuma fase
    // ("No Daily Loss Limit is applied during either phase").
    dailyLossMethodology: sv('none', 'verified', [E_CUSTOM.id]),
    // A *feature* DLL (opcional) é soft breach — registrada no nível do
    // programa; a config ativa (OFF) não a aplica.
    breachMode: sv('soft', 'verified', [E_CUSTOM.id]),
    newsTradingRestricted: sv(false, 'verified', [E_FAQ.id]),
    weekendHoldingRestricted: sv(true, 'verified', [E_FAQ.id]),
    permittedStrategies: sv(
      ['Futuros (produtos aprovados)', 'EA/bots automatizados', 'Copy trading (in-platform e terceiros)'],
      'verified',
      [E_FAQ.id],
    ),
    // consistencyMethodology varia por fase → sharedRulesByPhase.
  },
  sharedRulesByPhase: {
    evaluation: {
      consistencyMethodology: sv('best_day_over_net_profit', 'verified', [E_CONSIST.id, E_EVAL.id]),
    },
    funded: {
      // "no consistency rule" + "applies only during the evaluation stage".
      consistencyMethodology: sv('none', 'verified', [E_FUNDED.id, E_CONSIST.id]),
    },
  },
  evidence: FLEX_EVIDENCE,
  verificationStatus: 'verified',
  history: [
    {
      id: 'h-lucidflex-2026-12-10',
      subject: {
        kind: 'program',
        key: { firmId: LUCID_FIRM_ID, programId: PROGRAM_ID, contractVersion: CONTRACT_VERSION },
      },
      contractVersion: CONTRACT_VERSION,
      recordedAt: COLLECTED_AT,
      changeSummary:
        'Registro inicial do programa LucidFlex (Stage C): 4 tamanhos oficiais; config registrada DLL OFF + consistência 40%; evidências próprias de eval/funded/drawdown/consistency/payouts/customization/loja/FAQ.',
    },
  ],
};

// ---------------------------------------------------------------------------
// Valores por tamanho
// ---------------------------------------------------------------------------

interface FlexSizeTerms {
  fee: number;
  reset: number;
  target: number;
  mll: number;
  minDaily: number;
  maxPayout: number;
  mini: number;
  micro: number;
  /** Scaling Plan da funded: [lucro a partir de, minis]. */
  scaling: [number, number][];
}

const TERMS: Record<number, FlexSizeTerms> = {
  25000: { fee: 77.43, reset: 54, target: 1250, mll: 1000, minDaily: 100, maxPayout: 1000, mini: 2, micro: 20, scaling: [[0, 1], [1000, 2]] },
  50000: { fee: 128.43, reset: 89, target: 3000, mll: 2000, minDaily: 150, maxPayout: 2000, mini: 4, micro: 40, scaling: [[0, 2], [1000, 3], [2000, 4]] },
  100000: { fee: 221.46, reset: 155, target: 6000, mll: 3000, minDaily: 200, maxPayout: 2500, mini: 6, micro: 60, scaling: [[0, 3], [1000, 4], [2000, 5], [3000, 6]] },
  150000: { fee: 332.69, reset: 232, target: 9000, mll: 4500, minDaily: 250, maxPayout: 3000, mini: 10, micro: 100, scaling: [[0, 4], [1000, 5], [2000, 6], [3000, 8], [4500, 10]] },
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
    verificationStatus: 'verified',
    evidence: [],
    model: `LucidFlex ${size / 1000}K (2026.11)`,
    category: 'Futuros',
    evaluationType: '1-Step',
    viability: 'Ideal',
    rulesSummary: `LucidFlex ${size / 1000}K · CONFIG REGISTRADA: DLL OFF + consistência 40% (standard) — sem daily loss nas fases, payouts EOD. Avaliação 1-Step: meta $${t.target.toLocaleString('pt-BR')}, MLL $${t.mll.toLocaleString('pt-BR')} EOD trailing (trava em $${(size + 100).toLocaleString('pt-BR')}), mínimo 3 dias com consistência 40% (2 dias com add-on 50%), sem prazo máximo, sem taxa de ativação. Funded: sem consistência, sem buffer, split 90/10, 5 dias com lucro mínimo $${t.minDaily.toLocaleString('pt-BR')}, saque $500–$${t.maxPayout.toLocaleString('pt-BR')} (50% do lucro), sem janela fixa, 5 saques → live. Configs alternativas (DLL ON com On Demand; 50% add-on) fixas na compra.`,
    operationalAlert:
      `Config registrada DLL OFF (payouts EOD). DLL ON exige valores por tamanho não publicados no help center (a listagem da loja traz $1.800 no 100K) e habilita On Demand 6:00 PM–3:45 PM ET. O Scaling Plan da funded começa em ${t.scaling[0]![1]} mini(s) e chega a ${t.mini}; as simulações em USD não cortam o lote. Preço de checkout varia por configuração.`,
    positionLimits: {
      maxMiniLots: t.mini,
      maxMicroLots: t.micro,
      notes: `Limite oficial: ${t.mini} mini or ${t.micro} micros (eval + funded + loja)`,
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
      // "Pass in as few as 3 days with 40% consistency" (config registrada).
      minTradingDays: sv(3, 'verified', [E_EVAL.id]),
      // "take as long as you need to pass".
      maxTradingDays: sv<number>(null, 'verified', [E_EVAL.id]),
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      // Config DLL OFF: ausência explícita em ambas as fases.
      dailyLossAmountUsd: sv<number>(null, 'verified', [E_CUSTOM.id]),
      consistencyPct: sv(40, 'verified', [E_CONSIST.id, E_EVAL.id]),
    },
    funded: {
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: sv<number>(null, 'verified', [E_CUSTOM.id]),
      // "no consistency rule" / "applies only during the evaluation stage".
      consistencyPct: sv<number>(null, 'verified', [E_FUNDED.id, E_CONSIST.id]),
      // "There is no buffer balance that must be maintained".
      profitBufferUsd: sv(0, 'verified', [E_PAYOUTS.id]),
      minProfitableDays: sv(5, 'verified', [E_PAYOUTS.id]),
      minDailyProfitUsd: sv(t.minDaily, 'verified', [E_PAYOUTS.id]),
      minWithdrawalUsd: sv(500, 'verified', [E_PAYOUTS.id]),
      maxPayoutUsd: sv(t.maxPayout, 'verified', [E_PAYOUTS.id]),
      maxWithdrawalPct: sv(50, 'verified', [E_PAYOUTS.id]),
      payoutFrequency: 'End of day (config DLL OFF registrada)',
      // "There is no fixed payout window".
      payoutCycleDays: sv(0, 'verified', [E_PAYOUTS.id]),
      profitSplitPct: sv(90, 'verified', [E_PAYOUTS.id, E_FAQ.id]),
      // Política de reembolso do LucidFlex não localizada (help center).
      refundOnFirstPayout: sv<boolean>(null, 'unverified', [], undefined),
      // Reconferido em 2026-12-22. "Once you request a payout from LucidFlex,
      // your MLL automatically adjusts to the Locked MLL Balance" — só o Flex
      // publica esta regra (Pro/Direct/Daily não).
      lockAfterFirstPayout: sv(true, 'verified', [E_DD.id]),
      // "positive net profit (even just $1) during each payout cycle".
      requireCycleNetProfit: sv(true, 'verified', [E_PAYOUTS.id]),
      // "up to 5 payouts"; depois do 5º a conta entra em revisão para Live.
      maxPayoutCount: sv(5, 'verified', [E_PAYOUTS.id]),
      scalingPlan: {
        tiers: t.scaling.map(([fromProfitUsd, minis]) => ({
          fromProfitUsd,
          maxMiniLots: minis,
          maxMicroLots: minis * 10,
        })),
        status: 'verified',
        sourceUrl: E_SCALING.sourceUrl,
        notes: 'Só na funded; atualiza no fim da sessão, sobe e desce com o lucro.',
      },
    },
    dailyLossResetClock: {
      time: '18:00',
      timezone: 'America/New_York',
      clockStatus: 'evidenced',
    },
    dailyLossSoftBreach: { maxOccurrences: null, windowDays: null },
  };
}

export const LUCID_FLEX_SIZE_RECORDS: AccountSizeContractRecord[] = [
  ...LUCID_FLEX_SIZES.map(buildRecord),
];

// ---------------------------------------------------------------------------
// Materialização estrita
// ---------------------------------------------------------------------------

export const LUCID_FLEX_PRESETS: PropFirmPreset[] = [];
export const LUCID_FLEX_MATERIALIZE_FAILURES: { key: string; issues: string[] }[] = [];

for (const record of LUCID_FLEX_SIZE_RECORDS) {
  const result = resolveAndMaterialize({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_FLEX_PROGRAM,
    account: record,
  });
  if (result.ok) {
    LUCID_FLEX_PRESETS.push(result.preset);
  } else {
    LUCID_FLEX_MATERIALIZE_FAILURES.push({ key: JSON.stringify(record.key), issues: result.issues });
  }
}

// ---------------------------------------------------------------------------
// Cobertura
// ---------------------------------------------------------------------------

export const LUCID_FLEX_COVERAGE: CoverageEntry[] = [
  {
    scope: 'program',
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes: 'Regras verified (drawdown/consistency/payouts/customization/FAQ/loja). Aberto: valores DLL-ON por tamanho não publicados; refundOnFirstPayout unverified; divergência de listagem da loja (Consistency None vs 40%); preço final varia por configuração de checkout.',
  },
  ...LUCID_FLEX_SIZES.map((size) => ({
    scope: 'account_size' as const,
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    accountSize: size,
    contractVersion: CONTRACT_VERSION,
    status: 'partial' as CoverageEntry['status'],
    checkedAt: COLLECTED_AT,
    notes:
      'Fee/reset da loja (cross-validado entre SKUs), targets/MLL/DLL OFF/consistency/payouts verified. Aberto: preço por configuração de checkout; DLL-ON; refund.',
  })),
];

export const LUCID_FLEX_SIZES_NOT_OFFERED = [
  5000, 10000, 15000, 20000, 75000, 125000, 200000, 250000, 300000, 400000, 500000,
];
