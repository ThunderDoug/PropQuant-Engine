export type ThemeMode = 'dark' | 'light';

export type WorkspaceSection =
  | 'arbitrage'
  | 'sizing'
  | 'capital'
  | 'daily'
  | 'montecarlo'
  | 'portfolio'
  | 'firms'
  | 'dataset'
  | 'history';

export type PropFirmCategory = 'CFD / Forex' | 'Futuros';

export type EvaluationType = '1-Step' | '2-Step' | 'Instant';

export type DrawdownType = 'Estático' | 'Trailing EOD' | 'Trailing Intradiário';

export type DrawdownMethodology =
  | 'static'
  | 'trailing_eod'
  | 'trailing_intraday'
  | 'trailing_eod_locked'
  | 'trailing_intraday_locked';

export type DailyLossMethodology =
  | 'none'
  | 'balance_based'
  | 'equity_based'
  /**
   * Reconciliação FP × Stage H (3A) · base do daily loss = MAIOR entre saldo e
   * equity na abertura da sessão (ex.: Funding Pips T&C §8b). Distinto de
   * `equity_based`: quando há floating negativo na abertura
   * (`DailyTradeEntry.openingFloatingPnlUsd < 0`), o saldo excede a equity e a
   * referência sobe para o saldo — a perda do dia é medida a partir de
   * max(saldo, equity). Sem floating informado (0/ausente) o comportamento é
   * idêntico a `equity_based`. Nunca reinterpreta os valores existentes.
   */
  | 'max_balance_equity'
  | 'unknown';

export type ConsistencyMethodology =
  | 'none'
  | 'best_day_over_net_profit'
  | 'best_day_over_gross_positive'
  | 'best_day_over_target'
  | 'unknown';

export type VerificationStatus =
  | 'verified'
  | 'unverified'
  | 'historical'
  | 'missing'
  | 'user_assumed'
  /** R3 · estimado de um dataset com método documentado — NÃO é verified. */
  | 'calibrated'
  /** Stage B · duas fontes aplicáveis divergem — nunca resolvido silenciosamente. */
  | 'conflict';

/**
 * Provenância de um facet contratual que NÃO é um ContractualValue (ex.:
 * relógio de reset do daily loss, basis do drawdown). Distingue o FALLBACK
 * técnico do valor contratual com evidência oficial (decisão obrigatória 1).
 * - `evidenced`: estabelecido por evidência oficial;
 * - `technical_default`: aplicado pelo engine/fábrica como fallback técnico
 *   (NÃO é informação contratual);
 * - `unevidenced`: valor registrado deliberadamente, sem evidência oficial;
 * - `conflict`: fontes aplicáveis divergem.
 */
export type FacetEvidenceStatus = 'evidenced' | 'technical_default' | 'unevidenced' | 'conflict';

export type ArbitrageViability = 'Ideal' | 'Moderada' | 'Incompatível' | 'Não avaliada';

/** R3 · contagem por status de evidência (registro + contrato). */
export interface EvidenceCounts {
  verified: number;
  unverified: number;
  user_assumed: number;
  calibrated: number;
  missing: number;
  historical: number;
}

/**
 * R3 · veredito de qualidade de evidência de um cenário:
 * - 'empirical': TODOS os insumos verified (calibrated não conta);
 * - 'mixed': mistura com lacunas declaradas;
 * - 'illustrative': nenhum verified.
 * Um cenário com lacunas NUNCA é previsão validada.
 */
export type EvidenceVerdict = 'empirical' | 'mixed' | 'illustrative';

export interface EvidenceSummary {
  registryVersion: string;
  total: number;
  counts: EvidenceCounts;
  hasUnsupported: boolean;
  verdict: EvidenceVerdict;
  /** Rótulo honesto (pt-BR) — nunca promete validação sem evidência. */
  label: string;
  lastVerifiedDate: string | null;
  gapIds: string[];
  /** `ContractualValidationResult.ruleCaveats` do contrato. Ausente em registros antigos. */
  ruleCaveats?: string[];
}

/**
 * Regra lida numa fonte oficial, sem prova de que vale para a versão da conta
 * simulada. O `status` fala da regra; isto fala das contas que ela alcança.
 */
export interface UncertainApplicability {
  /** Data da fonte oficial mais antiga em que o valor foi lido. */
  earliestSourceDate: string;
  /** Vigência publicada pela firma; `null` = nenhuma encontrada. */
  effectiveFrom: string | null;
  /** Motivo da dúvida, sem ponto final: vai para os avisos. */
  reason: string;
}

export interface ContractualValue<T> {
  value: T | null;
  status: VerificationStatus;
  methodology?: string;
  effectiveDate: string;
  lastVerifiedDate?: string;
  sourceUrl?: string;
  missingReason?: string;
  /**
   * Stage B (§3.5/§3.6): ids de `ContractualEvidence` que sustentam o valor.
   * Aditivo/ opcional — presets legados não possuem. A evidência é
   * REFERENCIADA, nunca copiada entre escopos.
   */
  evidenceRefs?: string[];
  /** Com ela, `effectiveDate` é só a data de referência do catálogo. */
  uncertainApplicability?: UncertainApplicability;
}

export interface ContractualPricing {
  currency: 'USD';
  evaluationFee: ContractualValue<number>;
  activationFee: ContractualValue<number>;
  resetFee: ContractualValue<number>;
  monthlySubscription: ContractualValue<number>;
}

export interface DailyLossTier {
  /** Profit at the previous end-of-day close; the tier starts at this value. */
  fromProfitUsd: number;
  dailyLossLimitUsd: number;
}

export interface DailyLossRule {
  amountUsd: ContractualValue<number>;
  methodology: DailyLossMethodology;
  resetTime: string;
  timezone: string;
  /**
   * Published end-of-day tiers for programs such as Apex PA. Unlike
   * `scaling`, these tiers can move down after a losing close, but never below
   * the first tier. The resolver uses the previous close, never the intraday
   * high-water mark, for this table.
   */
  tieredDailyLoss?: {
    tiers: DailyLossTier[];
    status: VerificationStatus;
    sourceUrl: string;
    notes?: string;
  };
  /**
   * Provenância do relógio de reset (Stage B · decisão obrigatória 1).
   * Ausente = registro pré-Stage-B (tratar como `technical_default` na
   * leitura nova; o valor em si permanece para compatibilidade do engine).
   */
  resetClockStatus?: FacetEvidenceStatus;
  /** 'hard' (default): estourar o daily loss reprova a conta. 'soft': a conta
   *  sobrevive ao breach (pausa/sessão) e só reprova ao atingir maxOccurrences
   *  dentro da janela windowDays (ex.: goat 3 em 30 dias); sem maxOccurrences,
   *  nunca reprova por daily loss (ex.: blue-guardian). */
  breachMode?: 'hard' | 'soft';
  softBreach?: {
    maxOccurrences?: number | null;
    windowDays?: number | null;
  };
  /** Limite que cresce com o maior lucro de fechamento (LucidScale): só vale
   *  depois que o fechamento passa de `activationProfitUsd`, e nunca diminui. */
  scaling?: {
    pctOfPeakProfit: number;
    activationProfitUsd: number;
  };
}

export interface DrawdownRule {
  amountUsd: ContractualValue<number>;
  methodology: DrawdownMethodology;
  basis: 'balance' | 'equity';
  lockOffsetUsd: number | null;
  /**
   * Provenância do `basis` (Stage B · decisão obrigatória 1, mesma semântica
   * de `DailyLossRule.resetClockStatus`).
   */
  basisStatus?: FacetEvidenceStatus;
  /** Piso verificado em tempo real (inclui P&L aberto), mesmo que só avance no
   *  fechamento — ex.: MLL Topstep. Só tem efeito com excursão adversa informada. */
  realTimeBreach?: boolean;
  /** Após o 1º saque o piso salta para o nível de trava (inicial + lockOffsetUsd)
   *  — ex.: XFA Topstep, MLL = $0. */
  lockAfterFirstPayout?: boolean;
  /** Cada saque recomeça o piso: o pico volta ao saldo inicial (piso = inicial − DD)
   *  e o trailing sobe de novo a partir dali — ex.: FTMO 1-Step. */
  resetAfterPayout?: boolean;
  /** O que aciona a trava de um método `_locked`. Ausente = o mesmo pico que move o
   *  piso. 'realized_profit' = lucro realizado (saldo de fechamento) de DD +
   *  lockOffsetUsd; até lá o piso segue o pico flutuante sem teto — ex.: Elite. */
  lockTrigger?: 'realized_profit';
  /** Violação só quando o valor fica estritamente ABAIXO do piso ("drops below" —
   *  FTMO 1-Step, Trading Objectives oficiais). Tocar exatamente o piso não viola.
   *  Ausente = tocar o piso já viola (convenção dos demais programas). Por regra,
   *  nunca por firma inteira: não generalizar para outros programas FTMO. */
  strictBelowBreach?: boolean;
}

export type ConsistencyLimitComparison =
  | 'must_not_exceed'
  | 'must_be_below';

export type ConsistencyProfitBasis =
  | 'current_profit'
  | 'cycle_net_profit';

export interface ConsistencyRule {
  pct: ContractualValue<number>;
  methodology: ConsistencyMethodology;
  /**
   * Default `must_not_exceed`: a ratio exactly at the limit passes (the
   * historical UProfit wording). `must_be_below` rejects equality too (Apex's
   * "50% or more" wording). Absence preserves the existing engine behavior.
   */
  limitComparison?: ConsistencyLimitComparison;
  /**
   * `current_profit` is the legacy total-phase denominator. `cycle_net_profit`
   * uses P&L accumulated since the last funded payout, when the published rule
   * explicitly resets its consistency window.
   */
  profitBasis?: ConsistencyProfitBasis;
}

export interface EvaluationRules {
  phase1TargetUsd: ContractualValue<number>;
  phase2TargetUsd: ContractualValue<number>;
  dailyLossLimit: DailyLossRule;
  maxDrawdown: DrawdownRule;
  minTradingDays: ContractualValue<number>;
  maxTradingDays: ContractualValue<number>;
  consistency: ConsistencyRule;
  permittedStrategies: string[];
  newsTradingRestricted: boolean | null;
  weekendHoldingRestricted: boolean | null;
}

/** Base de cálculo do teto percentual de saque (B-04/Q-09):
 *  'profit' = lucro total da conta; 'profit_above_buffer' = lucro acima do buffer. */
export type WithdrawalPctBase = 'profit' | 'profit_above_buffer';

export interface FundedAccountRules {
  dailyLossLimit: DailyLossRule;
  maxDrawdown: DrawdownRule;
  consistency: ConsistencyRule;
  profitBufferUsd: ContractualValue<number>;
  minProfitableDays: ContractualValue<number>;
  minDailyProfitUsd: ContractualValue<number>;
  minWithdrawalUsd: ContractualValue<number>;
  maxPayoutUsd: ContractualValue<number>;
  maxWithdrawalPct: ContractualValue<number>;
  /** Base contratual do percentual (B-04). Ausente = default documentado
   *  'profit_above_buffer'; só diverge quando buffer > 0 — nesse caso exige
   *  status 'verified' ou o validateFirmContract emite warning (nunca silêncio). */
  maxWithdrawalPctBase?: ContractualValue<WithdrawalPctBase>;
  payoutFrequency: string;
  payoutCycleDays: ContractualValue<number>;
  /** Explicit program-specific payout-cycle profile; absent selection is never inferred. */
  payoutCycleProfileId?: string;
  profitSplitPct: ContractualValue<number>;
  refundOnFirstPayout: ContractualValue<boolean>;
  /** Reembolso da taxa na N-esima retirada (ex.: onefunded = 3). Ausente/invalido
   *  cai no comportamento do refundOnFirstPayout. */
  refundOnPayoutNumber?: ContractualValue<number>;
  /** O saque exige lucro líquido positivo no ciclo (desde o último saque) e a
   *  consistência funded é medida sobre esse lucro, não sobre o saldo acumulado. */
  requireCycleNetProfit?: boolean;
  /** Dias qualificados (e a janela de consistência do ciclo, medida sobre os
   *  mesmos dias) reiniciam após cada saque aprovado — exigência contratual do
   *  programa (ex.: LucidFlex, Apex PA, Tradeify, Alpha Zero, FFF, FundedNext
   *  Flex, FTMO 1-Step conta nova). Sem esta marca o lifecycle mantém os dias de
   *  ciclos anteriores, divergindo do MC. Só com evidência do programa. */
  resetQualifyingAfterPayout?: boolean;
  /** Lucro líquido mínimo do CICLO de saque (reinicia a cada saque) — ex.:
   *  LucidPro $500; LucidDirect 50K $3.000 no 1º ciclo e $2.500 nos seguintes. */
  cycleProfitGoalUsd?: CycleProfitGoal;
  /** Tetos por número do saque; sem faixa aplicável vale `maxPayoutUsd`. */
  payoutCapSchedule?: PayoutCapTier[];
  /** Percentual máximo por número do saque; sem faixa aplicável vale `maxWithdrawalPct`. */
  withdrawalPctSchedule?: WithdrawalPctTier[];
  /**
   * Saldo que precisa existir antes de solicitar o payout. Não é somado ao
   * safety net: em Apex ele já é safety net + payout mínimo.
   */
  minimumBalanceToRequestUsd?: ContractualValue<number>;
  /** Soma dos saques BRUTOS que a conta pode fazer na vida; atingida, a conta vai para
   *  revisão. Ausente = nenhum total publicado. Não substitui o teto por saque. */
  maxTotalPayoutsUsd?: ContractualValue<number>;
  /** Evidência da base desse total, separada da evidência do valor. O motor só soma o
   *  bruto; sem 'verified' aqui, isso é premissa operacional e gera aviso. */
  maxTotalPayoutsBasis?: ContractualValue<'gross'>;
  /** Último saque da conta simulada (depois dele, revisão para conta Live).
   *  Ausente = nenhum limite publicado, o que NÃO garante saques ilimitados. */
  maxPayoutCount?: ContractualValue<number>;
  /** Taxa fixa descontada de cada saque depois do split (ex.: wire Topstep). */
  payoutTransferFeeUsd?: ContractualValue<number>;
  /** Unidade de `payoutCycleDays`. Ausente = dias operados. Em dias corridos o
   *  motor converte para pregões (5 por semana). */
  payoutCycleUnit?: 'calendar_days';
  /** Contratos permitidos conforme o lucro da conta funded. O motor simula em
   *  USD: a tabela é exibida e comparada ao lote, não corta as simulações. */
  scalingPlan?: ScalingPlan;
}

export interface PayoutCapTier {
  /** Primeiro saque (1 = o primeiro) a que o teto se aplica. */
  fromPayout: number;
  capUsd: ContractualValue<number>;
}

export interface WithdrawalPctTier {
  /** Primeiro saque (1 = o primeiro) a que o percentual se aplica. */
  fromPayout: number;
  pct: ContractualValue<number>;
}

export interface ScalingPlan {
  tiers: { fromProfitUsd: number; maxMiniLots: number; maxMicroLots: number }[];
  status: VerificationStatus;
  sourceUrl: string;
  /** Base da faixa: fechamento anterior (Apex) ou saldo atual, incluindo
   * posições abertas (UProfit). Ausente preserva os planos legados. */
  basis?: 'previous_close' | 'current_balance';
  notes?: string;
}

export interface CycleProfitGoal {
  /** Meta do ciclo que antecede o 1º saque. */
  first: ContractualValue<number>;
  /** Meta de cada ciclo após um saque aprovado. */
  subsequent: ContractualValue<number>;
}

export interface PropFirmPreset {
  id: string;
  firmId: string;
  planId: string;
  name: string;
  model: string;
  category: PropFirmCategory;
  evaluationType: EvaluationType;
  accountSize: number;
  contractVersion: string;
  effectiveDate: string;
  lastVerificationDate: string;
  verificationStatus: VerificationStatus;
  sourceUrls: string[];
  pricing: ContractualPricing;
  evaluationRules: EvaluationRules;
  fundedRules: FundedAccountRules;
  // Synchronized operational projections for quick table display & legacy compatibility
  phase1TargetUsd: number;
  phase2TargetUsd: number;
  dailyLossLimitUsd: number;
  maxDrawdownUsd: number;
  drawdownType: DrawdownType;
  minTradingDays: number;
  profitSplitPct: number;
  consistencyRulePct: number | null;
  evaluationFeeUsd: number;
  /** Legado flat: null quando o valor contratual não está publicado. */
  activationFeeUsd: number | null;
  refundOnFirstPayout: boolean;
  /** Limites operacionais de contrato do firmante (ex.: goat 4 mini / 40 micro;
   *  firmantes CFD/forex publicam maxLots em lotes padrão). notes = proveniência.
   *  Semântica: maxLots: null = fonte oficial afirma NÃO haver teto; campo ausente = não publicado. */
  positionLimits?: {
    maxMiniLots?: number | null;
    maxMicroLots?: number | null;
    maxLots?: number | null;
    notes?: string;
  };
  /**
   * Curated holistic arbitragem-compatibility label (contract hedging permission,
   * drawdown methodology, consistency constraints and fee/DD ratio together).
   * It is NOT derived automatically from the hedge factor F — see operationalAlert
   * for the per-preset rationale. Edit it explicitly when a contract changes.
   */
  viability: ArbitrageViability;
  rulesSummary: string;
  operationalAlert?: string;
  isCustom?: boolean;
}

export interface ContractualValidationResult {
  isCompleteForSimulation: boolean;
  missingCriticalFields: string[];
  unverifiedWarnings: string[];
  userAssumedFields: string[];
  /** Regras conferidas com aplicação incerta e premissas do motor; também estão em
   *  `unverifiedWarnings`, para chegar a todos os avisos. */
  ruleCaveats: string[];
}

export type InstrumentId = 'US30' | 'US100' | 'US500' | 'FX_MAJOR' | 'XAUUSD' | 'CUSTOM';

export interface InstrumentSpec {
  id: InstrumentId;
  symbol: string;
  label: string;
  unitLabel: string;
  pointValuePerStandardLot: number;
  tickPrecision: number;
  description: string;
}

export type HedgeFactorMode = 'include_dd' | 'fee_only';

export interface ArbitrageInputs {
  hedgeFactorMode: HedgeFactorMode;
  drawdownUsd: number;
  evaluationFeeUsd: number;
  /** Null = taxa desconhecida; zero só é válido quando publicado/assumido como zero. */
  activationFeeUsd: number | null;
  additionalProfitUsd: number;
  totalTargetUsd: number;
  payoutGrossProfitUsd: number;
  profitSplitPct: number;
  refundOnFirstPayout: boolean;
  /** Custo mensal da assinatura de avaliacao (planos por assinatura, ex.: elite $207/30d). */
  monthlySubscriptionUsd?: number;
  /** Ciclos de cobranca de 30 dias ate passar (default 1 = taxa unica). */
  evaluationCycles?: number;
  /** Reembolso na N-esima retirada; sobrescreve o refundOnFirstPayout quando presente. */
  refundOnPayoutNumber?: number | null;
  /** Taxa fixa por saque, depois do split (ex.: $30 por wire na Topstep). */
  payoutTransferFeeUsd?: number;
}

export interface ArbitrageOutputs {
  isValid: boolean;
  validationError?: string;
  hedgeFactor: number;
  scenarioA: {
    propFirmLoss: number;
    feeCost: number;
    brokerGain: number;
    netResult: number;
  };
  scenarioB: {
    accumulatedHedgeLoss: number;
    evaluationFeePaid: number;
    /** Custos de assinatura ja incorridos (ciclos alem do 1º; nao reembolsaveis). */
    subscriptionFeePaid?: number;
    activationFeePaid: number;
    grossPayout: number;
    /** Valor contratual do reembolso (qualquer N; B-03). So entra em firstPayoutNet quando N=1. */
    feeRefund: number;
    /** Em qual payout o reembolso e creditado (ex.: onefunded = 3); null = sem reembolso. */
    feeRefundPayoutNumber?: number | null;
    firstPayoutNet: number;
    subsequentPayoutNet: number;
    breakEvenProfitNeeded: number;
  };
}

export interface ArbitragePayoffPoint {
  mesaExcursion: number;
  hedgePnl: number;
  combinedFloating: number;
}

export interface TradeSizingInputs {
  instrumentId: InstrumentId;
  customPointValueUsd: number;
  desiredRiskUsd: number;
  stopLossPoints: number;
}

export interface TradeSizingOutputs {
  isValid: boolean;
  validationError?: string;
  effectivePointValueUsd: number;
  propFirmLot: number;
  brokerHedgeLot: number;
  riskPerPointUsd: number;
}

export interface TradeSizingSensitivityRow {
  stopLossPoints: number;
  isCurrent: boolean;
  propFirmLot: number;
  brokerHedgeLot: number;
  mesaRiskUsd: number;
  hedgeReturnOnStopUsd: number;
}

export type MarginCalculationBasis = 'dd_buffer_15' | 'phase1_buffer_10';

export type BonusPresetType = 'none' | 'bonus_50' | 'bonus_100' | 'custom';

export interface CapitalBonusInputs {
  basis: MarginCalculationBasis;
  phase1TargetUsd: number;
  bonusType: BonusPresetType;
  customBonusPct: number;
}

export interface CapitalBonusOutputs {
  isValid: boolean;
  validationError?: string;
  requiredEquityUsd: number;
  bonusCreditPct: number;
  realDepositUsd: number;
  bonusCreditUsd: number;
  maxSafeFloatingLossUsd: number;
  realCoverageInsufficient: boolean;
  comparison: {
    noBonusDeposit: number;
    noBonusCredit: number;
    noBonusSavings: number;
    bonus50Deposit: number;
    bonus50Credit: number;
    bonus50Savings: number;
    bonus100Deposit: number;
    bonus100Credit: number;
    bonus100Savings: number;
  };
}

export interface SavedSimulation {
  id: string;
  createdAt: string;
  firmName: string;
  firmModel: string;
  contractVersion?: string;
  arbitrageInputs: ArbitrageInputs;
  hedgeFactor: number;
  scenarioANet: number;
  scenarioBFirstNet: number;
  instrumentId: InstrumentId;
  propFirmLot: number;
  brokerHedgeLot: number;
  requiredEquityUsd: number;
  realDepositUsd: number;
  bonusPct: number;
  /** Quantidade de insumos 'unverified' do contrato no momento de salvar. */
  unverifiedWarningCount?: number;
  /**
   * R3 · snapshot da qualidade de evidência do cenário no momento de salvar
   * — a proveniência sobrevive a salvar/carregar/clonar (JSON canônico).
   */
  evidenceSnapshot?: EvidenceSummary;
  // ── R6 · evidência de cenário preservada ──────────────────────────────
  /** 'captured' = salvamento R6 com bundle; 'unknown_legacy' = pré-R6 (nunca inferido). */
  evidenceStatus?: 'captured' | 'unknown_legacy';
  /** Versão do engine que gravou o registro. */
  engineVersion?: string;
  /** Versão do registro de proveniência no momento do salvamento. */
  registryVersion?: string;
  /** Status de calibração por parâmetro — do REGISTRO, nunca inferido de valores. */
  calibrationSnapshot?: {
    registryVersion: string;
    params: Array<{ id: string; value: string; status: string; origin: string }>;
  };
  /** Opções efetivas do Monte Carlo no momento do salvamento. */
  mcContext?: Record<string, unknown>;
  /**
   * Saídas-chave do MC (E, IC95, payout, neg, breach, horizonte, outlay).
   * R3.10 · também carrega rótulos textuais de premissa (`intradayPeakSource`,
   * `intradayPeakModelDisclosure`) — resultados antigos seguem só numéricos.
   */
  keyOutputs?: Record<string, number | string>;
  /** Referência do dataset associado (quando houver) — fingerprint incluído. */
  datasetRef?: {
    id: string;
    name: string;
    version: string;
    fingerprint: string;
    periodStart: string | null;
    periodEnd: string | null;
    nAccountDays: number;
    nAccounts: number;
    sourceClass: string;
  };
}

export type ConsultIntent = 'A' | 'B' | 'C' | 'D' | 'E' | 'CUSTOM';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  intent?: ConsultIntent;
  timestamp: string;
  error?: boolean;
}

export type JourneyPhase = 'Fase 1' | 'Fase 2' | 'Funded';

export type JourneyStatus =
  | 'Em Andamento'
  | 'Aprovado para Saque'
  | 'Reprovado (Stop)'
  /** A conta recebeu o último payout publicado e a mesa passa a avaliar o move-to-live. */
  | 'Limite de Saques Atingido'
  /** R1 · modo lifecycle: jornada termina no horizonte fixo sem breach. */
  | 'Jornada Concluída';

export type AccountLifecycleState =
  | 'evaluation_phase_1'
  | 'evaluation_phase_2'
  | 'evaluation_completed'
  | 'funded_activation'
  | 'funded_trading'
  | 'payout_eligible'
  | 'payout_approved'
  | 'account_breached';

export interface PhaseTransitionEvent {
  dayIndex: number;
  from: AccountLifecycleState;
  to: AccountLifecycleState;
  reason: string;
  preconditionsMet: boolean;
}

/**
 * Histórico do ciclo de saque da conta Master, declarado por quem configura a
 * simulação. Campo ausente = desconhecido: o On Demand continua bloqueado.
 */
export interface PayoutCycleHistory {
  /** Avisos do Striking System já registrados pela mesa quando a Funded começa. */
  strikeWarnings?: number;
  /** Melhor dia dos ciclos anteriores; exigido quando a conta já fez saques. */
  bestDayBeforeCycleUsd?: number;
}

export interface PayoutHedgeContext {
  brokerCumulativePnlUsd: number;
  feesPaidCumulativeUsd: number;
  feeRefundUsd: number;
  payoutsReceivedCumulativeUsd?: number;
  /** Saques já concluídos: define teto por número e limite de saques. */
  payoutsCompletedCount?: number;
  /** Soma BRUTA já sacada da conta: consome `maxTotalPayoutsUsd`. */
  payoutsGrossDebitedCumulativeUsd?: number;
  requireHedgeCoverage?: boolean;
  hedgeDuringFunded?: boolean;
  effectiveFundedHedgeFactor?: number;
  minActiveDaysOverride?: number;
  /**
   * Stage G · HWM real da fase ao calcular o piso pós-saque. Um saque reduz o
   * equity corrente e só reancora o piso trailing quando o contrato diz isso
   * (`resetAfterPayout`): sem este campo o cálculo cai no legado `phaseEquity` (subestima o piso quando
   * equity < hwm). Caller ausente mantém o fallback legado.
   */
  highWaterMarkUsd?: number;
  /** Maior saldo de fechamento da fase: só decide a trava 'realized_profit'. */
  highestCloseUsd?: number;
  payoutCycleBestDayBeforeCycleUsd?: number;
  payoutCycleStrikeWarnings?: number;
}

export interface PayoutEligibilityResult {
  isEligible: boolean;
  isContractuallyEligible: boolean;
  coversHedgeAndFees: boolean;
  blockedReasons: string[];
  payoutCycleStatus?: 'eligible' | 'not_eligible' | 'blocked_contractual_input' | 'not_applicable';
  payoutCycleReason?: string;
  payoutCycleWarnings?: string[];
  qualifyingDaysCount: number;
  requiredProfitableDays: number;
  minDailyProfitRequiredUsd: number;
  currentProfitUsd: number;
  requiredBufferUsd: number;
  withdrawableAboveBufferUsd: number;
  grossEligibleWithdrawalUsd: number;
  /**
   * Stage G · base do limite percentual de saque:
   * - 'contractual': `maxWithdrawalPct` verificado no contrato (regra normal);
   * - 'cap_governed_no_pct_limit': contrato publica APENAS o teto por
   *   solicitação (`maxPayoutUsd` verified) e NÃO publica limite percentual —
   *   os critérios são lista fechada (meta + consistência + mínimo + teto +
   *   split). Fallback matemático: pct = 100% (o teto verificado domina o
   *   gross: `gross = min((profit−buffer)×1, cap)`), sem inventar valor.
   * Presente em TODOS os resultados (additive).
   */
  withdrawalPctBasis: 'contractual' | 'cap_governed_no_pct_limit';
  profitSplitPct: number;
  netTraderPayoutUsd: number;
  retainedBalanceUsd: number;
  postPayoutDrawdownRemainingUsd: number;
  consistencyRatioPct: number | null;
  consistencyLimitPct: number | null;
  consistencyPassed: boolean;
  requiredNetPayoutToBreakEvenUsd: number;
  requiredGrossProfitToBreakEvenUsd: number;
  additionalGrossProfitForBreakEvenUsd: number;
  projectedConsolidatedNetUsd: number;
  isSinglePayoutCappedBelowBreakEven: boolean;
  hedgeBlocksBreakEven: boolean;
}

export interface DailyTradeEntry {
  id: string;
  mesaPnlUsd: number;
  intradayPeakOffsetUsd: number;
  intradayAdverseOffsetUsd?: number;
  /**
   * Reconciliação FP × Stage H (3A) · P&L flutuante das posições ABERTAS na
   * virada da sessão (reset). `saldo de abertura = equity de abertura − este
   * valor`. Usado apenas por `max_balance_equity` para achar a referência
   * max(saldo, equity); ausente/0 ⇒ idêntico a `equity_based`. Não altera
   * `balance_based`/`equity_based`.
   */
  openingFloatingPnlUsd?: number;
  commissionAndFeesUsd?: number;
  /** Total de avisos do Striking System no fim do dia (não o incremento). */
  strikeWarningsToDate?: number;
  note?: string;
}

export interface DailySimulationStep {
  dayIndex: number;
  entryId: string;
  phase: JourneyPhase;
  lifecycleState: AccountLifecycleState;
  mesaPnlUsd: number;
  commissionAndFeesUsd: number;
  netMesaPnlUsd: number;
  intradayPeakOffsetUsd: number;
  /** Excursão adversa intradiária informada na entry (magnitude ≥ 0; B-02 UI). */
  intradayAdverseOffsetUsd: number;
  mesaPhaseEquityUsd: number;
  mesaPhasePnlUsd: number;
  drawdownFloorUsd: number;
  drawdownRemainingUsd: number;
  brokerDailyPnlUsd: number;
  brokerCumulativePnlUsd: number;
  appliedHedgeFactor: number;
  feesPaidCumulativeUsd: number;
  combinedNetCashflowUsd: number;
  phaseAdvancedTo?: JourneyPhase;
  /** Recebimento líquido do trader. */
  payoutExecutedUsd?: number;
  /** Débito bruto que o saque tirou da conta da mesa. */
  payoutGrossDebitUsd?: number;
  payoutNumber?: number;
  violationReason?: string;
  /** Daily loss soft breach (conta sobreviveu ao estouro do limite no dia). */
  softDailyBreach?: boolean;
  note?: string;
}

export interface SoftBreachEvent {
  dayIndex: number;
  phase: JourneyPhase;
}

export interface DailySimulationSummary {
  status: JourneyStatus;
  lifecycleState: AccountLifecycleState;
  currentPhase: JourneyPhase;
  steps: DailySimulationStep[];
  transitions: PhaseTransitionEvent[];
  totalDays: number;
  daysInCurrentPhase: number;
  minTradingDaysRequired: number;
  currentPhasePnlUsd: number;
  currentPhaseTargetUsd: number;
  consistencyRatioPct: number | null;
  consistencyLimitPct: number | null;
  consistencyMethodology: ConsistencyMethodology;
  consistencyViolated: boolean;
  feesPaidTotalUsd: number;
  brokerCumulativePnlUsd: number;
  payoutsCount: number;
  /** Recebimentos líquidos do trader (caixa externo). */
  payoutsReceivedTotalUsd: number;
  /** Débitos brutos na conta da mesa correspondentes a esses recebimentos. */
  payoutsGrossDebitedTotalUsd: number;
  /**
   * Resultado líquido no caixa externo: saques/recebimentos, reembolsos e P&L
   * do hedge, menos taxas. Não inclui o ajuste econômico de um stop de trading.
   * Ausente apenas em snapshots legados que ainda não grava esse campo.
   */
  externalCashNetUsd?: number;
  /** Equity de trading da conta da mesa no fim, já sem os débitos brutos. */
  endingTradingEquityUsd: number;
  payoutReceiptAssumption: 'assumed_paid_on_eligibility';
  cashAccountingDisclosure: string;
  finalNetOutcomeUsd: number;
  payoutEligibility: PayoutEligibilityResult | null;
  contractValidation: ContractualValidationResult;
  /** R6 · custo diário do hedge aplicado nesta execução (0 = idealizado). */
  executionCostPerDayUsd?: number;
  /** R6 · total de custo de execução cobrado no período (paridade com MC). */
  executionCostTotalUsd?: number;
  /** Estouros de daily loss em modo soft (conta sobreviveu). */
  softBreachEvents?: SoftBreachEvent[];
  failureReason?: string;
}

export type RandomSizingMode =
  | 'dd_max_meta_dias'
  | 'dd_max_rr'
  | 'meta_dias_rr'
  | 'fixed_risk';

export interface StepPreviewOutputs {
  phaseLabel: string;
  tpUsd: number;
  slUsd: number;
  effectiveRr: number;
  isFunded101Active: boolean;
}

export interface FundedMethod101Inputs {
  shortTargetUsd: number;
  remainingDrawdownUsd: number;
  stopLossPoints: number;
  activeDaysTarget: number;
  statisticalWinRatePct: number;
}

export interface FundedMethod101Outputs {
  isValid: boolean;
  validationError?: string;
  effectiveHedgeFactor: number;
  propFirmLot: number;
  brokerHedgeLot: number;
  takeProfitPoints: number;
  impliedNegativeRatio: number;
  normalDay: {
    mesaGainUsd: number;
    hedgeCostUsd: number;
    netAfterSplitUsd: number;
    calendarMesaTotalUsd: number;
    calendarHedgeCostTotalUsd: number;
    calendarNetAfterSplitUsd: number;
  };
  failureDay: {
    mesaLossUsd: number;
    brokerInsuranceGainUsd: number;
    netBeforeFeeUsd: number;
    netAfterFeeUsd: number;
  };
}

export interface MonteCarloSamplePath {
  id: number;
  outcome: JourneyStatus;
  finalNetUsd: number;
  points: number[];
}

export interface MonteCarloHistogramBin {
  label: string;
  minUsd: number;
  maxUsd: number;
  count: number;
  pct: number;
}

export interface MonteCarloPercentilePoint {
  day: number;
  p10: number;
  p50: number;
  p90: number;
}

/** Por que o run terminou. Os códigos de violação são os do lifecycle contratual. */
export type MonteCarloTerminalReason =
  | 'daily_loss_limit_breached'
  | 'max_drawdown_breached'
  | 'daily_loss_limit_breached;max_drawdown_breached'
  /** O débito do saque deixou a conta no piso de drawdown ou abaixo dele. */
  | 'post_payout_drawdown_breached'
  | 'payout_limit_reached'
  | 'first_payout_approved'
  | 'horizon_reached';

/** O que um run fez, dia a dia: permite reproduzi-lo em outro motor. */
export interface MonteCarloRunLedger {
  status: JourneyStatus;
  /** `null` só em 'first_payout', quando o horizonte acaba com a conta em andamento. */
  terminalReason: MonteCarloTerminalReason | null;
  dailyPnlUsd: number[];
  payouts: { day: number; grossAccountDebitUsd: number; netReceiptUsd: number }[];
  endingTradingEquityUsd: number;
}

export interface MonteCarloSummary {
  numRuns: number;
  seedUsed: number;
  /**
   * R4 · custo de execução do hedge aplicado por dia ativo (USD), ecoado do
   * input. 0 = cenário idealizado (comportamento legado bit-idêntico).
   */
  executionCostPerDayUsd: number;
  /**
   * R2 · nº de seeds independentes desta execução (1 por chamada; análises
   * com K seeds rodam em monteCarloAnalysis e reportam o K usado).
   */
  independentSeeds: number;
  /** R2 · como os runs consumiram o PRNG ('shared_stream' legado | 'per_run' CRN). */
  runSeedStrategy: 'shared_stream' | 'per_run';
  /**
   * R1 · semântica da jornada:
   * - 'first_payout' (R3.5): termina no 1º receipt reservado; censurados =
   *   'Em Andamento' no horizonte entram como valores interim na população válida.
   * - 'lifecycle' (default): segue após cada payout (novo ciclo contratual)
   *   até STOP ou horizonte fixo — todo run é terminal
   *   ('Jornada Concluída' no horizonte), estimando o líquido acumulado da
   *   jornada de vida.
   */
  journeyMode: 'first_payout' | 'lifecycle';
  /** Horizonte fixo da jornada (maxDays) — fronteira da estimativa em lifecycle. */
  horizonDays: number;
  /**
   * R1/R3.5 · líquido CONSOLIDADO no momento do 1º receipt reservado,
   * condicional a ≥1 receipt (null quando nenhum path alcançou receipt).
   * NÃO é o resultado de vida.
   */
  avgNetAtFirstPayoutUsd: number | null;
  /** Média de eventos de payout por path válido (lifecycle pode ter ≥1/run). */
  avgPayoutsPerRun: number;
  /** Mean accumulated net trader payouts assumed paid per run. */
  avgAssumedPaidNetPayoutUsd: number;
  /** @deprecated Compatibility alias; payload is net, not gross. */
  avgGrossPayoutsReceivedUsd: number;
  /** Mean gross amount debited from the prop account per run for those receipts. */
  avgGrossAccountDebitUsd: number;
  /** Mean trading equity of the prop account at the end of each run (open or closed). */
  avgEndingTradingEquityUsd: number;
  /** R3.5 · MC counts a booked receipt, never eligibility alone. The old value remains readable in saved records. */
  payoutReceiptAssumption: 'assumed_paid_on_eligibility' | 'assumed_paid_on_receipt';
  cashAccountingDisclosure: string;
  /** Runs que completaram o horizonte sem breach (lifecycle; 0 em first_payout). */
  completedAtHorizonCount: number;
  /**
   * R3.9 · Runs cuja conta CONTINUOU ABERTA no horizonte (`Jornada Concluída`
   * em lifecycle, `Em Andamento` em first_payout). O caixa publicado para eles
   * é apenas o realizado até o horizonte: **nenhum valor terminal é atribuído**.
   */
  openAtHorizonCount?: number;
  /** R3.9 · Subconjunto acima que já estava na conta funded no horizonte. */
  openFundedAtHorizonCount?: number;
  /** R3.9 · % de runs abertos no horizonte sobre `numRuns`. */
  openAtHorizonRatePct?: number;
  /**
   * R3.9 · Equity de TRADING médio das contas abertas no horizonte. Informativo:
   * não é caixa, não é valor terminal e nunca é somado ao resultado.
   */
  avgOpenAccountTradingEquityUsd?: number;
  /**
   * R3.9 · Valor terminal atribuído a cada conta aberta no horizonte. É `0` por
   * construção (não há modelo de liquidação/venda/continuação — de propósito).
   */
  terminalAccountValueUsd?: number;
  /** R3.9 · Como o valor terminal é tratado ('none_zero_by_construction'). */
  terminalValueAssumption?: 'none_zero_by_construction';
  /** R3.9 · O caixa publicado é limitado ao horizonte (realizado, não avaliado). */
  realizedCashIsHorizonBounded?: boolean;
  /** R3.9 · Texto de divulgação da avaliação limitada ao horizonte. */
  horizonValuationDisclosure?: string;
  /**
   * R3.10 · Dias (somados em todos os runs) em que o pico intradiário
   * **SINTÉTICO** — `round(TP × U(0,25; 0,85))` — foi usado para subir o
   * high-water mark de uma conta `trailing_intraday(_locked)`.
   */
  syntheticIntradayPeakDays?: number;
  /** R3.10 · Pico sintético médio por dia (USD, informativo — nunca é caixa). */
  avgSyntheticIntradayPeakOffsetUsd?: number;
  /**
   * R3.10 · De onde veio o pico intradiário: `'synthetic_uniform_of_tp'` quando
   * o motor sorteou (premissa), `'not_applicable'` quando nenhum dia foi
   * simulado sob drawdown trailing intradiário.
   */
  intradayPeakSource?: 'synthetic_uniform_of_tp' | 'not_applicable';
  /** R3.10 · Texto que nomeia a premissa (ou a ausência dela) para o usuário. */
  intradayPeakModelDisclosure?: string;
  evalPassRatePct: number;
  payoutSuccessRatePct: number;
  stopOutRatePct: number;
  stopInEvalCount: number;
  stopInFundedCount: number;
  /** Parte de `stopInFundedCount`: contas que o próprio saque deixou no piso ou abaixo. */
  closedByPayoutCount: number;
  payoutCount: number;
  incompleteCount: number;
  /** Invalid, missing, or excess paths in a first-payout aggregation; zero in lifecycle. */
  invalidCount?: number;
  /** Valid requested paths used by first-payout rates and per-run exports. */
  payoutSuccessDenominator?: number;
  /**
   * Denominador das métricas de distribuição (média, percentis, min/max,
   * histograma, curva diária, outlay) — B-14 em lifecycle e paths válidos em
   * first_payout (R3.5).
   */
  statSampleSize: number;
  /**
   * População estatística dessas métricas:
   * - 'terminal_only': apenas runs terminais (payout/stop);
   * - 'all_runs': todos os runs válidos, inclusive interim de runs incompletos;
   * - 'all_runs_fallback': nenhuma população terminal válida — fallback para todos.
   */
  statPopulation: 'terminal_only' | 'all_runs' | 'all_runs_fallback';
  /**
   * Média do líquido final sobre a população estatística acima.
   *
   * R1/R3.5 · por modo:
   * - 'lifecycle' (default): INCONDICIONAL — média sobre todos os runs do
   *   líquido acumulado da jornada até stop/horizonte (sem censurados);
   * - 'first_payout': média sobre todos os runs válidos, inclusive o líquido
   *   interim de runs ainda em andamento. Runs inválidos são contados em
   *   invalidCount e não viram zero; statSampleSize e o denominador de payout
   *   ficam explícitos.
   */
  expectedNetUsd: number;
  /**
   * Média do resultado líquido no caixa externo sobre a MESMA população de
   * `expectedNetUsd`. Exclui o ajuste econômico de stop de trading. Ausente em
   * fixtures/agregações legadas sem a decomposição por run.
   */
  expectedExternalCashNetUsd?: number;
  medianNetUsd: number;
  p10NetUsd: number;
  /** R2 · quartis intermediários (mesma população da média — type-7). */
  p25NetUsd: number;
  p75NetUsd: number;
  p90NetUsd: number;
  minNetUsd: number;
  maxNetUsd: number;
  /**
   * Taxa de paths válidos com líquido < $0. Em first_payout, incompletos entram
   * pelo valor interim; inválidos/ausentes ficam em invalidCount, não viram zero.
   */
  negativeOutcomeRatePct: number;
  /** R2 · probabilidade de resultado POSITIVO (>$0), mesma população. */
  positiveOutcomeRatePct: number;
  /** R2 · probabilidade de resultado exatamente $0 (mesma população). */
  zeroOutcomeRatePct: number;
  /** R2 · % de jornadas que terminaram no horizonte sem stop (lifecycle). */
  completedAtHorizonRatePct: number;
  /**
   * R2 · incerteza da média sobre a população de `expectedNetUsd`:
   * desvio-padrão amostral (ddof=1), erro padrão (s/√n) e IC95 Student-t
   * (mean ± t·SEM; premissas: runs i.i.d., n ≥ 100 — ver statistics.ts).
   */
  sampleStdDevUsd: number;
  standardErrorUsd: number;
  meanCi95LowUsd: number;
  meanCi95HighUsd: number;
  avgDaysToFinish: number;
  avgMaxBrokerOutlayUsd: number;
  p95MaxBrokerOutlayUsd: number;
  /**
   * Líquido no 1º payout (condicional):
   * - first_payout: média do líquido final dos paths válidos com receipt
   *   (inclusive receipt seguido de stop ou interim);
   * - lifecycle: média do líquido no momento do 1º payout (≥1 payout).
   * Nunca é o resultado de vida — ver journeyMode/expectedNetUsd.
   */
  avgPayoutNetUsd: number;
  avgStopNetUsd: number;
  samplePaths: MonteCarloSamplePath[];
  percentilesByDay: MonteCarloPercentilePoint[];
  histogram: MonteCarloHistogramBin[];
  /**
   * R2/R3.5 · líquido final dos paths válidos coletados (mesma ordem de
   * `runIds`) — presente apenas com `collectRunNets: true`. Em first_payout,
   * inválidos/ausentes não são preenchidos com zero.
   */
  runNets?: number[];
  /** Caixa líquido por run, na mesma ordem de `runNets`; ausente em exports legados. */
  runExternalCashNets?: number[];
  /** Original run indices parallel to `runNets` and `runLedgers`, when collected. */
  runIds?: number[];
  /** Caminho e livro de saques dos mesmos paths válidos; só com `collectRunLedgers: true`. */
  runLedgers?: MonteCarloRunLedger[];
}
