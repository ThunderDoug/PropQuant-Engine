import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { getPayoutCycleTradingDays } from '../src/utils/quant/eligibility.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleAccountConfig,
  type LifecycleScenario,
} from '../src/utils/contractualLifecycleEngine.ts';

const original = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(original);
const firm = {
  ...original,
  evaluationRules: {
    ...original.evaluationRules,
    phase1TargetUsd: { ...original.evaluationRules.phase1TargetUsd, value: 100, status: 'verified' as const },
    minTradingDays: { ...original.evaluationRules.minTradingDays, value: 1, status: 'verified' as const },
    consistency: { ...original.evaluationRules.consistency, methodology: 'none' as const },
    dailyLossLimit: { ...original.evaluationRules.dailyLossLimit, methodology: 'none' as const },
    maxDrawdown: { ...original.evaluationRules.maxDrawdown, methodology: 'static' as const, amountUsd: { ...original.evaluationRules.maxDrawdown.amountUsd, value: 1000, status: 'verified' as const }, basis: 'balance' as const },
  },
  fundedRules: {
    ...original.fundedRules,
    dailyLossLimit: { ...original.fundedRules.dailyLossLimit, methodology: 'none' as const },
    maxDrawdown: { ...original.fundedRules.maxDrawdown, methodology: 'static' as const, amountUsd: { ...original.fundedRules.maxDrawdown.amountUsd, value: 1000, status: 'verified' as const }, basis: 'balance' as const },
    payoutCycleDays: { ...original.fundedRules.payoutCycleDays, value: 1, status: 'verified' as const },
    minProfitableDays: { ...original.fundedRules.minProfitableDays, value: 1, status: 'verified' as const },
    minDailyProfitUsd: { ...original.fundedRules.minDailyProfitUsd, value: 1, status: 'verified' as const },
    profitBufferUsd: { ...original.fundedRules.profitBufferUsd, value: 0, status: 'verified' as const },
    minWithdrawalUsd: { ...original.fundedRules.minWithdrawalUsd, value: 1, status: 'verified' as const },
    maxPayoutUsd: { ...original.fundedRules.maxPayoutUsd, value: 1000, status: 'verified' as const },
    maxWithdrawalPct: { ...original.fundedRules.maxWithdrawalPct, value: 100, status: 'verified' as const },
    consistency: { ...original.fundedRules.consistency, methodology: 'none' as const },
  },
};

const account: LifecycleAccountConfig = {
  accountId: 'A-1', firm, initialPhase: 'evaluation_phase_1',
};
function scenario(id: string, pnl: number, overrides: Partial<LifecycleScenario['accounts']['A-1']['path']> = {}): LifecycleScenario {
  return {
    scenarioId: id,
    accounts: {
      'A-1': {
        outcome: { grossPnlUsd: pnl, outcomeType: pnl >= 0 ? 'win' : 'loss', accountStatus: 'active', payoutStatus: 'not_eligible' },
        path: { dailyPnlUsd: pnl, sessionId: 'session-1', ...overrides },
      },
    },
  };
}

test('evaluation phase advances when target, minimum days and consistency are met', () => {
  const result = runContractualLifecycleSimulation({ accounts: [account], scenarios: [scenario('pass', 100)] });
  assert.equal(result.terminalAccounts['A-1'].phase, 'evaluation_phase_2');
  assert.equal(result.transitions[0].to, 'evaluation_phase_2');
});

test('static drawdown breach is absorbing and prevents phase progression', () => {
  const result = runContractualLifecycleSimulation({ accounts: [account], scenarios: [scenario('loss', -1000)] });
  assert.equal(result.terminalAccounts['A-1'].status, 'breached');
  assert.equal(result.terminalAccounts['A-1'].balanceUsd, 49000);
  assert.equal(result.terminalAccounts['A-1'].equityUsd, 49000);
  assert.equal(result.terminalAccounts['A-1'].cumulativeProfitUsd, -1000);
  assert.match(result.steps[0].violationReason ?? '', /max_drawdown/);
  assert.equal(result.transitions[0].to, 'breached');
});

test('session ID change resets the daily loss baseline', () => {
  const dailyLossFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: { ...firm.evaluationRules.dailyLossLimit, methodology: 'balance_based' as const, amountUsd: { ...firm.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' as const } },
    },
  };
  const result = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: dailyLossFirm }],
    scenarios: [scenario('day-1', -60), scenario('day-2', -60, { sessionId: 'session-2' })],
  });
  assert.equal(result.terminalAccounts['A-1'].status, 'active');
  assert.equal(result.steps[1].dailyLossUsedUsd, 60);
});

test('trailing EOD high-water mark ratchets the drawdown floor', () => {
  const trailingFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      maxDrawdown: { ...firm.evaluationRules.maxDrawdown, methodology: 'trailing_eod' as const, amountUsd: { ...firm.evaluationRules.maxDrawdown.amountUsd, value: 100, status: 'verified' as const }, basis: 'balance' as const },
    },
  };
  const result = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: trailingFirm }],
    scenarios: [scenario('gain', 200), scenario('giveback', -150)],
    // O dia de ganho já aprova a fase; aqui interessa só a catraca do piso.
    freshAccountPerPhase: false,
  });
  assert.equal(result.steps[0].drawdownFloorUsd, 50100);
  assert.equal(result.terminalAccounts['A-1'].status, 'breached');
});

test('realized withdrawals require a payout opportunity and reset the payout cycle', () => {
  const fundedAccount: LifecycleAccountConfig = { ...account, initialPhase: 'funded', initialBalanceUsd: 50100, initialEquityUsd: 50100, initialCumulativeProfitUsd: 100 };
  const payoutScenario: LifecycleScenario = {
    scenarioId: 'withdraw',
    accounts: {
      'A-1': {
        outcome: { grossPnlUsd: 100, outcomeType: 'win', accountStatus: 'active', payoutStatus: 'approved' },
        path: { dailyPnlUsd: 100, sessionId: 'session-1', realizedPayoutUsd: 50 },
      },
    },
  };
  const result = runContractualLifecycleSimulation({ accounts: [fundedAccount], scenarios: [payoutScenario] });
  assert.equal(result.totalRealizedPayoutUsd, 50);
  assert.equal(result.terminalAccounts['A-1'].payoutCycleElapsedDays, 0);
  // 50.100 + 100 − 50/0,9: da conta sai o valor bruto, antes do split de 90%.
  assert.ok(Math.abs(result.terminalAccounts['A-1'].balanceUsd - (50200 - 50 / 0.9)) < 1e-6);
});

test('FundingPips selected Weekly profile controls day-5 receipt and gross account debit', () => {
  const source = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'funding-pips-std-100k');
  assert.ok(source);
  // Test-only verified cap configuration isolates accounting mechanics; it is NOT a claim about FP terms.
  const weekly = {
    ...source,
    fundedRules: {
      ...source.fundedRules,
      payoutCycleProfileId: 'fp-std-weekly',
      maxPayoutUsd: { ...source.fundedRules.maxPayoutUsd, value: 10000, status: 'verified' as const },
      maxWithdrawalPct: { ...source.fundedRules.maxWithdrawalPct, value: 100, status: 'verified' as const },
    },
  };
  assert.equal(getPayoutCycleTradingDays(weekly), 5);
  const funded: LifecycleAccountConfig = {
    ...account, firm: weekly, initialPhase: 'funded', initialBalanceUsd: 100000,
    initialEquityUsd: 100000, initialCumulativeProfitUsd: 0,
  };
  const scenarios = Array.from({ length: 5 }, (_, index): LifecycleScenario => ({
    scenarioId: `weekly-${index + 1}`,
    accounts: { 'A-1': {
      outcome: { grossPnlUsd: 500, outcomeType: 'win', accountStatus: 'active', payoutStatus: index === 4 ? 'approved' : 'not_eligible' },
      path: { dailyPnlUsd: 500, sessionId: `weekly-${index + 1}`, ...(index === 4 ? { realizedPayoutUsd: 1500 } : {}) },
    } },
  }));
  const result = runContractualLifecycleSimulation({ accounts: [funded], scenarios });
  assert.equal(result.steps[3]!.realizedPayoutUsd, 0, 'no receipt before selected weekly cycle completes');
  assert.equal(result.steps[4]!.realizedPayoutUsd, 1500, '60% split yields $1,500 net from $2,500 gross');
  assert.equal(result.totalRealizedPayoutUsd, 1500);
  assert.equal(result.terminalAccounts['A-1'].balanceUsd, 100000, 'gross $2,500 is debited from $102,500');
  assert.equal(result.terminalAccounts['A-1'].equityUsd, 100000);
  assert.equal(result.terminalAccounts['A-1'].payoutCycleElapsedDays, 0);
});

test('fails closed when drawdown methodology is unknown', () => {
  const unknownFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      maxDrawdown: { ...firm.evaluationRules.maxDrawdown, methodology: 'trailing_intraday' as const, amountUsd: { ...firm.evaluationRules.maxDrawdown.amountUsd, status: 'missing' as const, value: null } },
    },
  };
  assert.throws(() => runContractualLifecycleSimulation({ accounts: [{ ...account, firm: unknownFirm }], scenarios: [scenario('x', 1)] }), /missing or invalid/);
});

test('soft daily-loss breach keeps the account alive until maxOccurrences within the window', () => {
  const softFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: {
        ...firm.evaluationRules.dailyLossLimit,
        methodology: 'balance_based' as const,
        amountUsd: { ...firm.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' as const },
        breachMode: 'soft' as const,
        softBreach: { maxOccurrences: 3, windowDays: 30 },
      },
    },
  };

  // 2 breaches dentro da janela → conta sobrevive.
  const alive = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: softFirm }],
    scenarios: [
      scenario('b1', -110, { sessionId: 's1' }),
      scenario('ok1', 50, { sessionId: 's2' }),
      scenario('b2', -110, { sessionId: 's3' }),
    ],
  });
  assert.equal(alive.terminalAccounts['A-1'].status, 'active');
  assert.equal(
    alive.steps.some((step) => (step.violationReason ?? '').includes('daily_loss')),
    false
  );

  // 3ª ocorrência dentro de 30 dias encerra a conta.
  const dead = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: softFirm }],
    scenarios: [
      scenario('b1', -110, { sessionId: 's1' }),
      scenario('ok1', 50, { sessionId: 's2' }),
      scenario('b2', -110, { sessionId: 's3' }),
      scenario('ok2', 50, { sessionId: 's4' }),
      scenario('b3', -110, { sessionId: 's5' }),
    ],
  });
  assert.equal(dead.terminalAccounts['A-1'].status, 'breached');
  assert.match(
    dead.transitions[dead.transitions.length - 1].reason,
    /Daily loss soft breach/
  );
});

test('soft daily-loss window expires: breaches older than windowDays do not accumulate', () => {
  const softFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: {
        ...firm.evaluationRules.dailyLossLimit,
        methodology: 'balance_based' as const,
        amountUsd: { ...firm.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' as const },
        breachMode: 'soft' as const,
        softBreach: { maxOccurrences: 3, windowDays: 5 },
      },
    },
  };
  const filler = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => scenario(`${prefix}-f${i}`, 0, { sessionId: `${prefix}-s${i}` }));
  const result = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: softFirm }],
    scenarios: [
      scenario('b1', -110, { sessionId: 's1' }),
      ...filler('a', 6),
      scenario('b2', -110, { sessionId: 's2' }),
      ...filler('b', 6),
      scenario('b3', -110, { sessionId: 's3' }),
    ],
  });
  // Com janela de 5 dias, b1 (dia 0) e b2 (dia 7) expiram antes de b3 (dia 14):
  // só 1 ocorrência na janela (< 3) → a conta sobrevive.
  assert.equal(result.terminalAccounts['A-1'].status, 'active');
});

test('unlimited soft breach (blue-guardian style) never terminates the account', () => {
  const blueFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: {
        ...firm.evaluationRules.dailyLossLimit,
        methodology: 'balance_based' as const,
        amountUsd: { ...firm.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' as const },
        breachMode: 'soft' as const,
        softBreach: { maxOccurrences: null, windowDays: null },
      },
    },
  };
  const result = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: blueFirm }],
    scenarios: [
      scenario('b1', -110, { sessionId: 's1' }),
      scenario('b2', -110, { sessionId: 's2' }),
      scenario('b3', -110, { sessionId: 's3' }),
    ],
  });
  assert.equal(result.terminalAccounts['A-1'].status, 'active');
});

test('hard daily-loss breach (default) still terminates on the first hit', () => {
  const hardFirm = {
    ...firm,
    evaluationRules: {
      ...firm.evaluationRules,
      dailyLossLimit: {
        ...firm.evaluationRules.dailyLossLimit,
        methodology: 'balance_based' as const,
        amountUsd: { ...firm.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' as const },
      },
    },
  };
  const result = runContractualLifecycleSimulation({
    accounts: [{ ...account, firm: hardFirm }],
    scenarios: [scenario('b1', -110, { sessionId: 's1' })],
  });
  assert.equal(result.terminalAccounts['A-1'].status, 'breached');
  assert.match(result.transitions[0].reason, /Perda diária excedeu/);
});
