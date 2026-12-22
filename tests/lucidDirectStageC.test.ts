/**
 * Stage C · Lucid Trading — LucidDirect (4/4): conta Instant sem avaliação,
 * evidências próprias, materialização estrita e ANTI-CONTAMINAÇÃO
 * cross-program (nada herdado de Pro/Flex/Daily).
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  LUCID_DIRECT_PROGRAM,
  LUCID_DIRECT_SIZE_RECORDS,
  LUCID_DIRECT_PRESETS,
  LUCID_DIRECT_MATERIALIZE_FAILURES,
  LUCID_DIRECT_COVERAGE,
  LUCID_DIRECT_SIZES_NOT_OFFERED,
} from '../src/data/stageC/lucidDirect';
import { LUCID_PRO_PRESETS, LUCID_TRADING_FIRM } from '../src/data/stageC/lucidTrading';
import { LUCID_FLEX_PRESETS } from '../src/data/stageC/lucidFlex';
import { LUCID_DAILY_PRESETS, LUCID_DAILY_SIZE_RECORDS, LUCID_DAILY_PROGRAM } from '../src/data/stageC/luciddaily';
import { BASE_CATALOG } from '../src/data/catalogBase';
import {
  ACCOUNT_SIZE_CONTRACT_RECORDS,
  PROP_FIRM_PROGRAMS,
  CONTRACTUAL_COVERAGE,
} from '../src/data/propFirmPrograms';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { resolveContractualRecord } from '../src/utils/contractualResolver';
import { validateFirmContract } from '../src/utils/contractual';

const DIRECT_IDS = [
  'lucid-trading-luciddirect-25k',
  'lucid-trading-luciddirect-50k',
  'lucid-trading-luciddirect-100k',
  'lucid-trading-luciddirect-150k',
];

test('LucidDirect cobre os4 tamanhos oficiais como conta Instant (sem avaliação)', () => {
  assert.deepEqual([...LUCID_DIRECT_PROGRAM.coveredAccountSizes], [25000, 50000, 100000, 150000]);
  assert.equal(LUCID_DIRECT_SIZE_RECORDS.length, 4);
  assert.equal(LUCID_DIRECT_SIZES_NOT_OFFERED.length, 11);
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    assert.equal(rec.key.programId, 'luciddirect');
    assert.equal(rec.key.contractVersion, '2026.11');
    assert.equal(rec.evaluationType, 'Instant');
    assert.equal(rec.verificationStatus, 'verified');
    assert.equal(rec.viability, 'Moderada');
    assert.equal(rec.model, `LucidDirect ${rec.key.accountSize / 1000}K (2026.11)`);
  }
});

test('materialização estrita:4 presets,0 falhas, BASE = 60 únicos', () => {
  assert.equal(LUCID_DIRECT_PRESETS.length, 4);
  assert.equal(LUCID_DIRECT_MATERIALIZE_FAILURES.length, 0);
  const ids = BASE_CATALOG.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados');
  assert.equal(
    BASE_CATALOG.length,
    49 + LUCID_PRO_PRESETS.length + LUCID_FLEX_PRESETS.length + LUCID_DAILY_PRESETS.length + LUCID_DIRECT_PRESETS.length,
  );
  for (const id of DIRECT_IDS) assert.ok(ids.includes(id));
  // Golden Stage 0 intacto.
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  for (const p of DEFAULT_PROP_FIRMS_2026) assert.ok(ids.includes(p.id));
  // Programas registrados:4.
  assert.deepEqual(PROP_FIRM_PROGRAMS.map((p) => p.programId), ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect', 'funding-pips-std', 'funding-pips-pro']); // +2 FP (reconciliação)
  // Daily continua com0 presets (conflito preservado — não resolvido aqui).
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  assert.ok(CONTRACTUAL_COVERAGE.filter((c) => c.programId === 'luciddirect').length === 5);
  assert.ok(ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'luciddirect').length === 4);
});

test('fees/resets próprios do Direct:329/515/700/836 (nada herdado)', () => {
  const expected = [329, 515, 700, 836];
  LUCID_DIRECT_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.pricing.evaluationFee.value, expected[i]);
    assert.equal(rec.pricing.evaluationFee.status, 'verified');
    assert.deepEqual(rec.pricing.evaluationFee.evidenceRefs, ['ev-luciddirect-store-2026-12']);
    assert.equal(rec.pricing.activationFee.value, 0);
    assert.equal(rec.pricing.monthlySubscription.value, 0);
    // Sem produto de reset na store (conta funded-only) — missing explícito.
    assert.equal(rec.pricing.resetFee.value, null);
    assert.equal(rec.pricing.resetFee.status, 'missing');
    // Anti-contaminação: fees distintos de Pro/Flex/Daily.
    assert.notEqual(rec.pricing.evaluationFee.value, LUCID_PRO_PRESETS[0]!.pricing.evaluationFee.value);
    assert.notEqual(rec.pricing.evaluationFee.value, LUCID_FLEX_PRESETS[0]!.pricing.evaluationFee.value);
    assert.notEqual(rec.pricing.evaluationFee.value, LUCID_DAILY_SIZE_RECORDS[0]!.pricing.evaluationFee.value);
  });
});

test('drawdown EOD próprio: trailing_eod_locked + balance + lock $100 + trail=size+MLL+100', () => {
  const res = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_DIRECT_PROGRAM,
    account: LUCID_DIRECT_SIZE_RECORDS[0]!,
  });
  assert.equal(res.phases.evaluation.drawdownMethodology.value, 'trailing_eod_locked');
  assert.equal(res.phases.evaluation.drawdownBasis.value, 'balance');
  assert.equal(res.phases.funded.drawdownMethodology.value, 'trailing_eod_locked');
  assert.equal(res.phases.funded.drawdownBasis.value, 'balance');
  const trails: Record<number, { trail: number; locked: number }> = {
    25000: { trail: 26100, locked: 25100 },
    50000: { trail: 52100, locked: 50100 },
    100000: { trail: 103600, locked: 100100 },
    150000: { trail: 155100, locked: 150100 },
  };
  const mlls = [1000, 2000, 3500, 5000];
  LUCID_DIRECT_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.evaluation.drawdownAmountUsd.value, mlls[i]);
    assert.equal(rec.evaluation.drawdownLockOffsetUsd!.value, 100);
    assert.equal(rec.funded.drawdownAmountUsd.value, mlls[i]);
    const size = rec.key.accountSize;
    assert.equal(size + mlls[i] + 100, trails[size]!.trail);
    assert.equal(trails[size]!.trail - mlls[i], trails[size]!.locked);
    // Anti-contaminação: MLLs do Direct ≠ Pro/Flex/Daily em100K/150K.
  });
  assert.notEqual(LUCID_DIRECT_SIZE_RECORDS[2]!.funded.drawdownAmountUsd.value, LUCID_PRO_PRESETS[2]!.fundedRules.maxDrawdown.amountUsd.value);
  // Evidência própria: artigo de drawdown do Direct.
  const dd = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-drawdown-12890192');
  assert.match(dd!.sourceExcerpt!, /End-of-Day Drawdown \(EOD Drawdown\) system/);
  assert.match(dd!.sourceExcerpt!, /\$103\.600/);
});

test('DLL: Fixed por tamanho (25K override none) + LucidScale documentado no alerta', () => {
  const expected = [null, 1200, 2100, 3000];
  LUCID_DIRECT_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.evaluation.dailyLossAmountUsd.value, expected[i]);
    assert.equal(rec.funded.dailyLossAmountUsd.value, expected[i]);
    assert.equal(rec.evaluation.dailyLossAmountUsd.status, 'verified');
    assert.deepEqual(rec.evaluation.dailyLossAmountUsd.evidenceRefs, ['ev-luciddirect-dll-12890185', 'ev-luciddirect-funded-12890148']);
    assert.match(rec.operationalAlert!, /LucidScale/);
  });
  // Override de tamanho:25K = none (com evidência própria), demais = base.
  const r25 = LUCID_DIRECT_SIZE_RECORDS[0]!;
  assert.equal(r25.sharedRuleOverrides?.dailyLossMethodology?.value, 'none');
  const res25 = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: r25 });
  assert.equal(res25.phases.evaluation.dailyLossMethodology.value, 'none');
  const res50 = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: LUCID_DIRECT_SIZE_RECORDS[1]! });
  assert.equal(res50.phases.evaluation.dailyLossMethodology.value, 'balance_based');
  const dll = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-dll-12890185');
  assert.match(dll!.sourceExcerpt!, /Highest end-of-day account profit × 60% = LucidScale DLL/);
  assert.match(dll!.sourceExcerpt!, /LucidDirect has no add-ons/);
});

test('clock evidenced18:00 com fontes PRÓPIAS que nomeiam Direct (nada copiado)', () => {
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    assert.equal(rec.dailyLossResetClock.time, '18:00');
    assert.equal(rec.dailyLossResetClock.timezone, 'America/New_York');
    assert.equal(rec.dailyLossResetClock.clockStatus, 'evidenced');
  }
  // As duas fontes nomeiam LucidDirect explicitamente.
  const faq = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-faq-direct-2026-12');
  assert.match(faq!.sourceExcerpt!, /For LucidPro, LucidFlex, and LucidDirect, positions must be closed by 4:45 PM EST/);
  const times = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-times-direct-11404729');
  assert.match(times!.sourceExcerpt!, /LucidPro, LucidFlex and LucidDirect Accounts/);
  // Anti-contaminação de proveniência: o clock do Daily NÃO mudou.
  assert.equal(LUCID_DAILY_SIZE_RECORDS[0]!.dailyLossResetClock.clockStatus, 'technical_default');
});

test('restrições próprias: news permitida, weekend true, estratégias [futures,EA,copy]', () => {
  assert.equal(LUCID_DIRECT_PROGRAM.sharedRules.newsTradingRestricted!.value, false);
  assert.equal(LUCID_DIRECT_PROGRAM.sharedRules.newsTradingRestricted!.status, 'verified');
  assert.equal(LUCID_DIRECT_PROGRAM.sharedRules.weekendHoldingRestricted!.value, true);
  const res = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: LUCID_DIRECT_SIZE_RECORDS[0]! });
  assert.equal(res.phases.evaluation.newsTradingRestricted.value, false);
  assert.equal(res.phases.evaluation.weekendHoldingRestricted.value, true);
  assert.deepEqual(res.phases.evaluation.permittedStrategies.value, [
    'Futuros (produtos aprovados)',
    'EA/bots automatizados',
    'Copy trading (in-platform e terceiros)',
  ]);
  // Refs próprias — nunca as de Daily (true) / outros programas.
  const newsRefs = LUCID_DIRECT_PROGRAM.sharedRules.newsTradingRestricted!.evidenceRefs;
  assert.ok(newsRefs.every((r) => r.includes('direct')));
  const dailyNews = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-activities-11404728');
  assert.ok(dailyNews !== undefined);
  const acts = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-activities-direct-11404728');
  assert.match(acts!.sourceExcerpt!, /Allowed on Flex, Pro and Direct/);
});

test('consistência: avaliação none/null (sem fase) × funded20% best_day', () => {
  const res = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: LUCID_DIRECT_SIZE_RECORDS[0]! });
  assert.equal(res.phases.evaluation.consistencyMethodology.value, 'none');
  assert.equal(res.phases.funded.consistencyMethodology.value, 'best_day_over_net_profit');
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    assert.equal(rec.evaluation.consistencyPct.value, null);
    assert.equal(rec.evaluation.consistencyPct.status, 'verified');
    assert.equal(rec.funded.consistencyPct.value, 20);
    assert.equal(rec.funded.consistencyPct.status, 'verified');
    // Sem avaliação: phase1Target =0 verified (audit: Instant ≤0; builder
    // exige não-null); metas de payout só em evidência/alerta.
    assert.equal(rec.evaluation.phase1TargetUsd.value, 0);
    assert.equal(rec.evaluation.phase1TargetUsd.status, 'verified');
    assert.deepEqual(rec.evaluation.phase1TargetUsd.evidenceRefs, [
      'ev-luciddirect-funded-12890148',
      'ev-luciddirect-payouts-12890164',
    ]);
    assert.equal(rec.evaluation.phase2TargetUsd.value, 0);
    assert.equal(rec.evaluation.minTradingDays.value, 0);
    assert.equal(rec.evaluation.maxTradingDays.value, null);
  }
  // Anti-contaminação: Direct20% ≠ Flex40% e ≠ conflito do Daily.
  assert.equal(LUCID_FLEX_PRESETS[0]!.fundedRules.consistency.pct.value, null);
  assert.equal(LUCID_DAILY_SIZE_RECORDS[0]!.evaluation.consistencyPct.status, 'conflict');
  const consist = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-consist-12890178');
  assert.match(consist!.sourceExcerpt!, /Consistency Percentage of 20% to be eligible to request a payout/);
});

test('payouts: caps tier1, buffer0, min0, $500, split90, refund false, cycle0 (goals só em evidência)', () => {
  const expected = [
    { target1: 1500, mll: 1000, cap: 1000 },
    { target1: 3000, mll: 2000, cap: 2000 },
    { target1: 6000, mll: 3500, cap: 2500 },
    { target1: 9000, mll: 5000, cap: 3000 },
  ];
  LUCID_DIRECT_SIZE_RECORDS.forEach((rec, i) => {
    // Profit Goal1 vive na evidência de payouts (não é campo de preset).
    assert.equal(rec.evaluation.phase1TargetUsd.value, 0);
    assert.equal(rec.funded.profitBufferUsd.value, 0);
    assert.equal(rec.funded.profitBufferUsd.status, 'verified');
    assert.equal(rec.funded.minProfitableDays.value, 0);
    assert.equal(rec.funded.minDailyProfitUsd.value, 0);
    assert.equal(rec.funded.minWithdrawalUsd.value, 500);
    assert.equal(rec.funded.maxPayoutUsd.value, expected[i]!.cap);
    assert.equal(rec.funded.maxPayoutUsd.status, 'verified');
    assert.equal(rec.funded.maxWithdrawalPct.value, null);
    assert.equal(rec.funded.payoutCycleDays.value, 0);
    assert.equal(rec.funded.profitSplitPct.value, 90);
    assert.equal(rec.funded.refundOnFirstPayout.status, 'verified');
    assert.equal(rec.funded.refundOnFirstPayout.value, false);
    assert.match(rec.funded.payoutFrequency, /A qualquer dia/);
    // Tiers superiores documentados no alerta (aberto, não é campo).
    assert.match(rec.operationalAlert!, /Payouts 4-5/);
  });
  const payouts = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-payouts-12890164');
  assert.match(payouts!.sourceExcerpt!, /Profit Goal 1: \$1\.500\/\$3\.000\/\$6\.000\/\$9\.000/);
  // Metas por tamanho também no alerta do registro (não como campo).
  assert.match(LUCID_DIRECT_SIZE_RECORDS[0]!.operationalAlert!, /Profit Goal1 \$1\.500/);
  assert.match(payouts!.sourceExcerpt!, /Payouts 1-3: \$1\.000\/\$2\.000\/\$2\.500\/\$3\.000/);
  const refunds = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-refunds-direct-2026-11');
  assert.match(refunds!.sourceExcerpt!, /non-refundable once an account has been traded/);
});

test('proveniência:10 evidências oficiais próprias — sem refs de Pro/Flex/Daily', () => {
  assert.equal(LUCID_DIRECT_PROGRAM.evidence.length, 12); // Stage E: +live-new16558826, +live-legacy13425070
  const allIds = LUCID_DIRECT_PROGRAM.evidence.map((e) => e.id);
  // Nunca referências dos outros programas.
  assert.ok(!allIds.some((id) => id.startsWith('ev-lucidpro-')));
  assert.ok(!allIds.some((id) => id.startsWith('ev-lucidflex-')));
  assert.ok(!allIds.some((id) => id.startsWith('ev-luciddaily-')));
  assert.ok(!allIds.includes('ev-lucid-general-faq-2026-12'));
  assert.ok(!allIds.includes('ev-lucid-times-11404729-daily-excluded'));
  for (const e of LUCID_DIRECT_PROGRAM.evidence) {
    assert.match(e.sourceUrl, /^https:\/\/(support\.)?lucidtrading\.com\//);
    assert.ok(e.sourceExcerpt!.length > 100);
    assert.equal(e.scope, 'program');
    assert.equal(e.collectedAt, '2026-12-10');
    assert.deepEqual(e.appliesToAccountSizes, [25000, 50000, 100000, 150000]);
  }
  // Registros: evidência só por ref própria.
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    assert.equal(rec.evidence.length, 0);
    const refs = [
      ...rec.pricing.evaluationFee.evidenceRefs,
      ...rec.evaluation.phase1TargetUsd.evidenceRefs,
      ...rec.funded.consistencyPct.evidenceRefs,
    ];
    assert.ok(refs.every((r) => r.includes('direct')));
  }
});

test('coverage: partial com abertos + divergências de listing documentadas', () => {
  assert.equal(LUCID_DIRECT_COVERAGE.length, 5);
  for (const entry of LUCID_DIRECT_COVERAGE) {
    assert.equal(entry.status, 'partial');
    assert.match(entry.notes!, /tiers|listing/i);
  }
  assert.match(LUCID_DIRECT_COVERAGE[0]!.notes!, /LucidScale/);
  const store = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-store-2026-12');
  assert.match(store!.verificationNotes!, /MLL \$1\.500 vs \$1\.000/);
  assert.match(store!.verificationNotes!, /Trading Days/);
  assert.match(store!.verificationNotes!, /NÃO facet conflict/);
  // Registro de histórico do programa.
  assert.equal(LUCID_DIRECT_PROGRAM.history.length, 1);
  assert.match(LUCID_DIRECT_PROGRAM.history[0]!.changeSummary, /Instant sem avaliação/);
});

test('completude estrita dos registros + viabilidade do preset', () => {
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    const preset = LUCID_DIRECT_PRESETS.find((p) => p.accountSize === rec.key.accountSize);
    assert.ok(preset, `preset ausente para ${rec.key.accountSize}`);
    const validation = validateFirmContract(preset);
    assert.equal(validation.isCompleteForSimulation, true, validation.missingCriticalFields.join(' | '));
    assert.equal(validation.missingCriticalFields.length, 0);
    assert.equal(preset.evaluationType, 'Instant');
    assert.equal(preset.verificationStatus, 'verified');
    assert.equal(preset.viability, 'Moderada');
    // positionLimits próprios.
    const expectedMini = { 25000: 2, 50000: 4, 100000: 6, 150000: 10 }[rec.key.accountSize as 25000 | 50000 | 100000 | 150000];
    assert.equal(preset.positionLimits?.maxMiniLots, expectedMini);
    // Soft breach declarado (DLL soft).
    assert.equal(preset.evaluationRules.dailyLossLimit.breachMode, 'soft');
    assert.equal(preset.fundedRules.dailyLossLimit.breachMode, 'soft');
  }
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
});
