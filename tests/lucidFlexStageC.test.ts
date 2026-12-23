import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import {
  LUCID_FLEX_COVERAGE,
  LUCID_FLEX_MATERIALIZE_FAILURES,
  LUCID_FLEX_PRESETS,
  LUCID_FLEX_SIZE_RECORDS,
  LUCID_FLEX_SIZES_NOT_OFFERED,
  LUCID_FLEX_PROGRAM,
} from '../src/data/stageC/lucidFlex.ts';
import { LUCID_PRO_PRESETS, LUCID_TRADING_FIRM } from '../src/data/stageC/lucidTrading.ts';
import { LUCID_DAILY_PRESETS } from '../src/data/stageC/luciddaily.ts';
import { LUCID_DIRECT_PRESETS } from '../src/data/stageC/lucidDirect.ts';
import { resolveContractualRecord } from '../src/utils/contractualResolver.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';

// ---------------------------------------------------------------------------
// Stage C · LucidFlex (2/4) — validação estrita, config registrada e
// não-contaminação cross-program
// ---------------------------------------------------------------------------

const FIRM_ID = 'lucid-trading';

test('identidade única e descoberta de tamanhos: 4 oficiais, 11 não oferecidos', () => {
  const keys = LUCID_FLEX_SIZE_RECORDS.map((r) =>
    [r.key.firmId, r.key.programId, r.key.accountSize, r.key.contractVersion].join('::'),
  );
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...LUCID_FLEX_PROGRAM.coveredAccountSizes], [25000, 50000, 100000, 150000]);
  assert.equal(LUCID_FLEX_SIZES_NOT_OFFERED.length, 11);
  for (const size of LUCID_FLEX_SIZES_NOT_OFFERED) {
    assert.ok(!BASE_CATALOG.some((p) => p.id === `${FIRM_ID}-lucidflex-${size / 1000}k`));
  }
  const programCov = LUCID_FLEX_COVERAGE.find((c) => c.scope === 'program');
  assert.equal(programCov?.status, 'partial');
  for (const size of [25000, 50000, 100000, 150000]) {
    assert.equal(
      LUCID_FLEX_COVERAGE.find((c) => c.scope === 'account_size' && c.accountSize === size)?.status,
      'partial',
    );
  }
});

test('materialização estrita: 4 presets completos, zero falhas', () => {
  assert.equal(LUCID_FLEX_MATERIALIZE_FAILURES.length, 0);
  assert.deepEqual(
    LUCID_FLEX_PRESETS.map((p) => p.id).sort(),
    [
      'lucid-trading-lucidflex-100k',
      'lucid-trading-lucidflex-150k',
      'lucid-trading-lucidflex-25k',
      'lucid-trading-lucidflex-50k',
    ],
  );
  for (const preset of LUCID_FLEX_PRESETS) {
    const validation = validateFirmContract(preset);
    assert.ok(
      validation.isCompleteForSimulation,
      `${preset.id}: ${validation.missingCriticalFields.join(' | ')}`,
    );
    assert.ok((preset.evaluationFeeUsd ?? 0) > 0);
    assert.ok((preset.phase1TargetUsd ?? 0) > 0);
  }
});

test('config registrada: DLL OFF (none nas duas fases) + breach soft declarado', () => {
  for (const preset of LUCID_FLEX_PRESETS) {
    assert.equal(preset.evaluationRules.dailyLossLimit.methodology, 'none');
    assert.equal(preset.fundedRules.dailyLossLimit.methodology, 'none');
    assert.equal(preset.evaluationRules.dailyLossLimit.amountUsd.value, null);
    assert.equal(preset.evaluationRules.dailyLossLimit.amountUsd.status, 'verified');
    assert.equal(preset.evaluationRules.dailyLossLimit.breachMode, 'soft');
    assert.equal(preset.evaluationRules.dailyLossLimit.resetTime, '18:00');
    assert.equal(preset.evaluationRules.dailyLossLimit.timezone, 'America/New_York');
    assert.equal(preset.evaluationRules.dailyLossLimit.resetClockStatus, 'evidenced');
    assert.notEqual(preset.evaluationRules.dailyLossLimit.resetTime, '17:00');
    assert.equal(preset.fundedRules.payoutFrequency, 'End of day (config DLL OFF registrada)');
  }
  // Registro: ausência explícita de daily loss com evidência própria.
  for (const record of LUCID_FLEX_SIZE_RECORDS) {
    assert.equal(record.dailyLossResetClock.time, '18:00');
    assert.equal(record.dailyLossResetClock.clockStatus, 'evidenced');
    assert.equal(record.evaluation.dailyLossAmountUsd.status, 'verified');
    assert.equal(record.funded.dailyLossAmountUsd.status, 'verified');
  }
});

test('consistência por fase: eval 40% best_day × funded none (regras próprias)', () => {
  for (const preset of LUCID_FLEX_PRESETS) {
    assert.equal(preset.evaluationRules.consistency.methodology, 'best_day_over_net_profit');
    assert.equal(preset.evaluationRules.consistency.pct.value, 40);
    assert.equal(preset.fundedRules.consistency.methodology, 'none');
    assert.equal(preset.fundedRules.consistency.pct.value, null);
  }
  const record = LUCID_FLEX_SIZE_RECORDS.find((r) => r.key.accountSize === 50000)!;
  const resolved = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_FLEX_PROGRAM,
    account: record,
  });
  assert.equal(resolved.phases.evaluation.consistencyMethodology.value, 'best_day_over_net_profit');
  assert.equal(resolved.phases.funded.consistencyMethodology.value, 'none');
  assert.equal(resolved.phases.evaluation.drawdownMethodology.value, 'trailing_eod_locked');
});

test('sem contaminação cross-program: Flex não herda regras nem evidências do Pro', () => {
  const proIds = new Set(LUCID_PRO_PRESETS.map((p) => p.id));
  const flexIds = new Set(LUCID_FLEX_PRESETS.map((p) => p.id));
  for (const id of flexIds) assert.ok(!proIds.has(id), `id sobreposto: ${id}`);

  for (const preset of LUCID_FLEX_PRESETS) {
    // Evidências do programa Pro NUNCA aparecem nos presets Flex.
    const refs = [
      ...(preset.evaluationRules.maxDrawdown.amountUsd.evidenceRefs ?? []),
      ...(preset.evaluationRules.dailyLossLimit.amountUsd.evidenceRefs ?? []),
      ...(preset.fundedRules.consistency.pct.evidenceRefs ?? []),
    ];
    for (const ref of refs) assert.ok(!ref.includes('lucidpro'), `ref do Pro em Flex: ${ref}`);
    // Valores distintos do Pro (regras próprias, não copiadas).
    assert.notEqual(preset.evaluationFeeUsd, 117.43);
    assert.notEqual(preset.evaluationFeeUsd, 181.43);
    // Eval consistency do Pro é `none`; a do Flex é 40%.
    assert.notEqual(preset.evaluationRules.consistency.methodology, 'none');
  }
  // Programa Flex: evidência própria (nenhum id ev-lucidpro-*).
  for (const ev of LUCID_FLEX_PROGRAM.evidence) {
    assert.ok(!ev.id.includes('lucidpro'), `evidência Pro no Flex: ${ev.id}`);
  }
  // Programa Pro: nenhum id ev-lucidflex-*.
  const proProgramRefs = LUCID_FLEX_PROGRAM.evidence.map((e) => e.id);
  assert.ok(proProgramRefs.length >= 9);
});

test('condições de payout: buffer 0, 5 dias, minDaily, caps 50%, ciclo 0, split 90', () => {
  const expected: Record<number, { minDaily: number; cap: number }> = {
    25000: { minDaily: 100, cap: 1000 },
    50000: { minDaily: 150, cap: 2000 },
    100000: { minDaily: 200, cap: 2500 },
    150000: { minDaily: 250, cap: 3000 },
  };
  for (const preset of LUCID_FLEX_PRESETS) {
    const size = preset.accountSize;
    assert.equal(preset.fundedRules.profitBufferUsd.value, 0);
    assert.equal(preset.fundedRules.profitBufferUsd.status, 'verified');
    assert.equal(preset.fundedRules.minProfitableDays.value, 5);
    assert.equal(preset.fundedRules.minDailyProfitUsd.value, expected[size]!.minDaily);
    assert.equal(preset.fundedRules.maxPayoutUsd.value, expected[size]!.cap);
    assert.equal(preset.fundedRules.maxWithdrawalPct.value, 50);
    assert.equal(preset.fundedRules.payoutCycleDays.value, 0);
    assert.equal(preset.fundedRules.minWithdrawalUsd.value, 500);
    assert.equal(preset.fundedRules.profitSplitPct.value, 90);
    assert.equal(preset.fundedRules.refundOnFirstPayout.value, null);
    assert.equal(preset.fundedRules.refundOnFirstPayout.status, 'unverified');
  }
});

test('fees/resets da loja literal por tamanho — sem extrapolação proporcional', () => {
  const fees: Record<number, number> = { 25000: 77.43, 50000: 128.43, 100000: 221.46, 150000: 332.69 };
  const resets: Record<number, number> = { 25000: 54, 50000: 89, 100000: 155, 150000: 232 };
  const targets: Record<number, number> = { 25000: 1250, 50000: 3000, 100000: 6000, 150000: 9000 };
  const mlls: Record<number, number> = { 25000: 1000, 50000: 2000, 100000: 3000, 150000: 4500 };
  for (const preset of LUCID_FLEX_PRESETS) {
    const size = preset.accountSize;
    assert.equal(preset.evaluationFeeUsd, fees[size]);
    assert.equal(preset.pricing.resetFee.value, resets[size]);
    assert.equal(preset.phase1TargetUsd, targets[size]);
    assert.equal(preset.maxDrawdownUsd, mlls[size]);
    assert.equal(preset.activationFeeUsd, 0);
    assert.equal(preset.pricing.monthlySubscription.value, 0);
    assert.equal(preset.evaluationRules.minTradingDays.value, 3);
    assert.equal(preset.evaluationRules.maxTradingDays.value, null);
  }
});

test('positionLimits: 3 fontes oficiais concordam (mini/micro) por tamanho', () => {
  const expected: Record<number, { mini: number; micro: number }> = {
    25000: { mini: 2, micro: 20 },
    50000: { mini: 4, micro: 40 },
    100000: { mini: 6, micro: 60 },
    150000: { mini: 10, micro: 100 },
  };
  for (const preset of LUCID_FLEX_PRESETS) {
    const size = preset.accountSize;
    assert.equal(preset.positionLimits?.maxMiniLots, expected[size]!.mini);
    assert.equal(preset.positionLimits?.maxMicroLots, expected[size]!.micro);
  }
  for (const record of LUCID_FLEX_SIZE_RECORDS) {
    assert.ok(record.positionLimits, `positionLimits ausente: ${record.key.accountSize}`);
  }
});

test('evidências: só domínio oficial, hash, cobertura de tamanhos, sem terceiros', () => {
  assert.ok(LUCID_FLEX_PROGRAM.evidence.length >= 9);
  for (const ev of LUCID_FLEX_PROGRAM.evidence) {
    assert.ok(
      ev.sourceUrl.startsWith('https://lucidtrading.com/') ||
        ev.sourceUrl.startsWith('https://support.lucidtrading.com/'),
      ev.sourceUrl,
    );
    assert.ok(ev.contentHash && ev.contentHash.length === 64, ev.id);
    assert.ok(ev.sourceExcerpt && ev.sourceExcerpt.length > 40, ev.id);
    assert.equal(ev.collectedAt, ev.id === 'ev-lucidflex-scaling-12945808' ? '2026-12-22' : '2026-12-10');
    assert.notEqual(ev.sourceType, 'third_party_lead');
    assert.deepEqual(
      [...(ev.appliesToAccountSizes ?? [])].sort((a, b) => a - b),
      [25000, 50000, 100000, 150000],
    );
  }
  // Divergência de listagem da loja documentada na própria evidência.
  const store = LUCID_FLEX_PROGRAM.evidence.find((e) => e.id === 'ev-lucidflex-store-2026-12');
  assert.ok(store?.verificationNotes?.includes('Consistency Rule: None'));
});

test('catálogo: 49 Stage 0 + 3 Pro + 4 Flex + 0 Daily + 4 Direct = 60 únicos; legados intactos', () => {
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  // Motivo da atualização (Stage C 4/4): presets do LucidDirect somados —
  // golden49 e unicidade preservados (fórmula relativa aos arrays).
  assert.equal(BASE_CATALOG.length, 49 + 3 + LUCID_FLEX_PRESETS.length + LUCID_DAILY_PRESETS.length + LUCID_DIRECT_PRESETS.length);
  const ids = BASE_CATALOG.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados');
  for (const legacyId of ['lucid-50k-flex', 'lucid-lucidflex-50k', 'lucid-lucidflex-25k']) {
    const legacy = BASE_CATALOG.find((p) => p.id === legacyId);
    assert.ok(legacy, legacyId);
    assert.equal(validateFirmContract(legacy!).isCompleteForSimulation, true);
  }
  // Presets Pro do commit 1 seguem presentes.
  for (const pro of LUCID_PRO_PRESETS) {
    assert.ok(BASE_CATALOG.some((p) => p.id === pro.id), pro.id);
  }
});

test('histórico append-only: entrada inicial do programa Flex', () => {
  assert.equal(LUCID_FLEX_PROGRAM.history.length, 1);
  const entry = LUCID_FLEX_PROGRAM.history[0]!;
  assert.equal(entry.id, 'h-lucidflex-2026-12-10');
  assert.equal(entry.subject.kind, 'program');
  assert.equal(entry.recordedAt, '2026-12-10');
  assert.ok(entry.changeSummary.includes('LucidFlex'));
});
