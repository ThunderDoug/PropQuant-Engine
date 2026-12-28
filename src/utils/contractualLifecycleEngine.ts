/**
 * Phase 10 — Path-dependent contractual account lifecycle.
 *
 * Unlike the Phase 2 one-step payoff evaluator, this engine maintains account
 * equity/balance high-water marks, session loss baselines, lifecycle transitions,
 * and explicit realized withdrawals across a chronological scenario path.
 */

import type {
  PropFirmPreset,
  DrawdownMethodology,
  JourneyPhase,
  PayoutCycleHistory,
  SoftBreachEvent,
} from '../types/quant.ts';
import {
  capDailyLossAtLimit,
  dailyLossProfitBasisUsd,
  evaluateDailyBreach,
  resolveDailyLossLimitUsd,
} from './quant/daily.ts';
import { getPayoutCycleTradingDays } from './quant/eligibility.ts';
import { afterPayoutCycle, withStrikeWarnings } from './quant/payoutCycle.ts';
import {
  calculateContractualPayoff,
  type ContractualAccountState,
  type ContractualPayoffPhase,
} from './contractualPayoffEngine.ts';
import { computePhaseDrawdownFloor, isClosedByPayout, peakAfterPayout } from './quantEngine.ts';
import type { JointAccountOutcome } from './jointScenarioEngine.ts';

export type LifecycleStatus = 'active' | 'breached' | 'restricted' | 'terminated';

export interface LifecycleAccountConfig {
  accountId: string;
  firm: PropFirmPreset;
  initialPhase: ContractualPayoffPhase;
  initialBalanceUsd?: number;
  initialEquityUsd?: number;
  initialCumulativeProfitUsd?: number;
  initialHighWaterMarkUsd?: number;
  initialSessionId?: string;
  initialSessionStartBalanceUsd?: number;
  initialSessionStartEquityUsd?: number;
  initialPayoutCycleElapsedDays?: number;
  initialPriorDailyPnlUsd?: number[];
  initialPriorTradingDays?: number;
  /** Número de saques já realizados antes do início desta janela. */
  initialPayoutsCompletedCount?: number;
  /** Histórico do ciclo de saque (On Demand). Ausente = desconhecido = bloqueado. */
  payoutCycleHistory?: PayoutCycleHistory;
  /**
   * Meta operacional de lucro para pedir o saque; ausente = sem meta. A diária e o
   * Monte Carlo sempre têm meta (`payoutGrossProfitUsd`, no mínimo US$ 100): para
   * comparar os motores, informe aqui o mesmo valor.
   */
  payoutTargetUsd?: number;
  /**
   * Regra operacional "só sacar após cobrir hedge + taxas", como na diária e no
   * Monte Carlo. Ausente = desligada. Ligada, exige `hedgeDuringFunded` e os dados
   * de hedge do dia; sem eles o saque fica bloqueado.
   */
  requireHedgeCoverageForPayout?: boolean;
  /** Hedge continua ativo na Funded; só é lido com a regra acima ligada. */
  hedgeDuringFunded?: boolean;
}

export interface LifecycleScenarioAccount {
  /** Net account P&L for this trading day, before any explicit withdrawal. */
  dailyPnlUsd: number;
  /** Highest intraday P&L excursion from the day's opening balance/equity. */
  intradayPeakPnlUsd?: number;
  /** Lowest intraday P&L excursion from the day's opening balance/equity. */
  intradayAdversePnlUsd?: number;
  /**
   * Caller-generated session key. A new key resets daily-loss baselines.
   * Generate it using the contract's resetTime and timezone.
   */
  sessionId: string;
  /** Net cash already received by the trader; the account is debited by the matching gross amount. */
  realizedPayoutUsd?: number;
  /** Striking System warnings on record at the end of this day (running total, not the increment). */
  strikeWarningsToDate?: number;
  /**
   * Broker hedge P&L, fees paid and fee refund at the end of this day (running
   * totals, not the increment). Read only when `requireHedgeCoverageForPayout` is on.
   */
  brokerPnlToDateUsd?: number;
  feesPaidToDateUsd?: number;
  /** Refund already received plus the one a payout today would release. */
  feeRefundIfPaidUsd?: number;
}

export interface LifecycleScenario {
  scenarioId: string;
  accounts: Record<string, {
    outcome: JointAccountOutcome;
    path: LifecycleScenarioAccount;
  }>;
}

export interface LifecyclePortfolioStopRules {
  /** Positive loss threshold applied to cumulative trading P&L across accounts. */
  maxPortfolioLossUsd?: number;
  /** Stop after a day when fewer than this many accounts remain active. */
  minimumActiveAccounts?: number;
}

export interface ContractualLifecycleConfig {
  accounts: LifecycleAccountConfig[];
  /** Ordered, chronological path. These are path steps, not independent samples. */
  scenarios: LifecycleScenario[];
  /** Optional portfolio-level stop conditions evaluated after each complete day. */
  portfolioStopRules?: LifecyclePortfolioStopRules;
  /**
   * Quando true, passar de fase abre uma conta nova (saldo inicial, lucro zero) e
   * programas de 1 etapa pulam a Fase 2, como no Monte Carlo. É o padrão: o lucro
   * da avaliação não é sacável em nenhuma das mesas. `false` só reproduz
   * execuções antigas, em que ele seguia para a fase seguinte.
   */
  freshAccountPerPhase?: boolean;
}

export interface LifecycleScenarioSnapshot {
  scenarioId: string;
  cumulativePortfolioPnlUsd: number;
  activeAccountCount: number;
  accountStatuses: Record<string, LifecycleStatus>;
  /** Net trader receipts. */
  realizedPayoutUsd: number;
  /** Gross amounts debited from the prop accounts for those receipts. */
  grossAccountDebitUsd: number;
  /** Soma diária do payout disponível no cenário (cumulativa). */
  contractualPayoutOpportunityUsd: number;
  /** Maior payout disponível em um único dia do cenário (pico). B-08. */
  peakContractualPayoutOpportunityUsd: number;
}

export interface LifecycleTransition {
  scenarioId: string;
  accountId: string;
  from: ContractualPayoffPhase | 'active';
  to: ContractualPayoffPhase | 'breached' | 'restricted' | 'terminated';
  reason: string;
}

export interface LifecycleStepResult {
  scenarioId: string;
  accountId: string;
  phase: ContractualPayoffPhase;
  status: LifecycleStatus;
  dailyPnlUsd: number;
  balanceUsd: number;
  equityUsd: number;
  highWaterMarkUsd: number;
  drawdownFloorUsd: number;
  drawdownRemainingUsd: number;
  dailyLossUsedUsd: number;
  dailyLossRemainingUsd: number | null;
  payoutCycleElapsedDays: number;
  phasePassed: boolean;
  contractualPayoutOpportunityUsd: number;
  realizedPayoutUsd: number;
  grossAccountDebitUsd: number;
  violationReason: string | null;
}

export interface ContractualLifecycleResult {
  steps: LifecycleStepResult[];
  transitions: LifecycleTransition[];
  scenarioSnapshots: LifecycleScenarioSnapshot[];
  processedScenarioCount: number;
  stoppedEarly: boolean;
  portfolioStopReason: 'portfolio_loss_limit' | 'minimum_active_accounts' | null;
  terminalAccounts: Record<string, {
    phase: ContractualPayoffPhase;
    status: LifecycleStatus;
    balanceUsd: number;
    equityUsd: number;
    highWaterMarkUsd: number;
    cumulativeProfitUsd: number;
    payoutCycleElapsedDays: number;
    realizedPayoutTotalUsd: number;
    grossAccountDebitTotalUsd: number;
  }>;
  totalRealizedPayoutUsd: number;
  totalGrossAccountDebitUsd: number;
  /** Soma (legado) — alias de `cumulativeContractualPayoutOpportunityUsd`. */
  totalContractualPayoutOpportunityUsd: number;
  /** Soma diária ao longo do replay (cenário "pago todo dia"). B-08. */
  cumulativeContractualPayoutOpportunityUsd: number;
  /** Maior payout disponível em um único dia (alinha com a Phase 9). B-08. */
  peakContractualPayoutOpportunityUsd: number;
  breachedAccounts: string[];
  modelingNotes: string[];
}

interface RuntimeAccount {
  phase: ContractualPayoffPhase;
  status: LifecycleStatus;
  balanceUsd: number;
  equityUsd: number;
  highWaterMarkUsd: number;
  /** Maior saldo de fechamento da fase: aciona a trava 'realized_profit'. */
  highestCloseUsd: number;
  cumulativeProfitUsd: number;
  sessionId: string;
  sessionStartBalanceUsd: number;
  sessionStartEquityUsd: number;
  payoutCycleElapsedDays: number;
  priorDailyPnlUsd: number[];
  priorTradingDays: number;
  realizedPayoutTotalUsd: number;
  grossAccountDebitTotalUsd: number;
  payoutsCompletedCount: number;
  payoutCycleHistory: PayoutCycleHistory;
  /** Dias processados (indice p/ janela de soft breach de daily loss). */
  processedDays: number;
  /** Dias em que houve soft breach de daily loss (conta sobreviveu). */
  softBreachEvents: SoftBreachEvent[];
  /** Fase aprovada no passo anterior; a conta nova começa no próximo. */
  advancedPhase: boolean;
}

const EPSILON = 1e-8;
const DRAW_DOWN_METHODS = new Set<DrawdownMethodology>([
  'static', 'trailing_eod', 'trailing_intraday',
  'trailing_eod_locked', 'trailing_intraday_locked',
]);

function finite(value: number): boolean { return Number.isFinite(value); }

function requiredRuleValue(
  value: { value: number | null; status: string },
  label: string,
  { allowZero = false }: { allowZero?: boolean } = {}
): number {
  if (
    value.value === null ||
    !finite(value.value) ||
    (allowZero ? value.value < 0 : value.value <= 0) ||
    value.status === 'missing'
  ) {
    throw new Error(`Cannot simulate contractual lifecycle: ${label} is missing or invalid.`);
  }
  return value.value;
}

function getRules(account: LifecycleAccountConfig) {
  const funded = account.initialPhase === 'funded';
  const rules = funded ? account.firm.fundedRules : account.firm.evaluationRules;
  const drawdown = rules.maxDrawdown;
  const dailyLoss = rules.dailyLossLimit;
  if (!DRAW_DOWN_METHODS.has(drawdown.methodology)) {
    throw new Error(`Unsupported drawdown methodology "${drawdown.methodology}" for ${account.accountId}.`);
  }
  const drawdownUsd = requiredRuleValue(drawdown.amountUsd, `${account.accountId} maxDrawdown.amountUsd`);
  if ((drawdown.methodology.endsWith('_locked')) &&
      (drawdown.lockOffsetUsd === null || !finite(drawdown.lockOffsetUsd) || drawdown.lockOffsetUsd < 0)) {
    throw new Error(`Locked drawdown for ${account.accountId} requires a non-negative lockOffsetUsd.`);
  }
  let dailyLossUsd: number | null = null;
  if (dailyLoss.methodology === 'unknown') {
    throw new Error(`Unknown daily-loss methodology for ${account.accountId}; simulation fails closed.`);
  }
  if (dailyLoss.methodology !== 'none') {
    dailyLossUsd = requiredRuleValue(dailyLoss.amountUsd, `${account.accountId} dailyLossLimit.amountUsd`);
  }
  if (funded) {
    // 0 é valor contratual: "There is no fixed payout window" (Lucid).
    requiredRuleValue(account.firm.fundedRules.payoutCycleDays, `${account.accountId} payoutCycleDays`, {
      allowZero: true,
    });
  }
  return { drawdown, drawdownUsd, dailyLoss, dailyLossUsd };
}

/** Mapeia a fase do lifecycle para o vocabulário JourneyPhase do helper compartilhado. */
function toJourneyPhase(phase: ContractualPayoffPhase): JourneyPhase {
  if (phase === 'funded') return 'Funded';
  return phase === 'evaluation_phase_2' ? 'Fase 2' : 'Fase 1';
}

/**
 * Passar de fase abre uma conta nova: o lucro da avaliação não conta como meta
 * da fase seguinte nem vira saque na funded (ver `freshAccountPerPhase`).
 * Roda no passo seguinte, para o dia da aprovação mostrar o saldo real.
 */
function startNextPhase(
  account: LifecycleAccountConfig,
  state: RuntimeAccount,
  scenarioId: string,
  transitions: LifecycleTransition[],
): void {
  const { accountSize, evaluationRules } = account.firm;
  state.advancedPhase = false;
  // Programa de 1 etapa (meta 0 publicada): não há Fase 2 para cumprir.
  if (state.phase === 'evaluation_phase_2' && evaluationRules.phase2TargetUsd.value === 0) {
    state.phase = 'funded';
    transitions.push({
      scenarioId,
      accountId: account.accountId,
      from: 'evaluation_phase_2',
      to: 'funded',
      reason: 'single_phase_program',
    });
  }
  state.balanceUsd = accountSize;
  state.equityUsd = accountSize;
  state.highWaterMarkUsd = accountSize;
  state.highestCloseUsd = accountSize;
  state.cumulativeProfitUsd = 0;
  state.sessionStartBalanceUsd = accountSize;
  state.sessionStartEquityUsd = accountSize;
  state.payoutCycleElapsedDays = 0;
}

function drawdownFloor(
  account: LifecycleAccountConfig,
  runtime: RuntimeAccount,
  intradayPeakPnlUsd: number,
): number {
  const { drawdown, drawdownUsd } = getRules({ ...account, initialPhase: runtime.phase });
  const initial = account.firm.accountSize;
  if (drawdown.methodology === 'static') return initial - drawdownUsd;

  const intraday = drawdown.methodology.includes('intraday');
  const drawdownBasis = drawdown.basis === 'equity' ? runtime.equityUsd : runtime.balanceUsd;
  // Intraday peak selection stays here (per-step peak injection); the floor
  // formula itself is delegated to the shared single source of truth so this
  // engine and the day-by-day simulator (Modules 4/5) always breach at the
  // same equity level:
  //   static → initial − dd | trailing → peak − dd | _locked → min(initial + lockOffsetUsd, peak − dd)
  // Os dois gatilhos que não dependem do pico estão no próprio helper: o 1º saque
  // (`lockAfterFirstPayout`) e o lucro realizado (`lockTrigger`).
  const peak = intraday
    ? Math.max(runtime.highWaterMarkUsd, drawdownBasis + intradayPeakPnlUsd)
    : runtime.highWaterMarkUsd;
  const hasPaidOut = runtime.phase === 'funded' && runtime.realizedPayoutTotalUsd > 0;
  return computePhaseDrawdownFloor(initial, drawdownUsd, drawdown, peak, hasPaidOut, runtime.highestCloseUsd);
}

function validate(config: ContractualLifecycleConfig): void {
  const errors: string[] = [];
  if (!Array.isArray(config.accounts) || config.accounts.length === 0) errors.push('At least one account is required.');
  if (!Array.isArray(config.scenarios) || config.scenarios.length === 0) errors.push('At least one chronological scenario is required.');
  const ids = new Set<string>();
  const scenarioIds = new Set<string>();
  for (const account of config.accounts ?? []) {
    if (!account.accountId?.trim() || ids.has(account.accountId)) errors.push(`Invalid or duplicate accountId "${account.accountId}".`);
    ids.add(account.accountId);
    if (!Number.isInteger(account.initialPayoutCycleElapsedDays ?? 0) || (account.initialPayoutCycleElapsedDays ?? 0) < 0) errors.push('Invalid initial payout-cycle day count for ' + account.accountId + '.');
    if (!Number.isInteger(account.initialPriorTradingDays ?? 0) || (account.initialPriorTradingDays ?? 0) < 0) errors.push('Invalid initial trading-day count for ' + account.accountId + '.');
    if (!Number.isInteger(account.initialPayoutsCompletedCount ?? 0) || (account.initialPayoutsCompletedCount ?? 0) < 0) errors.push('Invalid initial payout count for ' + account.accountId + '.');
    if (account.payoutTargetUsd !== undefined && !(finite(account.payoutTargetUsd) && account.payoutTargetUsd >= 0)) errors.push('Invalid payout target for ' + account.accountId + '.');
    if (!account.firm) errors.push(`Missing firm contract for "${account.accountId}".`);
    if (!finite(account.firm?.accountSize) || (account.firm?.accountSize ?? 0) <= 0) errors.push(`Invalid account size for "${account.accountId}".`);
    for (const value of [account.initialBalanceUsd, account.initialEquityUsd, account.initialCumulativeProfitUsd, account.initialHighWaterMarkUsd, account.initialSessionStartBalanceUsd, account.initialSessionStartEquityUsd]) {
      if (value !== undefined && !finite(value)) errors.push(`Non-finite initial state for "${account.accountId}".`);
    }
  }
  for (const scenario of config.scenarios ?? []) {
    if (!scenario.scenarioId?.trim() || scenarioIds.has(scenario.scenarioId)) errors.push('Invalid or duplicate scenarioId ' + scenario.scenarioId + '.');
    scenarioIds.add(scenario.scenarioId);
    for (const id of ids) {
      const entry = scenario.accounts?.[id];
      if (!entry) { errors.push(`Scenario "${scenario.scenarioId}" missing account "${id}".`); continue; }
      if (!finite(entry.path.dailyPnlUsd) || !entry.path.sessionId?.trim()) errors.push(`Scenario "${scenario.scenarioId}" has invalid daily P&L or sessionId for "${id}".`);
      if (Math.abs(entry.outcome.grossPnlUsd - entry.path.dailyPnlUsd) > EPSILON) errors.push('Scenario ' + scenario.scenarioId + ' outcome P&L must match dailyPnlUsd for ' + id + '.');
      for (const value of [entry.path.intradayPeakPnlUsd, entry.path.intradayAdversePnlUsd, entry.path.realizedPayoutUsd]) {
        if (value !== undefined && !finite(value)) errors.push(`Scenario "${scenario.scenarioId}" has non-finite path data for "${id}".`);
      }
      if ((entry.path.realizedPayoutUsd ?? 0) < 0) errors.push(`Scenario "${scenario.scenarioId}" has negative realized payout for "${id}".`);
      if ((entry.path.intradayPeakPnlUsd ?? 0) < (entry.path.intradayAdversePnlUsd ?? 0)) errors.push(`Scenario "${scenario.scenarioId}" intraday peak is below adverse excursion for "${id}".`);
    }
    for (const id of Object.keys(scenario.accounts ?? {})) if (!ids.has(id)) errors.push(`Scenario "${scenario.scenarioId}" has unknown account "${id}".`);
  }
  const stopRules = config.portfolioStopRules;
  if (stopRules?.maxPortfolioLossUsd !== undefined &&
      (!finite(stopRules.maxPortfolioLossUsd) || stopRules.maxPortfolioLossUsd <= 0)) {
    errors.push('maxPortfolioLossUsd must be positive and finite.');
  }
  if (stopRules?.minimumActiveAccounts !== undefined &&
      (!Number.isInteger(stopRules.minimumActiveAccounts) ||
       stopRules.minimumActiveAccounts < 1 ||
       stopRules.minimumActiveAccounts > (config.accounts?.length ?? 0))) {
    errors.push('minimumActiveAccounts must be between one and the account count.');
  }
  if (errors.length) throw new Error(`Invalid contractual lifecycle configuration: ${errors.join(' ')}`);
}

/**
 * Deterministic chronological lifecycle replay. Unlike Monte Carlo, the input
 * scenario list is consumed in the exact order supplied.
 */
export function runContractualLifecycleSimulation(
  config: ContractualLifecycleConfig
): ContractualLifecycleResult {
  validate(config);
  const runtimes: Record<string, RuntimeAccount> = {};
  for (const account of config.accounts) {
    const balance = account.initialBalanceUsd ?? account.firm.accountSize;
    const equity = account.initialEquityUsd ?? balance;
    runtimes[account.accountId] = {
      phase: account.initialPhase,
      status: 'active',
      balanceUsd: balance,
      equityUsd: equity,
      highWaterMarkUsd: account.initialHighWaterMarkUsd ?? (
        getRules(account).drawdown.basis === 'equity' ? equity : balance
      ),
      highestCloseUsd: balance,
      cumulativeProfitUsd: account.initialCumulativeProfitUsd ?? balance - account.firm.accountSize,
      sessionId: account.initialSessionId ?? '',
      sessionStartBalanceUsd: account.initialSessionStartBalanceUsd ?? balance,
      sessionStartEquityUsd: account.initialSessionStartEquityUsd ?? equity,
      payoutCycleElapsedDays: account.initialPayoutCycleElapsedDays ?? 0,
      priorDailyPnlUsd: [...(account.initialPriorDailyPnlUsd ?? [])],
      priorTradingDays: account.initialPriorTradingDays ?? 0,
      realizedPayoutTotalUsd: 0,
      grossAccountDebitTotalUsd: 0,
      payoutsCompletedCount: account.initialPayoutsCompletedCount ?? 0,
      payoutCycleHistory: {
        ...account.payoutCycleHistory,
        // Conta sem saque anterior não tem ciclo anterior; com saque, só o declarado.
        bestDayBeforeCycleUsd: account.payoutCycleHistory?.bestDayBeforeCycleUsd ??
          (account.initialPayoutsCompletedCount ? undefined : 0),
      },
      processedDays: 0,
      softBreachEvents: [],
      advancedPhase: false,
    };
  }

  const steps: LifecycleStepResult[] = [];
  const transitions: LifecycleTransition[] = [];
  const scenarioSnapshots: LifecycleScenarioSnapshot[] = [];
  let totalRealizedPayoutUsd = 0;
  let totalGrossAccountDebitUsd = 0;
  let totalContractualPayoutOpportunityUsd = 0;
  let peakContractualPayoutOpportunityUsd = 0;
  let cumulativePortfolioPnlUsd = config.accounts.reduce((sum, account) => {
    const balance = account.initialBalanceUsd ?? account.firm.accountSize;
    return sum + (account.initialCumulativeProfitUsd ?? balance - account.firm.accountSize);
  }, 0);
  let portfolioStopReason: ContractualLifecycleResult['portfolioStopReason'] = null;

  for (const scenario of config.scenarios) {
    let scenarioRealizedPayoutUsd = 0;
    let scenarioGrossAccountDebitUsd = 0;
    let scenarioPayoutOpportunityUsd = 0;
    let scenarioPeakPayoutOpportunityUsd = 0;
    for (const account of config.accounts) {
      const id = account.accountId;
      const state = runtimes[id];
      const { outcome, path } = scenario.accounts[id];
      if (state.status !== 'active') continue;

      if (state.advancedPhase) startNextPhase(account, state, scenario.scenarioId, transitions);

      // Unknown drawdown/daily-loss mechanics are rejected before this path step.
      getRules({ ...account, initialPhase: state.phase });
      const openingBalance = state.balanceUsd;
      const openingEquity = state.equityUsd;
      if (path.sessionId !== state.sessionId) {
        state.sessionId = path.sessionId;
        state.sessionStartBalanceUsd = openingBalance;
        state.sessionStartEquityUsd = openingEquity;
      }

      let dailyPnl = path.dailyPnlUsd;
      const peakPnl = path.intradayPeakPnlUsd ?? Math.max(0, dailyPnl);
      const adversePnl = path.intradayAdversePnlUsd ?? Math.min(0, dailyPnl);
      const phaseRules = getRules({ ...account, initialPhase: state.phase });
      const dailyRules = {
        ...phaseRules,
        dailyLossUsd:
          phaseRules.dailyLossUsd === null
            ? null
            : resolveDailyLossLimitUsd(
                phaseRules.dailyLoss,
                phaseRules.dailyLossUsd,
                dailyLossProfitBasisUsd(
                  phaseRules.dailyLoss,
                  openingBalance - account.firm.accountSize,
                  state.highWaterMarkUsd - account.firm.accountSize
                )
              ),
      };
      const dailyLossUsed = dailyRules.dailyLossUsd === null ? 0 : Math.max(
        0,
        dailyRules.dailyLoss.methodology === 'equity_based'
          ? Math.max(0, state.sessionStartEquityUsd - (openingEquity + adversePnl))
          : dailyRules.dailyLoss.methodology === 'max_balance_equity'
          // Referência = maior entre saldo e equity na abertura (paridade com daily.ts).
          ? Math.max(state.sessionStartBalanceUsd, state.sessionStartEquityUsd) -
            (openingEquity + adversePnl)
          : Math.max(0, state.sessionStartBalanceUsd - (openingBalance + Math.min(0, adversePnl)))
      );
      const dailyLossRemaining = dailyRules.dailyLossUsd === null
        ? null
        : dailyRules.dailyLossUsd - dailyLossUsed;
      // strictBelowBreach: o piso é testado com o fechamento sem cap (a perda
      // capada em exatamente X até o piso pode ter cruzado o piso de verdade).
      const uncappedDailyPnl = dailyPnl;
      if (dailyRules.dailyLossUsd !== null && !dailyRules.drawdown.strictBelowBreach) {
        dailyPnl = capDailyLossAtLimit({
          netPnlUsd: dailyPnl,
          dailyLossLimitUsd: dailyRules.dailyLossUsd,
          remainingDrawdownUsd: Math.max(0, openingEquity - drawdownFloor(account, state, peakPnl)),
          worstDailyLossUsd: -dailyLossUsed,
        });
      }
      cumulativePortfolioPnlUsd += dailyPnl;
      const candidateEquity = openingEquity + dailyPnl;
      const candidateBalance = openingBalance + dailyPnl;
      const floor = drawdownFloor(account, state, peakPnl);
      const adverseEquity = openingEquity + adversePnl;
      const adverseBalance = openingBalance + adversePnl;
      const intradayDrawdown = dailyRules.drawdown.methodology.includes('intraday');
      const closingValue = dailyRules.drawdown.strictBelowBreach
        ? (dailyRules.drawdown.basis === 'equity' ? openingEquity : openingBalance) + uncappedDailyPnl
        : dailyRules.drawdown.basis === 'equity' ? candidateEquity : candidateBalance;
      const adverseValue = dailyRules.drawdown.basis === 'equity' ? adverseEquity : adverseBalance;
      // Piso EOD verificado em tempo real: vale o pior entre excursão e fechamento.
      const drawdownTestValue = intradayDrawdown
        ? adverseValue
        : dailyRules.drawdown.realTimeBreach
          ? Math.min(adverseValue, closingValue)
          : closingValue;
      let violation: string | null = null;
      if (dailyRules.dailyLossUsd !== null) {
        // B-23: delega ao avaliador compartilhado (o mesmo do daily e do MC) —
        // janela/fase/contagem em fonte única; mensagens de breach alinhadas
        // entre os três caminhos. Semântica preservada: o uso de perda da
        // sessão alimenta o gatilho (used >= limit ⇔ remaining <= 0).
        const dailyRule = dailyRules.dailyLoss;
        const dailyBreach = evaluateDailyBreach({
          dayIndex: state.processedDays + 1,
          worstDailyLossUsd: -dailyLossUsed,
          rule: {
            dailyLossLimitUsd: dailyRules.dailyLossUsd,
            breachMode: dailyRule.breachMode,
            maxOccurrences: dailyRule.softBreach?.maxOccurrences ?? null,
            windowDays: dailyRule.softBreach?.windowDays ?? null,
          },
          phase: toJourneyPhase(state.phase),
          softBreachEvents: state.softBreachEvents,
        });
        if (dailyBreach.isTerminalDailyBreach) {
          violation = dailyBreach.violationReason ?? 'daily_loss_limit_breached';
        }
      }
      // strictBelowBreach (FTMO 1-Step): só viola estritamente abaixo do piso.
      const floorBreached = dailyRules.drawdown.strictBelowBreach
        ? drawdownTestValue < floor - EPSILON
        : drawdownTestValue <= floor + EPSILON;
      if (floorBreached) violation = violation
        ? `${violation};max_drawdown_breached`
        : 'max_drawdown_breached';

      const highWaterMarkUsd = Math.max(
        state.highWaterMarkUsd,
        intradayDrawdown
          ? (dailyRules.drawdown.basis === 'equity' ? openingEquity : openingBalance) + peakPnl
          : closingValue
      );

      state.payoutCycleHistory = withStrikeWarnings(state.payoutCycleHistory, path.strikeWarningsToDate);
      const nextCumulative = state.cumulativeProfitUsd + dailyPnl;
      const payoff = calculateContractualPayoff({
        firm: account.firm,
        accountState: {
          phase: state.phase,
          cumulativeProfitUsd: state.cumulativeProfitUsd,
          priorDailyPnlUsd: state.priorDailyPnlUsd,
          priorTradingDays: state.priorTradingDays,
          payoutsReceivedUsd: state.realizedPayoutTotalUsd,
          payoutsCompletedCount: state.payoutsCompletedCount,
          // Saques anteriores à janela têm contagem, mas não valor: a soma fica desconhecida.
          payoutsGrossDebitedUsd: account.initialPayoutsCompletedCount ? undefined : state.grossAccountDebitTotalUsd,
          payoutTargetUsd: account.payoutTargetUsd,
          payoutCycleHistory: account.firm.fundedRules.payoutCycleProfileId
            ? state.payoutCycleHistory
            : undefined,
          hedgeCoverage: account.requireHedgeCoverageForPayout
            ? {
                hedgeDuringFunded: account.hedgeDuringFunded,
                brokerPnlToDateUsd: path.brokerPnlToDateUsd,
                feesPaidToDateUsd: path.feesPaidToDateUsd,
                feeRefundIfPaidUsd: path.feeRefundIfPaidUsd,
                highWaterMarkUsd,
                highestCloseUsd: state.highestCloseUsd,
              }
            : undefined,
        } satisfies ContractualAccountState,
        scenarioOutcome: { ...outcome, grossPnlUsd: dailyPnl, accountStatus: violation ? 'breached' : outcome.accountStatus },
      });

      if (!violation && outcome.accountStatus !== 'active') violation = `scenario_account_status_${outcome.accountStatus}`;
      // Record the actual breach-day P&L in terminal account balances. A breach is
      // absorbing, but it must not erase the loss that caused the breach.
      state.balanceUsd = candidateBalance;
      state.equityUsd = candidateEquity;
      state.cumulativeProfitUsd = nextCumulative;
      state.priorDailyPnlUsd.push(dailyPnl);
      state.priorTradingDays += 1;
      state.processedDays += 1;

      if (violation) {
        state.status = outcome.accountStatus === 'restricted' || outcome.accountStatus === 'terminated' ? outcome.accountStatus : 'breached';
        transitions.push({ scenarioId: scenario.scenarioId, accountId: id, from: state.phase, to: state.status, reason: violation });
      } else {
        state.highWaterMarkUsd = highWaterMarkUsd;
        state.highestCloseUsd = Math.max(state.highestCloseUsd, candidateBalance);
        state.payoutCycleElapsedDays += 1;
      }

      let realizedPayout = 0;
      let grossDebit = 0;
      if (!violation && state.phase === 'funded') {
        const cycleDays = getPayoutCycleTradingDays(account.firm);
        const cycleReady = cycleDays !== null && state.payoutCycleElapsedDays >= cycleDays;
        const requested = path.realizedPayoutUsd ?? 0;
        if (requested > EPSILON) {
          if (!cycleReady) throw new Error(`Realized payout for "${id}" precedes the contractual payout cycle.`);
          if (!payoff.payoutContractuallyEligible || requested > payoff.contractualTraderPayoutUsd + EPSILON) {
            throw new Error(`Realized payout for "${id}" exceeds the contractual payout opportunity.`);
          }
          realizedPayout = requested;
          // Sai da conta o valor BRUTO: o recebido é o que sobra depois do split e
          // da taxa de transferência.
          const { profitSplitPct, payoutTransferFeeUsd } = account.firm.fundedRules;
          const splitRatio = (payoff.payoutSplitPct ?? profitSplitPct.value ?? account.firm.profitSplitPct) / 100;
          grossDebit = Math.min(
            payoff.grossWithdrawableUsd,
            (requested + (payoutTransferFeeUsd?.value ?? 0)) / splitRatio
          );
          state.balanceUsd -= grossDebit;
          state.equityUsd -= grossDebit;
          // Saque não é perda: a referência da sessão desce junto, senão um passo
          // seguinte na mesma sessão acusaria daily loss pelo valor sacado.
          state.sessionStartBalanceUsd -= grossDebit;
          state.sessionStartEquityUsd -= grossDebit;
          state.cumulativeProfitUsd -= grossDebit;
          state.realizedPayoutTotalUsd += requested;
          state.grossAccountDebitTotalUsd += grossDebit;
          state.payoutsCompletedCount += 1;
          totalRealizedPayoutUsd += requested;
          totalGrossAccountDebitUsd += grossDebit;
          scenarioRealizedPayoutUsd += requested;
          scenarioGrossAccountDebitUsd += grossDebit;
          state.payoutCycleElapsedDays = 0;
          state.highWaterMarkUsd = peakAfterPayout(account.firm.accountSize, dailyRules.drawdown, state.highWaterMarkUsd);
          if (account.firm.fundedRules.requireCycleNetProfit ||
              account.firm.fundedRules.resetQualifyingAfterPayout ||
              account.firm.fundedRules.consistency.profitBasis === 'cycle_net_profit' ||
              (account.firm.firmId === 'funding-pips' && Boolean(account.firm.fundedRules.payoutCycleProfileId))) {
            // Qualifying days (and the cycle consistency window measured over
            // the same days) restart after an approved payout where the
            // program's terms say so (resetQualifyingAfterPayout, evidencia por
            // programa — R3.11) or the cycle must carry positive net profit.
            // FP profiles evaluate qualifying days within each payout cycle;
            // Monte Carlo clears fundedSteps after a receipt, so lifecycle must
            // clear the corresponding daily-P&L evidence as well. The best day
            // survives in payoutCycleHistory because FP On Demand consistency
            // never resets. Only the cycle evidence is cleared: balances,
            // payout records, cash totals and the cycle timer state handled
            // above are untouched.
            state.payoutCycleHistory = afterPayoutCycle(state.payoutCycleHistory, state.priorDailyPnlUsd);
            state.priorDailyPnlUsd = [];
          }
          const postPayoutFloor = drawdownFloor(account, state, 0);
          const postPayoutValue = dailyRules.drawdown.basis === 'equity' ? state.equityUsd : state.balanceUsd;
          if (isClosedByPayout(postPayoutValue, postPayoutFloor, dailyRules.drawdown.strictBelowBreach)) {
            state.status = 'breached';
            violation = 'post_payout_drawdown_breached';
            transitions.push({ scenarioId: scenario.scenarioId, accountId: id, from: state.phase, to: 'breached', reason: violation });
          }
        }
      } else if ((path.realizedPayoutUsd ?? 0) > EPSILON) {
        throw new Error(`Realized payout supplied for non-funded or failed account "${id}".`);
      }

      if (!violation && payoff.phasePassed) {
        state.advancedPhase = config.freshAccountPerPhase !== false;
        if (state.phase === 'evaluation_phase_1') {
          state.phase = 'evaluation_phase_2';
          state.priorDailyPnlUsd = [];
          state.priorTradingDays = 0;
          state.softBreachEvents = [];
          transitions.push({ scenarioId: scenario.scenarioId, accountId: id, from: 'evaluation_phase_1', to: 'evaluation_phase_2', reason: 'phase_1_target_days_and_consistency_satisfied' });
        } else if (state.phase === 'evaluation_phase_2') {
          state.phase = 'funded';
          state.priorDailyPnlUsd = [];
          state.priorTradingDays = 0;
          state.payoutCycleElapsedDays = 0;
          state.softBreachEvents = [];
          transitions.push({ scenarioId: scenario.scenarioId, accountId: id, from: 'evaluation_phase_2', to: 'funded', reason: 'phase_2_target_days_and_consistency_satisfied' });
        }
      }

      const displayRules = getRules({ ...account, initialPhase: state.phase });
      const currentFloor = drawdownFloor(account, state, 0);
      const payoutCycleDays = getPayoutCycleTradingDays(account.firm);
      const payoutOpportunity = state.phase === 'funded' && payoff.payoutContractuallyEligible &&
        (payoutCycleDays === null || state.payoutCycleElapsedDays >= payoutCycleDays || realizedPayout > EPSILON)
        ? payoff.contractualTraderPayoutUsd : 0;
      totalContractualPayoutOpportunityUsd += payoutOpportunity;
      scenarioPayoutOpportunityUsd += payoutOpportunity;
      scenarioPeakPayoutOpportunityUsd = Math.max(scenarioPeakPayoutOpportunityUsd, payoutOpportunity);
      peakContractualPayoutOpportunityUsd = Math.max(peakContractualPayoutOpportunityUsd, payoutOpportunity);
      steps.push({
        scenarioId: scenario.scenarioId,
        accountId: id,
        phase: state.phase,
        status: state.status,
        dailyPnlUsd: dailyPnl,
        balanceUsd: state.balanceUsd,
        equityUsd: state.equityUsd,
        highWaterMarkUsd: state.highWaterMarkUsd,
        drawdownFloorUsd: currentFloor,
        drawdownRemainingUsd: Math.max(0, ((displayRules.drawdown.basis === 'equity' ? state.equityUsd : state.balanceUsd) - currentFloor)),
        dailyLossUsedUsd: dailyLossUsed,
        dailyLossRemainingUsd: dailyLossRemaining,
        payoutCycleElapsedDays: state.payoutCycleElapsedDays,
        phasePassed: payoff.phasePassed,
        contractualPayoutOpportunityUsd: payoutOpportunity,
        realizedPayoutUsd: realizedPayout,
        grossAccountDebitUsd: grossDebit,
        violationReason: violation,
      });
    }

    const accountStatuses = Object.fromEntries(
      config.accounts.map((account) => [account.accountId, runtimes[account.accountId].status])
    ) as Record<string, LifecycleStatus>;
    const activeAccountCount = Object.values(accountStatuses).filter((status) => status === 'active').length;
    scenarioSnapshots.push({
      scenarioId: scenario.scenarioId,
      cumulativePortfolioPnlUsd,
      activeAccountCount,
      accountStatuses,
      realizedPayoutUsd: scenarioRealizedPayoutUsd,
      grossAccountDebitUsd: scenarioGrossAccountDebitUsd,
      contractualPayoutOpportunityUsd: scenarioPayoutOpportunityUsd,
      peakContractualPayoutOpportunityUsd: scenarioPeakPayoutOpportunityUsd,
    });

    const stopRules = config.portfolioStopRules;
    if (stopRules?.maxPortfolioLossUsd !== undefined &&
        cumulativePortfolioPnlUsd <= -stopRules.maxPortfolioLossUsd + EPSILON) {
      portfolioStopReason = 'portfolio_loss_limit';
      break;
    }
    if (stopRules?.minimumActiveAccounts !== undefined &&
        activeAccountCount < stopRules.minimumActiveAccounts) {
      portfolioStopReason = 'minimum_active_accounts';
      break;
    }
  }

  const terminalAccounts = Object.fromEntries(config.accounts.map((account) => {
    const state = runtimes[account.accountId];
    return [account.accountId, {
      phase: state.phase,
      status: state.status,
      balanceUsd: state.balanceUsd,
      equityUsd: state.equityUsd,
      highWaterMarkUsd: state.highWaterMarkUsd,
      cumulativeProfitUsd: state.cumulativeProfitUsd,
      payoutCycleElapsedDays: state.payoutCycleElapsedDays,
      realizedPayoutTotalUsd: state.realizedPayoutTotalUsd,
      grossAccountDebitTotalUsd: state.grossAccountDebitTotalUsd,
    }];
  }));
  return {
    steps,
    transitions,
    scenarioSnapshots,
    processedScenarioCount: scenarioSnapshots.length,
    stoppedEarly: portfolioStopReason !== null,
    portfolioStopReason,
    terminalAccounts,
    totalRealizedPayoutUsd,
    totalGrossAccountDebitUsd,
    totalContractualPayoutOpportunityUsd,
    cumulativeContractualPayoutOpportunityUsd: totalContractualPayoutOpportunityUsd,
    peakContractualPayoutOpportunityUsd,
    breachedAccounts: config.accounts.filter((a) => runtimes[a.accountId].status !== 'active').map((a) => a.accountId),
    modelingNotes: [
      'Scenario order is chronological and deterministic; no Monte Carlo sampling is performed by this lifecycle replay.',
      'Optional portfolio stop rules are evaluated only after all configured accounts have processed the same trading-day scenario.',
      'Breach-day P&L is retained in terminal balance, equity and cumulative profit even though the account status is absorbing.',
      'Session IDs must be generated by the caller using each contract resetTime and timezone; the engine resets daily baselines when the ID changes.',
      'Trailing EOD high-water marks update only after a non-breaching daily close; trailing intraday drawdown uses the supplied intraday peak and adverse excursion.',
      'Locked trailing drawdown trails until the floor reaches the initial account balance plus lockOffsetUsd, then stays there. lockTrigger "realized_profit" waits for the closing balance, lockAfterFirstPayout moves the floor there at the first payout, and resetAfterPayout restarts the high-water mark at the initial balance on every payout.',
      'A payout request, its approval and its gross debit happen at the same close, so a rule triggered by the request and one triggered by the payment give the same floor from the next day on.',
      'Daily P&L is net of commissions/fees if the caller includes them; the engine does not infer transaction costs.',
      'A payout opportunity is not cash. Only explicit realizedPayoutUsd is recorded as received and deducted from account balance.',
      'Realized payout is accepted only when it does not exceed the contractual trader payout returned by the Phase 2 evaluator and the payout cycle is satisfied; the account is debited by the gross amount (before split and transfer fee).',
      'Contract rules are versioned by the supplied firm preset contractVersion; historical rule changes require separate account configurations and replay segmentation.',
      'The model uses supplied daily and intraday excursions; it does not reconstruct tick-level equity paths.',
    ],
  };
}
