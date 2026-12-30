import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { runContractualLifecycleSimulation } from '../src/utils/contractualLifecycleEngine.ts';
import { runPathDependentPortfolioMonteCarlo } from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import { evaluatePayoutEligibility, getPayoutCycleTradingDays } from '../src/utils/quant/eligibility.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

const source = DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'funding-pips-std-100k')!;
function configured(profileId: string | undefined, cap: number | null = 10_000): PropFirmPreset {
  return {
    ...source,
    fundedRules: {
      ...source.fundedRules,
      payoutCycleProfileId: profileId,
      maxPayoutUsd: { ...source.fundedRules.maxPayoutUsd, value: cap, status: cap === null ? 'unverified' : 'verified' },
      maxWithdrawalPct: { ...source.fundedRules.maxWithdrawalPct, value: 100, status: 'verified' },
      dailyLossLimit: { ...source.fundedRules.dailyLossLimit, methodology: 'none' },
      maxDrawdown: { ...source.fundedRules.maxDrawdown, methodology: 'static', amountUsd: { ...source.fundedRules.maxDrawdown.amountUsd, value: 20_000, status: 'verified' }, basis: 'balance' },
      profitBufferUsd: { ...source.fundedRules.profitBufferUsd, value: 0, status: 'verified' },
      minProfitableDays: { ...source.fundedRules.minProfitableDays, value: 0, status: 'verified' },
      minDailyProfitUsd: { ...source.fundedRules.minDailyProfitUsd, value: 0, status: 'verified' },
      minWithdrawalUsd: { ...source.fundedRules.minWithdrawalUsd, value: 1, status: 'verified' },
      consistency: { ...source.fundedRules.consistency, methodology: 'none' },
    },
  } as PropFirmPreset;
}

function compareSinglePayout(profileId: string, elapsedBeforeToday: number, payoutNet: number, expectedGrossDebit: number, capUsd = 10_000) {
  const firm = configured(profileId, capUsd);
  const priorDays = Array.from({ length: elapsedBeforeToday }, () => 500);
  const opening = firm.accountSize + elapsedBeforeToday * 500;
  const lifecycle = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'FP', firm, initialPhase: 'funded', initialBalanceUsd: opening, initialEquityUsd: opening, initialCumulativeProfitUsd: elapsedBeforeToday * 500, initialPayoutCycleElapsedDays: elapsedBeforeToday, initialPriorDailyPnlUsd: priorDays, initialPriorTradingDays: elapsedBeforeToday }],
    scenarios: [{ scenarioId: 'maturity-day', accounts: { FP: { outcome: { grossPnlUsd: 500, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'approved' }, path: { dailyPnlUsd: 500, sessionId: 'd', realizedPayoutUsd: payoutNet } } } }],
  });
  const monteCarlo = runPathDependentPortfolioMonteCarlo({
    accounts: [{ accountId: 'FP', firm, initialPhase: 'funded', initialBalanceUsd: opening, initialEquityUsd: opening, initialCumulativeProfitUsd: elapsedBeforeToday * 500, initialPayoutCycleElapsedDays: elapsedBeforeToday, initialPriorDailyPnlUsd: priorDays, initialPriorTradingDays: elapsedBeforeToday, hedgeRatio: 1 }],
    scenarios: [{ scenarioId: 'maturity-day', probability: 1, marketEvent: 'deterministic', outcomes: { FP: { grossPnlUsd: 500, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'approved' } }, accountPaths: { FP: { sessionId: 'd', sessionIdByPeriod: ['d'], realizedPayoutUsd: payoutNet } } }],
    iterations: 1, horizonPeriods: 1, seed: 7, availableCashUsd: 10, samplePathCount: 1,
  });
  assert.equal(lifecycle.totalRealizedPayoutUsd, payoutNet);
  assert.equal(monteCarlo.expectedRealizedPayoutUsd, payoutNet);
  assert.equal(lifecycle.terminalAccounts.FP.balanceUsd, opening + 500 - expectedGrossDebit);
  assert.equal(monteCarlo.samplePaths[0].terminalAccountEquityUsd.FP, opening + 500 - expectedGrossDebit);
  assert.equal(monteCarlo.endingCashBalanceMeanUsd, 10 + payoutNet);
  return { lifecycle, monteCarlo };
}

test('deterministic payout parity: selected Weekly profile sets 5-session timing and 60% split', () => {
  assert.equal(getPayoutCycleTradingDays(configured('fp-std-weekly')), 5);
  const { lifecycle, monteCarlo } = compareSinglePayout('fp-std-weekly', 4, 1500, 2500);
  assert.equal(lifecycle.steps[0].realizedPayoutUsd, monteCarlo.expectedRealizedPayoutUsd);
});

test('deterministic payout parity: selected Bi-Weekly profile sets 10-session timing and 80% split', () => {
  assert.equal(getPayoutCycleTradingDays(configured('fp-std-bi-weekly')), 10);
  const { lifecycle, monteCarlo } = compareSinglePayout('fp-std-bi-weekly', 9, 4000, 5000);
  assert.equal(lifecycle.steps[0].realizedPayoutUsd, monteCarlo.expectedRealizedPayoutUsd);
});

test('deterministic payout parity: explicit verified payout cap limits gross debit and net receipt', () => {
  const { lifecycle, monteCarlo } = compareSinglePayout('fp-std-weekly', 4, 1200, 2000, 2000);
  assert.equal(lifecycle.steps[0].realizedPayoutUsd, 1200);
  assert.equal(monteCarlo.expectedRealizedPayoutUsd, 1200);
  assert.equal(monteCarlo.samplePaths[0].terminalAccountEquityUsd.FP, 100500, 'opening 102,000 + 500 P&L − 2,000 gross debit');
  assert.equal(monteCarlo.endingCashBalanceMeanUsd, 1210);
});

test('terminated account has no eligible receipt in either deterministic execution path', () => {
  const firm = configured('fp-std-weekly');
  const opening = firm.accountSize + 2000;
  const lifecycle = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'FP', firm, initialPhase: 'funded', initialBalanceUsd: opening, initialEquityUsd: opening, initialCumulativeProfitUsd: 2000, initialPayoutCycleElapsedDays: 4, initialPriorDailyPnlUsd: [500, 500, 500, 500], initialPriorTradingDays: 4 }],
    scenarios: [{ scenarioId: 'terminated-before-receipt', accounts: { FP: { outcome: { grossPnlUsd: 500, outcomeType: 'win', accountStatus: 'terminated', payoutStatus: 'approved' }, path: { dailyPnlUsd: 500, sessionId: 'd' } } } }],
  });
  const monteCarlo = runPathDependentPortfolioMonteCarlo({
    accounts: [{ accountId: 'FP', firm, initialPhase: 'funded', initialBalanceUsd: opening, initialEquityUsd: opening, initialCumulativeProfitUsd: 2000, initialPayoutCycleElapsedDays: 4, initialPriorDailyPnlUsd: [500, 500, 500, 500], initialPriorTradingDays: 4, hedgeRatio: 1 }],
    scenarios: [{ scenarioId: 'terminated-before-receipt', probability: 1, marketEvent: 'terminated', outcomes: { FP: { grossPnlUsd: 500, outcomeType: 'win', accountStatus: 'terminated', payoutStatus: 'approved' } }, accountPaths: { FP: { sessionId: 'd', sessionIdByPeriod: ['d'] } } }],
    iterations: 1, horizonPeriods: 1, seed: 7, availableCashUsd: 10, samplePathCount: 1,
  });
  assert.equal(lifecycle.totalRealizedPayoutUsd, 0);
  assert.equal(lifecycle.terminalAccounts.FP.status, 'terminated');
  assert.equal(monteCarlo.expectedRealizedPayoutUsd, 0);
  assert.equal(monteCarlo.endingCashBalanceMeanUsd, 10);
  assert.equal(monteCarlo.samplePaths[0].terminalAccountStatus.FP, 'terminated');
});

test('unknown FundingPips cap blocks eligibility; missing or invalid profile fails closed', () => {
  const noCap = configured('fp-std-weekly', null);
  const steps = Array.from({ length: 10 }, () => ({ netMesaPnlUsd: 500 }));
  const unknownCap = evaluatePayoutEligibility(noCap.accountSize + 5000, steps, noCap);
  assert.equal(unknownCap.isEligible, false);
  assert.match(unknownCap.blockedReasons.join(' '), /reward cap is unpublished\/unknown/);
  for (const profileId of [undefined, 'not-a-profile']) {
    const selected = configured(profileId);
    const result = evaluatePayoutEligibility(selected.accountSize + 5000, steps, selected);
    assert.equal(result.isEligible, false);
    assert.match(result.blockedReasons.join(' '), /profile selection|Unknown FundingPips/);
  }
});

