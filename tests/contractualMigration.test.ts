import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_PROP_FIRMS_2026, PROP_FIRM_CATALOGUE_AUDIT } from '../src/data/propFirms2026.ts';
import {
  auditPropFirmCatalogue,
  migratePropFirmCatalogue,
  migratePropFirmPresetProvenance,
  normalizePropFirmPreset,
} from '../src/utils/contractual.ts';

describe('Phase 12B catalogue provenance migration', () => {
  it('downgrades unsupported verified claims without changing their values', () => {
    const lucid = structuredClone(DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'lucid-50k-flex'));
    assert.ok(lucid);
    lucid.verificationStatus = 'verified';
    lucid.pricing.evaluationFee.status = 'verified';
    lucid.pricing.evaluationFee.value = 98;
    lucid.pricing.evaluationFee.sourceUrl = 'https://example.com/program-home';
    const migrated = migratePropFirmPresetProvenance(lucid);
    assert.equal(migrated.verificationStatus, 'unverified');
    assert.equal(migrated.pricing.evaluationFee.status, 'unverified');
    assert.equal(migrated.pricing.evaluationFee.value, 98);
    assert.equal(migrated.pricing.evaluationFee.sourceUrl, 'https://example.com/program-home');
  });

  it('marks null meaning as unknown rather than assuming no limit', () => {
    const firm = structuredClone(DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'funding-pips-std-100k'));
    assert.ok(firm);
    const migrated = migratePropFirmPresetProvenance(firm);
    assert.equal(migrated.fundedRules.maxPayoutUsd.value, null);
    assert.equal(migrated.fundedRules.maxPayoutUsd.nullMeaning, 'unknown');
  });

  it('creates unverified composite provenance for rules without rule-level evidence', () => {
    const migrated = migratePropFirmPresetProvenance(structuredClone(DEFAULT_PROP_FIRMS_2026[0]));
    assert.equal(migrated.evaluationRules.dailyLossLimit.provenance?.status, 'unverified');
    assert.deepEqual(migrated.evaluationRules.dailyLossLimit.provenance?.evidence, []);
    assert.equal(migrated.evaluationRules.maxDrawdown.provenance?.status, 'unverified');
    assert.equal(migrated.fundedRules.consistency.provenance?.status, 'unverified');
    assert.equal(migrated.evaluationRules.permittedStrategiesProvenance?.status, 'unverified');
    assert.equal(migrated.evaluationRules.newsTradingRestrictionProvenance?.status, 'unverified');
    assert.equal(migrated.evaluationRules.weekendHoldingRestrictionProvenance?.status, 'unverified');
    assert.equal(migrated.fundedRules.payoutFrequencyProvenance?.status, 'unverified');
  });

  it('preserves statuses with existing valid rule-level evidence and never promotes others', () => {
    const firm = structuredClone(DEFAULT_PROP_FIRMS_2026[0]);
    const evidence = [{
      id: 'ev-1',
      sourceUrl: 'https://example.com/rules',
      sourceTitle: 'Official rules',
      provision: 'Profit split',
      excerpt: 'The split is 90%.',
      accessedAt: '2026-12-10',
      effectiveFrom: '2026-11-01',
      contractVersion: '2026.11',
    }];
    firm.pricing.evaluationFee.evidence = evidence;
    firm.pricing.evaluationFee.status = 'verified';
    firm.evaluationRules.phase1TargetUsd.status = 'user_assumed';
    const migrated = migratePropFirmPresetProvenance(firm);
    assert.equal(migrated.pricing.evaluationFee.status, 'verified');
    const malformedEvidenceFirm = structuredClone(firm);
    malformedEvidenceFirm.pricing.evaluationFee.evidence = [{
      ...evidence[0],
      sourceUrl: 'not-a-url',
      accessedAt: '2026-02-31',
    }];
    assert.equal(
      migratePropFirmPresetProvenance(malformedEvidenceFirm).pricing.evaluationFee.status,
      'unverified'
    );
    firm.fundedRules.maxPayoutUsd.status = 'verified';
    firm.fundedRules.maxPayoutUsd.value = null;
    firm.fundedRules.maxPayoutUsd.evidence = evidence;
    firm.fundedRules.maxPayoutUsd.nullMeaning = 'unknown';
    const nullEvidenceMigrated = migratePropFirmPresetProvenance(firm);
    assert.equal(nullEvidenceMigrated.fundedRules.maxPayoutUsd.status, 'unverified');
    assert.equal(migrated.evaluationRules.phase1TargetUsd.status, 'user_assumed');
    assert.equal(migrated.verificationStatus, 'unverified');
  });

  it('applies provenance migration to already-structured persisted presets', () => {
    const structured = structuredClone(DEFAULT_PROP_FIRMS_2026[0]);
    structured.verificationStatus = 'verified';
    structured.pricing.evaluationFee.status = 'verified';
    const normalized = normalizePropFirmPreset(structured);
    assert.equal(normalized.verificationStatus, 'unverified');
    assert.equal(normalized.pricing.evaluationFee.status, 'unverified');
    assert.equal(normalized.pricing.evaluationFee.value, structured.pricing.evaluationFee.value);
  });

  it('is idempotent and does not mutate the input', () => {
    const original = structuredClone(DEFAULT_PROP_FIRMS_2026[0]);
    const snapshot = structuredClone(original);
    const once = migratePropFirmPresetProvenance(original);
    const twice = migratePropFirmPresetProvenance(once);
    assert.deepEqual(original, snapshot);
    assert.deepEqual(twice, once);
  });

  it('audits every contractual value and reports unsupported verified claims', () => {
    const rawReport = PROP_FIRM_CATALOGUE_AUDIT;
    const migratedReport = auditPropFirmCatalogue(DEFAULT_PROP_FIRMS_2026);
    assert.equal(rawReport.presetCount, 49);
    assert.ok(rawReport.contractualValueCount > 0);
    assert.equal(rawReport.unsupportedVerifiedValueCount, 982);
    assert.equal(rawReport.unsupportedCompositeRuleCount, 490);
    assert.equal(rawReport.nullWithoutMeaningCount, 266);
    assert.equal(rawReport.findingCount, 1738);
    assert.equal(rawReport.findings.length, 50);
    assert.equal(migratedReport.unsupportedVerifiedValueCount, 0);
    assert.equal(migratedReport.unsupportedCompositeRuleCount, 490);
    assert.equal(migratedReport.findingCount, 490);
    assert.equal(migratedReport.nullWithoutMeaningCount, 0);
    assert.equal(migratedReport.nullUnknownMeaningCount, 266);
    assert.ok(rawReport.findings.some((finding) => finding.includes('lucid-50k-flex')));
  });

  it('migrates the full catalogue without changing contractual numeric values', () => {
    const migrated = migratePropFirmCatalogue(DEFAULT_PROP_FIRMS_2026);
    assert.equal(migrated.length, DEFAULT_PROP_FIRMS_2026.length);
    for (let index = 0; index < migrated.length; index += 1) {
      assert.equal(migrated[index].id, DEFAULT_PROP_FIRMS_2026[index].id);
      assert.deepEqual(
        [
          migrated[index].pricing.evaluationFee.value,
          migrated[index].pricing.activationFee.value,
          migrated[index].pricing.resetFee.value,
          migrated[index].pricing.monthlySubscription.value,
          migrated[index].evaluationRules.phase1TargetUsd.value,
          migrated[index].evaluationRules.phase2TargetUsd.value,
          migrated[index].evaluationRules.dailyLossLimit.amountUsd.value,
          migrated[index].evaluationRules.maxDrawdown.amountUsd.value,
          migrated[index].evaluationRules.minTradingDays.value,
          migrated[index].evaluationRules.maxTradingDays.value,
          migrated[index].evaluationRules.consistency.pct.value,
          migrated[index].fundedRules.dailyLossLimit.amountUsd.value,
          migrated[index].fundedRules.maxDrawdown.amountUsd.value,
          migrated[index].fundedRules.consistency.pct.value,
          migrated[index].fundedRules.profitBufferUsd.value,
          migrated[index].fundedRules.minProfitableDays.value,
          migrated[index].fundedRules.minDailyProfitUsd.value,
          migrated[index].fundedRules.minWithdrawalUsd.value,
          migrated[index].fundedRules.maxPayoutUsd.value,
          migrated[index].fundedRules.maxWithdrawalPct.value,
          migrated[index].fundedRules.payoutCycleDays.value,
          migrated[index].fundedRules.profitSplitPct.value,
          migrated[index].fundedRules.refundOnFirstPayout.value,
        ],
        [
          DEFAULT_PROP_FIRMS_2026[index].pricing.evaluationFee.value,
          DEFAULT_PROP_FIRMS_2026[index].pricing.activationFee.value,
          DEFAULT_PROP_FIRMS_2026[index].pricing.resetFee.value,
          DEFAULT_PROP_FIRMS_2026[index].pricing.monthlySubscription.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.phase1TargetUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.phase2TargetUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.dailyLossLimit.amountUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.maxDrawdown.amountUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.minTradingDays.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.maxTradingDays.value,
          DEFAULT_PROP_FIRMS_2026[index].evaluationRules.consistency.pct.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.dailyLossLimit.amountUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.maxDrawdown.amountUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.consistency.pct.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.profitBufferUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.minProfitableDays.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.minDailyProfitUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.minWithdrawalUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.maxPayoutUsd.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.maxWithdrawalPct.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.payoutCycleDays.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.profitSplitPct.value,
          DEFAULT_PROP_FIRMS_2026[index].fundedRules.refundOnFirstPayout.value,
        ]
      );
      assert.notEqual(migrated[index].verificationStatus, 'verified');
    }
  });
});
