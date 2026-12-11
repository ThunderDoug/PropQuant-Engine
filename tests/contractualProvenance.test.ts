import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFirmPreset,
  makeDailyLossRule,
  makeDrawdownRule,
  makeMissing,
  makeUserAssumed,
  makeVerified,
} from '../src/utils/contractual.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ContractEvidence, ContractualRuleProvenance } from '../src/types/quant.ts';

const evidence: ContractEvidence = {
  id: 'ftmo-daily-loss-2026',
  sourceUrl: 'https://example.com/terms',
  sourceTitle: 'Trading objectives',
  provision: 'Daily loss limit',
  excerpt: 'The daily loss limit is 5% of initial balance.',
  accessedAt: '2026-12-11',
  effectiveFrom: '2026-01-01',
  effectiveTo: '2026-12-31',
  contractVersion: '2026.1',
};

describe('Phase 12A contractual provenance data model', () => {
  it('keeps applicability and evidence-access dates independent', () => {
    const value = makeVerified(5000, '2026-01-01', '5% daily loss', undefined, {
      lastVerifiedDate: '2026-12-11',
      evidence: [evidence],
    });

    assert.equal(value.effectiveDate, '2026-01-01');
    assert.equal(value.lastVerifiedDate, '2026-12-11');
    assert.deepEqual(value.evidence, [evidence]);
    assert.equal(makeVerified(100, '2026-01-01').lastVerifiedDate, undefined);
    assert.equal(makeDailyLossRule(500, 'balance_based').amountUsd.lastVerifiedDate, undefined);
    assert.equal(makeDrawdownRule(1000, 'static').amountUsd.lastVerifiedDate, undefined);
  });

  it('preserves explicit null semantics without inferring no-limit from null', () => {
    const noLimit = makeVerified(null, '2026-01-01', 'No payout cap', undefined, {
      nullMeaning: 'no_limit',
      evidence: [evidence],
      lastVerifiedDate: '2026-12-11',
    });
    const unknown = makeMissing('Not yet confirmed', '2026-01-01');

    assert.equal(noLimit.value, null);
    assert.equal(noLimit.nullMeaning, 'no_limit');
    assert.equal(unknown.nullMeaning, undefined);
    assert.equal(makeUserAssumed(null, 'Unknown cap', '2026-01-01', {
      nullMeaning: 'unknown',
    }).nullMeaning, 'unknown');
  });

  it('supports rule-level evidence for composite mechanics separately from the amount', () => {
    const provenance: ContractualRuleProvenance = {
      status: 'verified',
      evidence: [evidence],
      effectiveFrom: '2026-01-01',
      lastVerifiedDate: '2026-12-11',
    };
    const dailyLoss = makeDailyLossRule(5000, 'equity_based', 'verified', '17:00', 'America/New_York', '2026-01-01', undefined, {
      amount: { evidence: [evidence], lastVerifiedDate: '2026-12-11' },
      provenance,
    });
    const drawdown = makeDrawdownRule(10000, 'trailing_eod', 'balance', 100, 'verified', '2026-01-01', undefined, {
      provenance,
    });

    assert.deepEqual(dailyLoss.amountUsd.evidence, [evidence]);
    assert.equal(dailyLoss.provenance?.effectiveFrom, '2026-01-01');
    assert.deepEqual(drawdown.provenance?.evidence, [evidence]);
  });

  it('does not synthesize a program verification date or verified status in builders', () => {
    const source = DEFAULT_PROP_FIRMS_2026[0];
    const rebuilt = buildFirmPreset({
      ...source,
      verificationStatus: undefined,
      lastVerificationDate: undefined,
    });

    assert.equal(rebuilt.lastVerificationDate, undefined);
    assert.equal(rebuilt.verificationStatus, 'unverified');
  });

  it('retains the legacy sourceUrl field for old persisted values', () => {
    const value = makeVerified(100, '2026-01-01', undefined, 'https://example.com/legacy');
    assert.equal(value.sourceUrl, 'https://example.com/legacy');
    assert.equal(value.evidence, undefined);
  });
});
