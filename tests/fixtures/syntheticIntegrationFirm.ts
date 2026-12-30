/**
 * Stage H · G10 — Synthetic new-firm fixture (FICTIONAL DATA ONLY).
 *
 * "Zenith Futures" é uma firma IMAGINÁRIA criada para demonstrar que o
 * pipeline de integração é reutilizável além da Lucid. NUNCA entra no
 * catálogo de produção nem no registro oficial de evidências:
 * - URLs usam o TLD reservado `.invalid` (RFC 2606) — não resolvem;
 * - ids são prefixados `synthetic-`;
 * - todo excerpt carrega a marca `FICTIONAL SYNTHETIC FIXTURE`.
 *
 * Variedade coberta (requisitos do briefing G10):
 * -2 programas (avaliação 1-Step + Instant);
 * -2+ tamanhos por programa;
 * - drawdown estático (firma) vs trailing EOD (override do tamanho);
 * - DLL balance_based (programa) vs equity_based (override);
 * -1 tier de payout publicado no preset + tier2 declarado fora do schema;
 * - ciclos de payout diferentes (14 vs 0);
 * -1 campo contratual não resolvido (teto/% de saque missing);
 * -1 conflito contratual (override divergente não-verificado);
 * -1 regra econômica não suportada (tier progression + scaling declarado).
 */
import type {
  AccountSizeContractRecord,
  FirmScopeRules,
  PropFirmProgram,
} from '../../src/types/contractualCatalog';
import { makeEvidence } from '../../src/utils/contractualCatalog';
import type { CompatibilityContext } from '../../src/utils/integration/compatibility';
import type { UncertaintyRegisterEntry } from '../../src/utils/contractualTransparencyData';

export const SYNTHETIC_MARK = 'FICTIONAL SYNTHETIC FIXTURE — hypothetical, NOT A REAL FIRM';
export const SYNTHETIC_FIRM_ID = 'synthetic-zenith';
export const SYNTHETIC_CONTRACT_VERSION = '2026-h-synthetic';
const COLLECTED = '2026-12-10';

function cv<T>(
  value: T | null,
  status: 'verified' | 'unverified' | 'missing' = 'verified',
  evidenceRefs: string[] = [],
) {
  return { value, status, evidenceRefs, collectedAt: COLLECTED };
}

// ---------------------------------------------------------------------------
// Evidência (registrada APENAS neste módulo — fora do registro oficial)
// ---------------------------------------------------------------------------

export const syntheticEvidence = {
  firmTerms: makeEvidence({
    id: 'synthetic-zenith-firm-terms',
    scope: 'firm',
    sourceType: 'official_terms',
    sourceUrl: 'https://zenith-futures.example.invalid/terms',
    sourceExcerpt: `${SYNTHETIC_MARK}: static end-of-day drawdown, equity basis.`,
    collectedAt: COLLECTED,
  }),
  evalProgram: makeEvidence({
    id: 'synthetic-zenith-eval-program',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://zenith-futures.example.invalid/programs/eval',
    sourceExcerpt:
      `${SYNTHETIC_MARK}: payout tiers — tier 1 cap $1,000; tier 2 cap $2,000 per cycle; window 14 days.`,
    collectedAt: COLLECTED,
    appliesToAccountSizes: [25000, 50000],
  }),
  instantProgram: makeEvidence({
    id: 'synthetic-zenith-instant-program',
    scope: 'program',
    sourceType: 'official_program_page',
    sourceUrl: 'https://zenith-futures.example.invalid/programs/instant',
    sourceExcerpt: `${SYNTHETIC_MARK}: straight-to-funded, no fixed payout window, scaling model published.`,
    collectedAt: COLLECTED,
    appliesToAccountSizes: [50000],
  }),
  size25k: makeEvidence({
    id: 'synthetic-zenith-size-25k',
    scope: 'account_size',
    sourceType: 'official_program_page',
    sourceUrl: 'https://zenith-futures.example.invalid/plans/25000',
    sourceExcerpt: `${SYNTHETIC_MARK}: 25K plan terms.`,
    collectedAt: COLLECTED,
  }),
  size50k: makeEvidence({
    id: 'synthetic-zenith-size-50k',
    scope: 'account_size',
    sourceType: 'official_program_page',
    sourceUrl: 'https://zenith-futures.example.invalid/plans/50000',
    sourceExcerpt: `${SYNTHETIC_MARK}: 50K plan terms.`,
    collectedAt: COLLECTED,
  }),
  size10k: makeEvidence({
    id: 'synthetic-zenith-size-10k',
    scope: 'account_size',
    sourceType: 'official_program_page',
    sourceUrl: 'https://zenith-futures.example.invalid/plans/10000',
    sourceExcerpt: `${SYNTHETIC_MARK}: 10K legacy plan page (regras do programa não cobrem este tamanho).`,
    collectedAt: COLLECTED,
  }),
};

// ---------------------------------------------------------------------------
// Firm / programs
// ---------------------------------------------------------------------------

export const syntheticFirm: FirmScopeRules = {
  firmId: SYNTHETIC_FIRM_ID,
  firmName: 'Zenith Futures (FICTIONAL)',
  collectedAt: COLLECTED,
  sharedRules: {
    drawdownMethodology: {
      value: 'static',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.firmTerms.id],
      collectedAt: COLLECTED,
    },
    drawdownBasis: {
      value: 'equity',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.firmTerms.id],
      collectedAt: COLLECTED,
    },
    consistencyMethodology: {
      value: 'best_day_over_net_profit',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.firmTerms.id],
      collectedAt: COLLECTED,
    },
  },
  evidence: [syntheticEvidence.firmTerms],
};

export const syntheticEvalProgram: PropFirmProgram = {
  firmId: SYNTHETIC_FIRM_ID,
  programId: 'zenith-eval',
  programName: 'Zenith 1-Step Evaluation (FICTIONAL)',
  contractVersion: SYNTHETIC_CONTRACT_VERSION,
  collectedAt: COLLECTED,
  coveredAccountSizes: [25000, 50000],
  sharedRules: {
    dailyLossMethodology: {
      value: 'balance_based',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.evalProgram.id],
      collectedAt: COLLECTED,
    },
  },
  evidence: [syntheticEvidence.evalProgram],
  verificationStatus: 'verified',
  history: [],
};

export const syntheticInstantProgram: PropFirmProgram = {
  firmId: SYNTHETIC_FIRM_ID,
  programId: 'zenith-instant',
  programName: 'Zenith Instant Funding (FICTIONAL)',
  contractVersion: SYNTHETIC_CONTRACT_VERSION,
  collectedAt: COLLECTED,
  coveredAccountSizes: [50000],
  sharedRules: {
    dailyLossMethodology: {
      value: 'equity_based',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.instantProgram.id],
      collectedAt: COLLECTED,
    },
  },
  evidence: [syntheticEvidence.instantProgram],
  verificationStatus: 'verified',
  history: [],
};

// ---------------------------------------------------------------------------
// Account sizes
// ---------------------------------------------------------------------------

type AccountOpts = {
  sharedRuleOverrides?: AccountSizeContractRecord['sharedRuleOverrides'];
  funded?: Partial<AccountSizeContractRecord['funded']>;
};

function baseFunded(sizeEvidenceId: string) {
  return {
    drawdownAmountUsd: cv(2000, 'verified', [sizeEvidenceId]),
    dailyLossAmountUsd: cv(1000, 'verified', [sizeEvidenceId]),
    consistencyPct: cv(20, 'verified', [sizeEvidenceId]),
    profitBufferUsd: cv(0, 'verified', [sizeEvidenceId]),
    minProfitableDays: cv(5, 'verified', [sizeEvidenceId]),
    minDailyProfitUsd: cv(0, 'verified', [sizeEvidenceId]),
    minWithdrawalUsd: cv(500, 'verified', [sizeEvidenceId]),
    maxPayoutUsd: cv(1000, 'verified', [sizeEvidenceId]),
    maxWithdrawalPct: cv(null, 'missing', []),
    payoutFrequency: 'On demand',
    payoutCycleDays: cv(14, 'verified', [sizeEvidenceId]),
    profitSplitPct: cv(90, 'verified', [sizeEvidenceId]),
    refundOnFirstPayout: cv(false, 'verified', [sizeEvidenceId]),
  };
}

function makeSyntheticAccount(
  programId: string,
  accountSize: number,
  opts: AccountOpts = {},
): AccountSizeContractRecord {
  const evidenceId =
    accountSize === 25000
      ? syntheticEvidence.size25k.id
      : accountSize === 50000
        ? syntheticEvidence.size50k.id
        : syntheticEvidence.size10k.id;
  const sizeEvidence =
    accountSize === 25000
      ? syntheticEvidence.size25k
      : accountSize === 50000
        ? syntheticEvidence.size50k
        : syntheticEvidence.size10k;
  const feeId = `synthetic-zenith-fee-${programId}-${accountSize}`;
  const feeEvidence = makeEvidence({
    id: feeId,
    scope: 'account_size',
    sourceType: 'official_program_page',
    sourceUrl: `https://zenith-futures.example.invalid/plans/${accountSize}`,
    sourceExcerpt: `${SYNTHETIC_MARK}: fee terms for ${accountSize} (${programId}).`,
    collectedAt: COLLECTED,
  });
  const funded = { ...baseFunded(evidenceId), ...(opts.funded ?? {}) };
  return {
    key: {
      firmId: SYNTHETIC_FIRM_ID,
      programId,
      accountSize,
      contractVersion: SYNTHETIC_CONTRACT_VERSION,
    },
    collectedAt: COLLECTED,
    verificationStatus: 'verified',
    evidence: [feeEvidence, sizeEvidence],
    model: 'Zenith Simulated Futures (FICTIONAL)',
    category: 'Futuros',
    evaluationType: programId === 'zenith-instant' ? 'Instant' : '1-Step',
    viability: 'Moderada',
    rulesSummary: SYNTHETIC_MARK,
    pricing: {
      evaluationFee: cv(programId === 'zenith-instant' ? 0 : 99, 'verified', [feeId]),
      activationFee: cv(programId === 'zenith-instant' ? 120 : 0, 'verified', [feeId]),
      resetFee: cv(programId === 'zenith-eval' ? 80 : 0, 'verified', [feeId]),
      monthlySubscription: cv(0, 'verified', [feeId]),
    },
    evaluation: {
      phase1TargetUsd: cv(programId === 'zenith-instant' ? 0 : 3000, 'verified', [evidenceId]),
      // 1-Step: sem fase de eval2 (phase2=0 mantém a semântica do tipo —
      // regra também auditada em scripts/audit-data.ts para produção).
      phase2TargetUsd: cv(0, 'verified', [evidenceId]),
      minTradingDays: cv(programId === 'zenith-instant' ? 0 : 5, 'verified', [evidenceId]),
      maxTradingDays: cv(null, 'verified', [evidenceId]),
      drawdownAmountUsd: cv(2000, 'verified', [evidenceId]),
      dailyLossAmountUsd: cv(1000, 'verified', [evidenceId]),
      consistencyPct: cv(programId === 'zenith-instant' ? 20 : 30, 'verified', [evidenceId]),
    },
    funded,
    dailyLossResetClock: {
      time: '17:00',
      timezone: 'America/New_York',
      clockStatus: 'technical_default',
    },
    ...(opts.sharedRuleOverrides ? { sharedRuleOverrides: opts.sharedRuleOverrides } : {}),
  };
}

/** A-25k: override divergente NÃO-verificado → conflict explícito. */
export const zenithEval25kConflicted = makeSyntheticAccount('zenith-eval', 25000, {
  sharedRuleOverrides: {
    dailyLossMethodology: {
      value: 'equity_based',
      status: 'unverified',
      evidenceRefs: [],
      collectedAt: COLLECTED,
    },
  },
});

/** A-50k: tamanho limpo (gera preset) — DD estático + DLL balance. */
export const zenithEval50k = makeSyntheticAccount('zenith-eval', 50000);

/** A-10k: NÃO coberto pelo programa → missing (zero presets, sem herança). */
export const zenithEval10kUncovered = makeSyntheticAccount('zenith-eval', 10000);

/**
 * B-50k: Instant com trailing EOD (override verified), DLL equity,
 * ciclo0, teto/% missing (campo não resolvido → compatibilidade bloqueada)
 * + reset fee (fluxo não simulado).
 */
export const zenithInstant50k = makeSyntheticAccount('zenith-instant', 50000, {
  sharedRuleOverrides: {
    drawdownMethodology: {
      value: 'trailing_eod',
      status: 'verified',
      evidenceRefs: [syntheticEvidence.instantProgram.id],
      collectedAt: COLLECTED,
    },
  },
  funded: {
    maxPayoutUsd: cv(null, 'missing', []),
    maxWithdrawalPct: cv(null, 'missing', []),
    payoutCycleDays: cv(0, 'verified', [syntheticEvidence.instantProgram.id]),
    minProfitableDays: cv(0, 'verified', [syntheticEvidence.instantProgram.id]),
  },
});

/** Contextos de compatibilidade (features declaradas fora do schema). */
export const syntheticCompatibilityContexts: Record<string, CompatibilityContext> = {
  'zenith-eval-50k': { declaredPayoutTiers: 2, declaredScaling: false, declaredLiveTransition: false },
  'zenith-eval-25k': { declaredPayoutTiers: 2 },
  'zenith-instant-50k': { declaredPayoutTiers: 1, declaredScaling: true, declaredLiveTransition: true },
};

/**
 * Incertezas LOCAIS da demonstração — memória apenas; NUNCA escritas em
 * docs/audit/contractual-uncertainty-register.json (registro de produção).
 */
export const syntheticUncertaintyEntries: UncertaintyRegisterEntry[] = [
  {
    id: 'synthetic-zenith-conflict-dll-25k',
    firm: SYNTHETIC_FIRM_ID,
    program: 'zenith-eval',
    accountSize: 25000,
    facet: 'daily_loss',
    field: 'dailyLossMethodology',
    currentStatus: 'conflict',
    question: '25K diverge do programa (balance) com override não-verificado.',
    evidenceRefs: [syntheticEvidence.evalProgram.id],
    conflictingEvidenceRefs: [syntheticEvidence.size25k.id],
    affectedPresetIds: [],
    financialImpact: 'Hypothetical: define se excursão flutuante conta no DLL.',
    operationalImpact: 'Sem preset para25K até resolução.',
    resolutionOptions: [
      { option: 'Publicar regra por tamanho na fonte oficial', description: 'Ajuda center', status: 'open' },
    ],
    resolutionDecision: 'unresolved',
    decisionRationale: 'Conflito preservado — sem arbitragem (FICTIONAL).',
    lastVerifiedAt: COLLECTED,
    nextAction: 'Coletar página oficial do plano25K',
    ownerStatus: 'open',
  },
  {
    id: 'synthetic-zenith-missing-cap-50k',
    firm: SYNTHETIC_FIRM_ID,
    program: 'zenith-instant',
    accountSize: 50000,
    facet: 'payout',
    field: 'maxPayoutUsd',
    currentStatus: 'missing',
    question: 'Teto e % de saque não publicados no plano instant50K.',
    evidenceRefs: [syntheticEvidence.instantProgram.id],
    conflictingEvidenceRefs: [],
    affectedPresetIds: [],
    financialImpact: 'Hypothetical: saque ilimitado desconhecido — bloqueia cálculo.',
    operationalImpact: 'Compatibilidade bloqueada; sim roda mas payout não é aprovável.',
    resolutionOptions: [
      { option: 'Capturar política de payouts do plano', description: 'Página oficial', status: 'open' },
    ],
    resolutionDecision: 'unresolved',
    decisionRationale: 'Missing preservado — nunca defaultado (FICTIONAL).',
    lastVerifiedAt: COLLECTED,
    nextAction: 'Coletar página de payouts',
    ownerStatus: 'open',
  },
];

/** Replay determinístico dos tamanhos por programa (ordem estável). */
export const syntheticAccounts = {
  'zenith-eval': [zenithEval10kUncovered, zenithEval25kConflicted, zenithEval50k],
  'zenith-instant': [zenithInstant50k],
} as const;
