/**
 * Phase 2 — Nonlinear contractual payoff functions.
 *
 * Converts Phase 1 gross account outcomes into firm-specific contractual
 * results. This module never treats an approved/eligible payout as received
 * cash; realized cash belongs to the later cash-ledger phase.
 */

import type { PayoutCycleHistory, PropFirmPreset } from '../types/quant.ts';
import {
  allowsUncoveredPayout,
  evaluateConsistency,
  evaluatePayoutEligibility,
  roundCurrency,
} from './quantEngine.ts';
import { validateFirmContract } from './contractual.ts';
import type { JointAccountOutcome } from './jointScenarioEngine.ts';

export type ContractualPayoffPhase =
  | 'evaluation_phase_1'
  | 'evaluation_phase_2'
  | 'funded';

/**
 * Dados da regra operacional "só sacar após cobrir hedge + taxas" (na diária e no
 * Monte Carlo: `requireHedgeCoverageForPayout`). Não é regra contratual. Os
 * campos são opcionais porque o chamador pode não ter o dado; faltando um deles,
 * ou sendo inválido, o saque é bloqueado e nada é presumido.
 */
export interface HedgeCoverageInput {
  /** Hedge continua ativo na Funded. */
  hedgeDuringFunded?: boolean;
  /** P&L acumulado do hedge na corretora, já com custos de execução. */
  brokerPnlToDateUsd?: number;
  /** Taxas pagas até aqui (avaliação, assinatura e ativação). */
  feesPaidToDateUsd?: number;
  /** Reembolso de taxa já recebido, mais o que este saque liberaria. */
  feeRefundIfPaidUsd?: number;
  /** Maior marca da conta, incluindo este pregão: define o piso após o saque. */
  highWaterMarkUsd?: number;
  /** Maior saldo de fechamento até aqui; ausente = o saldo deste pregão. */
  highestCloseUsd?: number;
}

export interface ContractualAccountState {
  phase: ContractualPayoffPhase;
  /** Accumulated account P&L before the current joint scenario. */
  cumulativeProfitUsd: number;
  /** Prior trading-day P&L values for qualifying-day and consistency rules. */
  priorDailyPnlUsd?: number[];
  /** Saques já recebidos na conta: decide a meta do 1º ciclo ou dos seguintes. */
  payoutsReceivedUsd?: number;
  /** Saques já concluídos (teto por número e limite de saques). */
  payoutsCompletedCount?: number;
  /** Soma bruta já debitada por saques; exigida se a conta tem teto total e já sacou. */
  payoutsGrossDebitedUsd?: number;
  /** Histórico declarado do ciclo de saque (On Demand); ausente = desconhecido. */
  payoutCycleHistory?: PayoutCycleHistory;
  /** Meta operacional de lucro para pedir o saque; não é regra contratual. */
  payoutTargetUsd?: number;
  /** Presente = cobertura de hedge + taxas exigida para sacar; ausente = regra desligada. */
  hedgeCoverage?: HedgeCoverageInput;
  /** Number of elapsed trading days in the current evaluation phase. */
  priorTradingDays?: number;
  /** Optional override for the phase target when modeling a custom plan. */
  targetOverrideUsd?: number;
}

export interface ContractualPayoffInput {
  firm: PropFirmPreset;
  accountState: ContractualAccountState;
  scenarioOutcome: JointAccountOutcome;
}

export interface ContractualPayoffResult {
  firmId: string;
  firmName: string;
  phase: ContractualPayoffPhase;
  accountStatus: JointAccountOutcome['accountStatus'];
  inputPnlUsd: number;
  cumulativeProfitAfterScenarioUsd: number;
  phasePassed: boolean;
  phaseTargetUsd: number | null;
  targetRemainingUsd: number | null;
  consistencyRatioPct: number | null;
  consistencyLimitPct: number | null;
  consistencyPassed: boolean | null;
  payoutContractuallyEligible: boolean;
  payoutPermittedByScenarioStatus: boolean;
  payoutStatus: JointAccountOutcome['payoutStatus'];
  grossWithdrawableUsd: number;
  contractualTraderPayoutUsd: number;
  /** Selected profile's effective trader split, when payout evaluation applies. */
  payoutSplitPct?: number;
  payoutBlockedReasons: string[];
  retainedAccountProfitUsd: number;
  postPayoutDrawdownRemainingUsd: number | null;
  contractCompleteForSimulation: boolean;
  contractWarnings: string[];
}

export interface JointScenarioDefinition {
  scenarioId: string;
  outcomes: Record<string, JointAccountOutcome>;
}

export interface JointAccountContractConfig {
  accountId: string;
  firmId: string;
  state: ContractualAccountState;
}

export interface JointContractualPayoffSummary {
  scenarioId: string;
  accountResults: Record<string, ContractualPayoffResult>;
  totalGrossPnlUsd: number;
  totalPotentialTraderPayoutUsd: number;
  accountsPassedEvaluation: number;
  accountsContractuallyPayoutEligible: number;
  accountsWithZeroContractualPayout: number;
}

function finiteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/** Nomes dos dados de cobertura que faltam ou não são utilizáveis. */
function missingHedgeCoverageInputs(coverage: HedgeCoverageInput): string[] {
  const usable: Record<Exclude<keyof HedgeCoverageInput, 'highestCloseUsd'>, boolean> = {
    hedgeDuringFunded: typeof coverage.hedgeDuringFunded === 'boolean',
    brokerPnlToDateUsd: Number.isFinite(coverage.brokerPnlToDateUsd),
    feesPaidToDateUsd: finiteNonNegative(coverage.feesPaidToDateUsd ?? NaN),
    feeRefundIfPaidUsd: finiteNonNegative(coverage.feeRefundIfPaidUsd ?? NaN),
    highWaterMarkUsd: Number.isFinite(coverage.highWaterMarkUsd),
  };
  return Object.entries(usable).filter(([, ok]) => !ok).map(([name]) => name);
}

function blockedResult(
  input: ContractualPayoffInput,
  reasons: string[],
  warnings: string[],
  complete: boolean
): ContractualPayoffResult {
  const { firm, accountState, scenarioOutcome } = input;
  const cumulative = roundCurrency(
    accountState.cumulativeProfitUsd + scenarioOutcome.grossPnlUsd
  );
  return {
    firmId: firm.firmId,
    firmName: firm.name,
    phase: accountState.phase,
    accountStatus: scenarioOutcome.accountStatus,
    inputPnlUsd: roundCurrency(scenarioOutcome.grossPnlUsd),
    cumulativeProfitAfterScenarioUsd: cumulative,
    phasePassed: false,
    phaseTargetUsd: null,
    targetRemainingUsd: null,
    consistencyRatioPct: null,
    consistencyLimitPct: null,
    consistencyPassed: null,
    payoutContractuallyEligible: false,
    payoutPermittedByScenarioStatus: false,
    payoutStatus: scenarioOutcome.payoutStatus,
    grossWithdrawableUsd: 0,
    contractualTraderPayoutUsd: 0,
    payoutBlockedReasons: reasons,
    retainedAccountProfitUsd: Math.max(0, cumulative),
    postPayoutDrawdownRemainingUsd: null,
    contractCompleteForSimulation: complete,
    contractWarnings: warnings,
  };
}

/**
 * Evaluates one account's contractual result for one joint scenario.
 * The function is pure: it does not mutate the firm, account state, or scenario.
 */
export function calculateContractualPayoff(
  input: ContractualPayoffInput
): ContractualPayoffResult {
  const { firm, accountState, scenarioOutcome } = input;
  const validation = validateFirmContract(firm);
  const warnings = [
    ...validation.unverifiedWarnings,
    ...validation.userAssumedFields.map((field) => `${field} is user-assumed.`),
  ];

  if (
    !Number.isFinite(scenarioOutcome.grossPnlUsd) ||
    !Number.isFinite(accountState.cumulativeProfitUsd) ||
    !finiteNonNegative(accountState.priorTradingDays ?? 0) ||
    (accountState.priorDailyPnlUsd ?? []).some((value) => !Number.isFinite(value))
  ) {
    return blockedResult(
      input,
      ['Invalid or non-finite account/scenario input.'],
      warnings,
      false
    );
  }

  if (scenarioOutcome.accountStatus !== 'active') {
    return blockedResult(
      input,
      [`Account status "${scenarioOutcome.accountStatus}" prevents contractual payout.`],
      warnings,
      validation.isCompleteForSimulation
    );
  }

  // Pure fail-closed boundary: an incomplete contract cannot produce contractual
  // payout evidence, even when a caller supplies an explicit zero fee. This is a
  // blocked result, not a global exception; optimization can still compare it.
  if (!validation.isCompleteForSimulation) {
    return blockedResult(
      input,
      validation.missingCriticalFields.map((field) => `Contract incomplete: ${field}`),
      warnings,
      false
    );
  }

  const cumulativeProfit = roundCurrency(
    accountState.cumulativeProfitUsd + scenarioOutcome.grossPnlUsd
  );

  if (accountState.phase === 'evaluation_phase_1' || accountState.phase === 'evaluation_phase_2') {
    const rules = firm.evaluationRules;
    const targetValue =
      accountState.targetOverrideUsd ??
      (accountState.phase === 'evaluation_phase_1'
        ? rules.phase1TargetUsd.value
        : rules.phase2TargetUsd.value);
    const targetField =
      accountState.phase === 'evaluation_phase_1'
        ? rules.phase1TargetUsd
        : rules.phase2TargetUsd;
    const minDaysField = rules.minTradingDays;
    const minDays = minDaysField.value;

    const dailyPnl = [
      ...(accountState.priorDailyPnlUsd ?? []),
      scenarioOutcome.grossPnlUsd,
    ];
    const positiveDays = dailyPnl.filter((value) => value > 0);
    // Single consistency evaluator shared with the day-by-day simulator
    // (quantEngine.evaluateConsistency): fail-closed when the rule or the
    // net-profit denominator cannot certify compliance.
    const consistency = evaluateConsistency(
      positiveDays,
      cumulativeProfit,
      targetValue ?? 0,
      rules.consistency
    );
    const elapsedDays = (accountState.priorTradingDays ?? 0) + 1;
    const blockers: string[] = [];

    if (targetField.status === 'missing' || targetValue === null || targetValue === undefined) {
      blockers.push('Evaluation target is missing; phase progression cannot be certified.');
    }
    if (minDaysField.status === 'missing' || minDays === null) {
      blockers.push('Minimum trading days are missing; phase progression cannot be certified.');
    }
    if (targetValue !== null && targetValue !== undefined && cumulativeProfit < targetValue) {
      blockers.push('Evaluation profit target has not been reached.');
    }
    if (minDays !== null && elapsedDays < minDays) {
      blockers.push(`Minimum trading days not met: ${elapsedDays}/${minDays}.`);
    }
    if (!consistency.passed) {
      blockers.push('Evaluation consistency requirement has not been satisfied.');
    }

    const phasePassed = blockers.length === 0;
    return {
      firmId: firm.firmId,
      firmName: firm.name,
      phase: accountState.phase,
      accountStatus: scenarioOutcome.accountStatus,
      inputPnlUsd: roundCurrency(scenarioOutcome.grossPnlUsd),
      cumulativeProfitAfterScenarioUsd: cumulativeProfit,
      phasePassed,
      phaseTargetUsd: targetValue ?? null,
      targetRemainingUsd:
        targetValue === null || targetValue === undefined
          ? null
          : roundCurrency(Math.max(0, targetValue - cumulativeProfit)),
      consistencyRatioPct: consistency.ratioPct,
      consistencyLimitPct: consistency.limitPct,
      consistencyPassed: consistency.passed,
      payoutContractuallyEligible: false,
      payoutPermittedByScenarioStatus: false,
      payoutStatus: scenarioOutcome.payoutStatus,
      grossWithdrawableUsd: 0,
      contractualTraderPayoutUsd: 0,
      payoutBlockedReasons: blockers,
      retainedAccountProfitUsd: Math.max(0, cumulativeProfit),
      postPayoutDrawdownRemainingUsd: null,
      contractCompleteForSimulation: validation.isCompleteForSimulation,
      contractWarnings: warnings,
    };
  }

  const fundedSteps = [
    ...(accountState.priorDailyPnlUsd ?? []).map((netMesaPnlUsd) => ({ netMesaPnlUsd })),
    { netMesaPnlUsd: scenarioOutcome.grossPnlUsd },
  ];
  const coverage = accountState.hedgeCoverage;
  const missingCoverageInputs = coverage ? missingHedgeCoverageInputs(coverage) : [];
  const requireHedgeCoverage = coverage !== undefined && missingCoverageInputs.length === 0;
  const payout = evaluatePayoutEligibility(
    roundCurrency(firm.accountSize + cumulativeProfit),
    fundedSteps,
    firm,
    undefined,
    accountState.payoutTargetUsd,
    (accountState.payoutsReceivedUsd ?? 0) > 0 || accountState.payoutCycleHistory || requireHedgeCoverage ||
    firm.fundedRules.maxTotalPayoutsUsd
      ? {
          // Sem a regra de cobertura estes valores não decidem nada.
          brokerCumulativePnlUsd: requireHedgeCoverage ? coverage.brokerPnlToDateUsd! : 0,
          feesPaidCumulativeUsd: requireHedgeCoverage ? coverage.feesPaidToDateUsd! : 0,
          feeRefundUsd: requireHedgeCoverage ? coverage.feeRefundIfPaidUsd! : 0,
          requireHedgeCoverage,
          highWaterMarkUsd: requireHedgeCoverage ? coverage.highWaterMarkUsd : undefined,
          highestCloseUsd: requireHedgeCoverage ? coverage.highestCloseUsd : undefined,
          payoutsReceivedCumulativeUsd: accountState.payoutsReceivedUsd,
          payoutsCompletedCount: accountState.payoutsCompletedCount,
          payoutsGrossDebitedCumulativeUsd: accountState.payoutsGrossDebitedUsd,
          payoutCycleStrikeWarnings: accountState.payoutCycleHistory?.strikeWarnings,
          payoutCycleBestDayBeforeCycleUsd: accountState.payoutCycleHistory?.bestDayBeforeCycleUsd,
        }
      : undefined
  );

  const scenarioAllowsPayout =
    scenarioOutcome.payoutStatus === 'eligible' ||
    scenarioOutcome.payoutStatus === 'pending' ||
    scenarioOutcome.payoutStatus === 'approved';

  // A cobertura é operacional: bloqueia o pagamento, não muda `payoutContractuallyEligible`.
  const uncoveredPayoutAllowed = allowsUncoveredPayout(
    payout,
    requireHedgeCoverage,
    coverage?.hedgeDuringFunded ?? false
  );
  const blockers = uncoveredPayoutAllowed ? [] : [...payout.blockedReasons];
  if (!scenarioAllowsPayout) {
    blockers.push(`Scenario payout status "${scenarioOutcome.payoutStatus}" does not permit a payout.`);
  }

  if (missingCoverageInputs.length > 0) {
    blockers.push(`Hedge coverage is required but its inputs are missing or invalid: ${missingCoverageInputs.join(', ')}.`);
  }

  const payable = blockers.length === 0;
  return {
    firmId: firm.firmId,
    firmName: firm.name,
    phase: 'funded',
    accountStatus: scenarioOutcome.accountStatus,
    inputPnlUsd: roundCurrency(scenarioOutcome.grossPnlUsd),
    cumulativeProfitAfterScenarioUsd: cumulativeProfit,
    phasePassed: false,
    phaseTargetUsd: null,
    targetRemainingUsd: null,
    consistencyRatioPct: payout.consistencyRatioPct,
    consistencyLimitPct: payout.consistencyLimitPct,
    consistencyPassed: payout.consistencyPassed,
    payoutContractuallyEligible: payout.isContractuallyEligible,
    payoutPermittedByScenarioStatus: scenarioAllowsPayout,
    payoutStatus: scenarioOutcome.payoutStatus,
    grossWithdrawableUsd: payout.grossEligibleWithdrawalUsd,
    contractualTraderPayoutUsd: payable ? payout.netTraderPayoutUsd : 0,
    payoutSplitPct: payout.profitSplitPct,
    payoutBlockedReasons: blockers,
    retainedAccountProfitUsd: roundCurrency(
      Math.max(0, cumulativeProfit - (payable ? payout.grossEligibleWithdrawalUsd : 0))
    ),
    postPayoutDrawdownRemainingUsd: payable
      ? payout.postPayoutDrawdownRemainingUsd
      : null,
    contractCompleteForSimulation: validation.isCompleteForSimulation,
    contractWarnings: warnings,
  };
}

/** Applies the firm-specific payoff function to every account in a Phase 1 scenario. */
export function evaluateJointScenarioContractualPayoffs(
  scenario: JointScenarioDefinition,
  accounts: JointAccountContractConfig[],
  firmsById: Record<string, PropFirmPreset>
): JointContractualPayoffSummary {
  const accountResults: Record<string, ContractualPayoffResult> = {};
  const configuredIds = new Set<string>();

  for (const account of accounts) {
    if (!account.accountId.trim() || configuredIds.has(account.accountId)) {
      throw new Error(`Invalid or duplicate accountId "${account.accountId}".`);
    }
    configuredIds.add(account.accountId);

    const firm = firmsById[account.firmId];
    const outcome = scenario.outcomes[account.accountId];
    if (!firm) throw new Error(`Missing firm contract "${account.firmId}".`);
    if (!outcome) throw new Error(`Scenario "${scenario.scenarioId}" is missing account "${account.accountId}".`);

    accountResults[account.accountId] = calculateContractualPayoff({
      firm,
      accountState: account.state,
      scenarioOutcome: outcome,
    });
  }

  for (const accountId of Object.keys(scenario.outcomes)) {
    if (!configuredIds.has(accountId)) {
      throw new Error(`Scenario contains unconfigured account "${accountId}".`);
    }
  }

  const results = Object.values(accountResults);
  return {
    scenarioId: scenario.scenarioId,
    accountResults,
    totalGrossPnlUsd: roundCurrency(
      results.reduce((sum, result) => sum + result.inputPnlUsd, 0)
    ),
    totalPotentialTraderPayoutUsd: roundCurrency(
      results.reduce((sum, result) => sum + result.contractualTraderPayoutUsd, 0)
    ),
    accountsPassedEvaluation: results.filter((result) => result.phasePassed).length,
    accountsContractuallyPayoutEligible: results.filter(
      (result) => result.payoutContractuallyEligible && result.payoutPermittedByScenarioStatus
    ).length,
    accountsWithZeroContractualPayout: results.filter(
      (result) => result.contractualTraderPayoutUsd === 0
    ).length,
  };
}
