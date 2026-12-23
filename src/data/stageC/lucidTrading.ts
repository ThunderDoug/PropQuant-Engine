/**
 * Stage C · Lucid Trading — escopo FIRM + programa LucidPro (1/4 da sequência
 * Pro → Flex → Daily → Direct).
 *
 * REGRAS DE OURO APLICADAS AQUI:
 * - Somente fontes oficiais (lucidtrading.com + support.lucidtrading.com);
 *   leads de terceiros NUNCA viram `verified`.
 * - Identidade: `firmId + programId + contractVersion` (programa) e
 *   `+ accountSize` (tamanho). NENHUM planId.
 * - Conflito oficial permanece `conflict` — nunca resolvido por cronologia:
 *   LucidPro 25K funded DLL = $600 (artigo Funded `12890069`) vs None
 *   (artigo DLL `12890122`) → o registro25K existe, mas NÃO materializa preset.
 * - Reset clock: `18:00 America/New_York` com status `evidenced` — cadeia
 *   oficial: FAQ ("trading resumes at 6:00 PM EST") + artigo DLL
 *   ("restricted until the next trading session"). O default técnico
 *   17:00 America/New_York NUNCA é usado como evidência contratual.
 * - Valores críticos ausentes permanecem ausentes (sem `?? 0`/`?? 80`).
 *
 * Descoberta de tamanhos (fontes oficiais, tabelas COMPLETAS):
 *   LucidPro oferece 25K / 50K / 100K / 150K (homepage + artigo de avaliação).
 *   NÃO oferecido: 5K/10K/15K/20K/75K/125K/200K/250K/300K/400K/500K (ausentes
 *   das tabelas oficiais completas). Nenhum tamanho descontinuado conhecido.
 *   LucidMaxx/LucidBlack/LucidX são OUTRAS linhas — fora do escopo Stage C.
 */
import type {
  AccountSizeContractRecord,
  ContractualEvidence,
  CoverageEntry,
  FirmScopeRules,
  PropFirmProgram,
  ScopedRuleValue,
} from '../../types/contractualCatalog';
import type { DailyLossMethodology, PropFirmPreset, VerificationStatus } from '../../types/quant';
import { makeEvidence } from '../../utils/contractualCatalog';
import { resolveAndMaterialize } from '../../utils/contractualResolver';

// ---------------------------------------------------------------------------
// Constantes contratuais desta unidade de pesquisa
// ---------------------------------------------------------------------------

export const LUCID_FIRM_ID = 'lucid-trading';
const PROGRAM_ID = 'lucidpro';
const CONTRACT_VERSION = '2026.11'; // mesma versão do catálogo Stage 0 (§c)
const COLLECTED_AT = '2026-12-10';
const EFF = '2026-11-01'; // vigência declarada do contrato 2026.11
/** Tamanhos OFICIAIS do LucidPro (tabelas completas homepage + eval article). */
export const LUCID_PRO_SIZES = [25000, 50000, 100000, 150000] as const;

/** Helper local — ScopedRuleValue com coleta Stage C e vigência do contrato. */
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

// ---------------------------------------------------------------------------
// Evidências oficiais (escopo program + cobertura explícita de tamanhos)
// ---------------------------------------------------------------------------

const SIZES = [...LUCID_PRO_SIZES];

const E_HOME: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-home-2026-12',
  scope: 'program',
  sourceType: 'official_program_page',
  sourceUrl: 'https://lucidtrading.com/',
  sourceTitle: 'Lucid Trading — LucidPro Evaluation (cards de preço oficiais)',
  sourceExcerpt:
    'LucidPro Evaluation: One Time Fee $117.43 (25K) / $181.43 (50K) / $280.16 (100K) / $375.96 (150K), cupom $82.20/$127/$196.11/$263.17 no checkout · Pass Target $1.250/$3.000/$6.000/$9.000 · MLL $1.000/$2.000/$3.000/$4.500 · Max Contract Size 2 micro / 20 nano até 10 micro / 100 nano · Drawdown Type End Of Day Trailing · Reset Fee $82/$127/$196.11/$263.17 · One activation FREE · pass in as little as one day · No monthly subscription required',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FEES: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-fees-11404620',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404620-simulated-account-fees',
  sourceTitle: 'Simulated Account Fees | Lucid Trading Help Center',
  sourceExcerpt:
    'LucidPro Evaluation and LucidDirect accounts are purchased by paying a one-time fee. There is no subscription and no automatic rebilling. Since there is no monthly billing cycle, you will need to purchase a reset if you wish to restart your evaluation account. Resets are not automatic or free. There is no activation fee to upgrade a LucidPro Evaluation to a LucidPro Funded.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_EVAL: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-eval-12890029',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890029-lucidpro-evaluation-account',
  sourceTitle: 'LucidPro Evaluation Account | Lucid Trading Help Center',
  sourceExcerpt:
    'Account Size · Profit Target · Max Loss Limit · Daily Loss Limit · Max Size — $25,000 · $1,250 · $1,000 · None · 2 mini or 20 micros · $50,000 · $3,000 · $2,000 · $1,200 · 4 mini or 40 micros · $100,000 · $6,000 · $3,000 · $1,800 · 6 mini or 60 micros · $150,000 · $9,000 · $4,500 · $2,700 · 10 mini or 100 micros · One-time fee, no monthly rebilling, take as long as you need to pass · Pass the evaluation in one trading day · Real time activation, upgrade to funded account within 5-30 minutes of hitting profit target · No activation fees to upgrade to funded account',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DD: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-dd-12890136',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890136-lucidpro-drawdown-rules',
  sourceTitle: 'LucidPro Drawdown Rules | Lucid Trading Help Center',
  sourceExcerpt:
    'Drawdown type: EOD Trailing — evaluation and funded accounts use the highest closing balance of the day · The MLL trails the account balance until it reaches the Initial Trail Balance, then locks at the initial balance plus $100 · Initial Trail Balance: $26.100 (25K) / $52.100 (50K) / $103.100 (100K) / $154.600 (150K) · Locked MLL Balance: $25.100 / $50.100 / $100.100 / $150.100',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_DLL: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-dll-12890122',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890122-lucidpro-daily-loss-limit-rules',
  sourceTitle: 'LucidPro Daily Loss Limit Rules | Lucid Trading Help Center',
  sourceExcerpt:
    'Evaluation DLL: 25K None, 50K $1.200, 100K $1.800, 150K $2.700 · Funded DLL: 25K None (Initial Trail Balance $26.100), 50K $1.200, 100K $1.800, 150K $2.700 · All DLLs are considered soft breaches and never breach the account · The DLL feature has a $0 fee and can be turned on or off · If you pass your evaluation without the DLL enabled, your funded account will have the same Fixed DLL values used in the evaluation · LucidScale profits = 60% of the highest EOD profit',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FUNDED: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-funded-12890069',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890069-lucidpro-funded-account',
  sourceTitle: 'LucidPro Funded Account Rules | Lucid Trading Help Center',
  sourceExcerpt:
    'Fixed DLL (optional): $600 (25K) / $1.200 (50K) / $1.800 (100K) / $2.700 (150K) · MLL: $1.000/$2.000/$3.000/$4.500 · All profits are evaluated with End of Day balance · Profit Goals: $250/$500/$750/$1.000 · Scaling Plan: Not available · No Payout Caps',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
  verificationNotes:
    'ATENÇÃO: a coluna "Fixed DLL (optional)" deste artigo traz $600 para 25K, divergindo do artigo de DLL (None para 25K). Conflito mantido — nunca resolvido por cronologia (Stage C §conflitos).',
});

const E_PAYOUTS: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-payouts-12890092',
  scope: 'program',
  sourceType: 'official_payout_policy',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890092-lucidpro-payout-rules',
  sourceTitle: 'LucidPro Payout Rules | Lucid Trading Help Center',
  sourceExcerpt:
    'Payout Profit Goals: $250 (25K) / $500 (50K) / $750 (100K) / $1.000 (150K) · This profit goal resets after each payout · Your largest single-day profit must be no more than 40% of your total profit during the payout cycle · Profit Buffer: must exceed the Initial MLL + $100 (Buffer Balance $26.100/$52.100/$103.100/$154.600) · Minimum Withdrawal $500 · Maximum First Payout: $1.000/$2.000/$2.500/$3.000 · Maximum Each Payout after First: $1.500/$2.500/$3.000/$3.500 · All of the following requirements must be met: profit goals, consistency rule 40%, profit buffer · There is no fixed payout window · Profits are distributed within two business days · Payout Profit Split: Trader 90% / Lucid 10%',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_CONSIST: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-consist-12890109',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/12890109-lucidpro-consistency-rules',
  sourceTitle: 'LucidPro Consistency Rules | Lucid Trading Help Center',
  sourceExcerpt:
    'The consistency rule applies only during the funded account stage · Consistency limit: 40% of highest day over net profit · Consistency formula: (highest day of net profit / current account total profit) × 100 · The 40% consistency limit applies to Lucid accounts purchased or reset on or after November 28, 2025.',
  collectedAt: COLLECTED_AT,
  effectiveDate: '2025-11-28',
  appliesToAccountSizes: SIZES,
});

const E_CUSTOM: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-custom-16226068',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16226068-lucidpro-customization-options',
  sourceTitle: 'LucidPro Customization Options | Lucid Trading Help Center',
  sourceExcerpt:
    'Daily Loss Limit: Optional add-on (On/Off) — choose whether to have a daily loss limit on your account · The DLL setting is fixed once the purchase is complete · With DLL enabled, you unlock On Demand payouts, available daily from 6:00 PM ET to 3:45 PM ET · Hedging results in forfeiting the on-demand option.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_FAQ: ContractualEvidence = makeEvidence({
  id: 'ev-lucid-faq-general',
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
  id: 'ev-lucid-hedging-11404734',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/11404734-prohibited-hedging',
  sourceTitle: 'Lucid Trading — Prohibited Hedging',
  sourceExcerpt:
    'Hedging is strictly prohibited across accounts and with other firms · If you place opposing positions in the same contract, all positions will be held until they are flattened at market · A detected hedge results in resetting the account to the prior day’s balance and you will not qualify for the on-demand option.',
  collectedAt: COLLECTED_AT,
  appliesToAccountSizes: SIZES,
});

const E_LIVE: ContractualEvidence = makeEvidence({
  id: 'ev-lucidpro-live-16558826',
  scope: 'program',
  sourceType: 'official_help_center',
  sourceUrl: 'https://support.lucidtrading.com/en/articles/16558826-new-live-structure',
  sourceTitle: 'New Live Structure | Lucid Trading Help Center',
  sourceExcerpt:
    'After receiving the final payout (Payout 5) on their Flex, Pro, or Direct plan · Payout 5 represents the maximum payout level, not a guaranteed minimum for live eligibility. This maximum payout level applies to Flex, Pro, and Direct plans. · All live transitions occur at the discretion of the Lucid risk team.',
  collectedAt: '2026-12-22',
  appliesToAccountSizes: SIZES,
});

const PRO_EVIDENCE: ContractualEvidence[] = [
  E_LIVE,
  E_HOME,
  E_FEES,
  E_EVAL,
  E_DD,
  E_DLL,
  E_FUNDED,
  E_PAYOUTS,
  E_CONSIST,
  E_CUSTOM,
  E_FAQ,
  E_HEDGING,
];

// ---------------------------------------------------------------------------
// Escopo FIRM — vazio nesta etapa: NENHUMA regra é universalmente ESTABELECIDA
// (a FAQ cobre Pro/Flex/Direct, não Daily; hedging sem faceta própria).
// Registros de programa nunca herdam de outro programa (§3.3).
// ---------------------------------------------------------------------------

export const LUCID_TRADING_FIRM: FirmScopeRules = {
  firmId: LUCID_FIRM_ID,
  firmName: 'Lucid Trading',
  collectedAt: COLLECTED_AT,
  sharedRules: {},
  evidence: [],
};

// ---------------------------------------------------------------------------
// Programa LucidPro — regras compartilhadas entre os 4 tamanhos
// ---------------------------------------------------------------------------

export const LUCID_PRO_PROGRAM: PropFirmProgram = {
  firmId: LUCID_FIRM_ID,
  programId: PROGRAM_ID,
  programName: 'LucidPro',
  contractVersion: CONTRACT_VERSION,
  effectiveDate: EFF,
  collectedAt: COLLECTED_AT,
  coveredAccountSizes: [...LUCID_PRO_SIZES],
  sharedRules: {
    // EOD trailing que TRAVA no saldo inicial + $100 (artigo de drawdown).
    drawdownMethodology: sv('trailing_eod_locked', 'verified', [E_DD.id]),
    // "highest closing balance of the day" → basis balance (nunca equity).
    drawdownBasis: sv('balance', 'verified', [E_DD.id]),
    // DLL é recurso das DUAS fases (valores por tamanho); soft breach.
    dailyLossMethodology: sv('balance_based', 'verified', [E_DLL.id]),
    breachMode: sv('soft', 'verified', [E_DLL.id]),
    // FAQ: news trading permitido; overnight proibido em sim.
    newsTradingRestricted: sv(false, 'verified', [E_FAQ.id]),
    weekendHoldingRestricted: sv(true, 'verified', [E_FAQ.id]),
    permittedStrategies: sv(
      ['Futuros (produtos aprovados)', 'EA/bots automatizados', 'Copy trading (in-platform e terceiros)'],
      'verified',
      [E_FAQ.id],
    ),
    // consistencyMethodology VARIA POR FASE → sharedRulesByPhase abaixo.
  },
  sharedRulesByPhase: {
    evaluation: {
      // "applies only during the funded account stage" → avaliação sem regra.
      consistencyMethodology: sv('none', 'verified', [E_CONSIST.id]),
    },
    funded: {
      consistencyMethodology: sv('best_day_over_net_profit', 'verified', [E_CONSIST.id], '2025-11-28'),
    },
  },
  evidence: PRO_EVIDENCE,
  verificationStatus: 'verified',
  history: [
    {
      id: 'h-lucidpro-2026-12-10',
      subject: {
        kind: 'program',
        key: { firmId: LUCID_FIRM_ID, programId: PROGRAM_ID, contractVersion: CONTRACT_VERSION },
      },
      contractVersion: CONTRACT_VERSION,
      recordedAt: COLLECTED_AT,
      changeSummary:
        'Registro inicial do programa LucidPro (Stage C): regras de avaliação/funded coletadas de fontes oficiais; 4 tamanhos cobertos; conflito 25K DLL funded mantido.',
    },
  ],
};

// ---------------------------------------------------------------------------
// Valores por tamanho (fontes oficiais — tabelas completas)
// ---------------------------------------------------------------------------

interface SizeTerms {
  fee: number;
  reset: number;
  target: number;
  mll: number;
  /** DLL avaliação — null = ausente (25K). */
  dllEval: number | null;
  /** DLL funded — null = AUSENTE não conflitante; 'conflict' no 25K. */
  dllFunded: number | null | 'conflict';
  micro: number;
  nano: number;
  /** Meta mínima de lucro de cada ciclo de saque. */
  payoutGoal: number;
  /** Teto do 2º saque em diante. */
  laterPayoutCap: number;
}

const TERMS: Record<number, SizeTerms> = {
  25000: { fee: 117.43, reset: 82, target: 1250, mll: 1000, dllEval: null, dllFunded: 'conflict', micro: 2, nano: 20, payoutGoal: 250, laterPayoutCap: 1500 },
  50000: { fee: 181.43, reset: 127, target: 3000, mll: 2000, dllEval: 1200, dllFunded: 1200, micro: 4, nano: 40, payoutGoal: 500, laterPayoutCap: 2500 },
  100000: { fee: 280.16, reset: 196.11, target: 6000, mll: 3000, dllEval: 1800, dllFunded: 1800, micro: 6, nano: 60, payoutGoal: 750, laterPayoutCap: 3000 },
  150000: { fee: 375.96, reset: 263.17, target: 9000, mll: 4500, dllEval: 2700, dllFunded: 2700, micro: 10, nano: 100, payoutGoal: 1000, laterPayoutCap: 3500 },
};

function buildRecord(size: number): AccountSizeContractRecord {
  const t = TERMS[size];
  const conflicted = t.dllFunded === 'conflict';

  const dllEvalValue: ScopedRuleValue<number> = sv<number>(t.dllEval, 'verified', [E_EVAL.id, E_DLL.id]);
  const dllFundedValue: ScopedRuleValue<number> = conflicted
    ? sv<number>(null, 'conflict', [E_DLL.id, E_FUNDED.id])
    : sv<number>(t.dllFunded as number, 'verified', [E_DLL.id, E_FUNDED.id]);

  return {
    key: {
      firmId: LUCID_FIRM_ID,
      programId: PROGRAM_ID,
      accountSize: size,
      contractVersion: CONTRACT_VERSION,
    },
    collectedAt: COLLECTED_AT,
    effectiveDate: EFF,
    verificationStatus: conflicted ? 'conflict' : 'verified',
    evidence: [], // evidência é do programa (refs em cada valor); nada é copiado
    model: `LucidPro ${size / 1000}K (2026.11)`,
    category: 'Futuros',
    evaluationType: '1-Step',
    viability: 'Ideal',
    rulesSummary: conflicted
      ? `LucidPro ${size / 1000}K · avaliação 1-Step, meta $${t.target.toLocaleString('pt-BR')}, MLL $${t.mll.toLocaleString('pt-BR')} EOD trailing com trava em $${(size + 100).toLocaleString('pt-BR')}, DLL de avaliação ausente. FUNDED COM CONFLITO OFICIAL de DLL ($600 vs ausente) — preset não materializado até resolução documentada.`
      : `LucidPro ${size / 1000}K · avaliação 1-Step (passa em 1 dia, sem prazo máximo), meta $${t.target.toLocaleString('pt-BR')}, MLL $${t.mll.toLocaleString('pt-BR')} EOD trailing (trava em $${(size + 100).toLocaleString('pt-BR')}), DLL fixa $${t.dllEval!.toLocaleString('pt-BR')} (soft, config DLL-ON, sessão reinicia 6:00 PM EST), sem taxa de ativação. Funded: mesmos limites, consistência 40% melhor dia, buffer $${(t.mll + 100).toLocaleString('pt-BR')}, split 90/10, saque mínimo $500, sem janela fixa de payout, sem plano de escala.`,
    operationalAlert: conflicted
      ? undefined
      : 'DLL soft por sessão (reset 6:00 PM EST); config registrada = DLL ON (on-demand 6:00 PM–3:45 PM ET). Limite de contratos NÃO registrado: homepage (micro/nano) diverge do artigo de avaliação (mini/micro) — conflito de unidades.',
    pricing: {
      evaluationFee: sv(t.fee, 'verified', [E_HOME.id]),
      activationFee: sv(0, 'verified', [E_FEES.id, E_EVAL.id]),
      resetFee: sv(t.reset, 'verified', [E_HOME.id]),
      monthlySubscription: sv(0, 'verified', [E_FEES.id, E_HOME.id]),
    },
    evaluation: {
      phase1TargetUsd: sv(t.target, 'verified', [E_EVAL.id]),
      phase2TargetUsd: sv(0, 'verified', [E_EVAL.id]),
      // "Pass the evaluation in one trading day" → piso de 1 dia estabelecido.
      minTradingDays: sv(1, 'verified', [E_EVAL.id]),
      // "take as long as you need to pass" → sem prazo máximo.
      maxTradingDays: sv<number>(null, 'verified', [E_EVAL.id]),
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: dllEvalValue,
      // "applies only during the funded account stage" → avaliação sem regra.
      consistencyPct: sv<number>(null, 'verified', [E_CONSIST.id]),
    },
    funded: {
      drawdownAmountUsd: sv(t.mll, 'verified', [E_DD.id]),
      drawdownLockOffsetUsd: sv(100, 'verified', [E_DD.id]),
      dailyLossAmountUsd: dllFundedValue,
      consistencyPct: sv(40, 'verified', [E_CONSIST.id], '2025-11-28'),
      // Buffer = MLL inicial + $100 (payout article: Buffer Balance).
      profitBufferUsd: sv(t.mll + 100, 'verified', [E_PAYOUTS.id]),
      // Lista FECHADA de requisitos de payout ("All of the following…").
      minProfitableDays: sv(0, 'verified', [E_PAYOUTS.id]),
      minDailyProfitUsd: sv(0, 'verified', [E_PAYOUTS.id]),
      minWithdrawalUsd: sv(500, 'verified', [E_PAYOUTS.id]),
      maxPayoutUsd: sv(size === 25000 ? 1000 : size === 50000 ? 2000 : size === 100000 ? 2500 : 3000, 'verified', [E_PAYOUTS.id]),
      maxWithdrawalPct: sv<number>(null, 'missing', [], undefined),
      payoutFrequency: 'Sob demanda (DLL ON) ou no fim do dia (DLL OFF)',
      // "There is no fixed payout window" → piso de ciclo = 0 dias.
      payoutCycleDays: sv(0, 'verified', [E_PAYOUTS.id]),
      profitSplitPct: sv(90, 'verified', [E_FAQ.id, E_PAYOUTS.id]),
      // Política de reembolso do LucidPro NÃO localizada nas fontes oficiais
      // (a "Refund Policy" do help center é do LucidDaily) → desconhecido.
      refundOnFirstPayout: sv<boolean>(null, 'unverified', [], undefined),
      // Reconferido em 2026-12-22: consistência de 40% e meta são do ciclo e
      // reiniciam a cada saque ("These conditions reset after every approved payout").
      requireCycleNetProfit: sv(true, 'verified', [E_PAYOUTS.id]),
      payoutCapSchedule: [{ fromPayout: 2, capUsd: sv(t.laterPayoutCap, 'verified', [E_PAYOUTS.id]) }],
      maxPayoutCount: sv(5, 'verified', [E_LIVE.id]),
      // LucidScale: 60% do maior lucro de fechamento, acima do Initial Trail Balance.
      ...(typeof t.dllFunded === 'number'
        ? {
            dailyLossScaling: sv(
              { pctOfPeakProfit: 60, activationProfitUsd: t.mll + 100 },
              'verified',
              [E_DLL.id],
            ),
          }
        : {}),
      cycleProfitGoalUsd: {
        first: sv(t.payoutGoal, 'verified', [E_PAYOUTS.id]),
        subsequent: sv(t.payoutGoal, 'verified', [E_PAYOUTS.id]),
      },
    },
    dailyLossResetClock: {
      time: '18:00',
      timezone: 'America/New_York',
      clockStatus: 'evidenced',
    },
    dailyLossSoftBreach: { maxOccurrences: null, windowDays: null },
    ...(conflicted
      ? {
          phaseSharedRuleOverrides: {
            evaluation: {
              // 25K: DLL ausente NA AVALIAÇÃO (duas fontes concordam — None).
              dailyLossMethodology: sv('none', 'verified', [E_EVAL.id, E_DLL.id]),
            },
            funded: {
              // 25K: $600 (Funded article) vs None (DLL article) → CONFLITO.
              dailyLossMethodology: sv<DailyLossMethodology>(null, 'conflict', [E_DLL.id, E_FUNDED.id]),
            },
          },
        }
      : {}),
  };
}

export const LUCID_PRO_SIZE_RECORDS: AccountSizeContractRecord[] = [
  ...LUCID_PRO_SIZES.map(buildRecord),
];

// ---------------------------------------------------------------------------
// Materialização estrita (gate da Stage B): presets que FALHAM ficam de fora
// do catálogo ativo — visíveis apenas em `LUCID_PRO_MATERIALIZE_FAILURES`.
// ---------------------------------------------------------------------------

export const LUCID_PRO_PRESETS: PropFirmPreset[] = [];
export const LUCID_PRO_MATERIALIZE_FAILURES: { key: string; issues: string[] }[] = [];

for (const record of LUCID_PRO_SIZE_RECORDS) {
  const result = resolveAndMaterialize({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_PRO_PROGRAM,
    account: record,
  });
  if (result.ok) {
    LUCID_PRO_PRESETS.push(result.preset);
  } else {
    LUCID_PRO_MATERIALIZE_FAILURES.push({ key: JSON.stringify(record.key), issues: result.issues });
  }
}

// ---------------------------------------------------------------------------
// Cobertura explícita (§3.10) — distingue complete/parcial/conflito
// ---------------------------------------------------------------------------

export const LUCID_PRO_COVERAGE: CoverageEntry[] = [
  {
    scope: 'firm',
    firmId: LUCID_FIRM_ID,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes: 'Stage C: programa LucidPro investigado; LucidFlex/LucidDaily/LucidDirect ainda não (sequência Pro→Flex→Daily→Direct).',
  },
  {
    scope: 'program',
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    contractVersion: CONTRACT_VERSION,
    status: 'partial',
    checkedAt: COLLECTED_AT,
    notes: 'Regras verified (drawdown/DLL/consistency/payouts/FAQ). Aberto: refundOnFirstPayout não localizado (unverified); limite de contratos em conflito de unidades (homepage micro/nano vs artigo mini/micro); 25K funded DLL em conflito.',
  },
  ...LUCID_PRO_SIZES.map((size) => ({
    scope: 'account_size' as const,
    firmId: LUCID_FIRM_ID,
    programId: PROGRAM_ID,
    accountSize: size,
    contractVersion: CONTRACT_VERSION,
    status: (size === 25000 ? 'conflict' : 'partial') as CoverageEntry['status'],
    checkedAt: COLLECTED_AT,
    notes:
      size === 25000
        ? 'DLL funded conflitante ($600 vs None) — preset não materializado. Demais termos verified.'
        : 'Fee/targets/MLL/DLL/drawdown/consistency/payouts verified. Aberto: refundOnFirstPayout (unverified); maxWithdrawalPct ausente (sem teto percentual declarado); limite de contratos em conflito de unidades.',
  })),
];

// Nota de tamanho NÃO OFERECIDO (descoberta por ausência em tabelas oficiais
// completas) — sem preset, sem registro: fica no relatório Stage C.
export const LUCID_PRO_SIZES_NOT_OFFERED = [5000, 10000, 15000, 20000, 75000, 125000, 200000, 250000, 300000, 400000, 500000];
