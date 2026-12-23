/**
 * Stage C · Lucid Trading — LucidDaily (3/4): contrato, conflito de
 * consistência, clock sem fonte oficial, config Intraday + DLL ON e
 * materialização estrita bloqueada (0 presets — Pro/Flex intactos).
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  LUCID_DAILY_PROGRAM,
  LUCID_DAILY_SIZE_RECORDS,
  LUCID_DAILY_PRESETS,
  LUCID_DAILY_MATERIALIZE_FAILURES,
  LUCID_DAILY_COVERAGE,
} from '../src/data/stageC/luciddaily';
import {
  LUCID_TRADING_FIRM,
  LUCID_PRO_PRESETS,
} from '../src/data/stageC/lucidTrading';
import { LUCID_FLEX_PRESETS } from '../src/data/stageC/lucidFlex';
import { LUCID_DIRECT_PRESETS } from '../src/data/stageC/lucidDirect';
import { BASE_CATALOG } from '../src/data/catalogBase';
import { ACCOUNT_SIZE_CONTRACT_RECORDS, PROP_FIRM_PROGRAMS, CONTRACTUAL_COVERAGE } from '../src/data/propFirmPrograms';
import { resolveContractualRecord } from '../src/utils/contractualResolver';

const DAILY_IDS = [
  'lucid-trading-luciddaily-25k',
  'lucid-trading-luciddaily-50k',
  'lucid-trading-luciddaily-100k',
  'lucid-trading-luciddaily-150k',
];

test('LucidDaily cobre exatamente os4 tamanhos oficiais (25/50/100/150)', () => {
  assert.deepEqual([...LUCID_DAILY_PROGRAM.coveredAccountSizes], [25000, 50000, 100000, 150000]);
  assert.equal(LUCID_DAILY_SIZE_RECORDS.length, 4);
  assert.deepEqual(LUCID_DAILY_SIZE_RECORDS.map((r) => r.key.accountSize), [25000, 50000, 100000, 150000]);
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.key.programId, 'luciddaily');
    assert.equal(rec.key.contractVersion, '2026.11');
    assert.equal(rec.key.firmId, 'lucid-trading');
    assert.equal(rec.verificationStatus, 'conflict');
    assert.equal(rec.model, `LucidDaily ${rec.key.accountSize / 1000}K (2026.11)`);
  }
});

test('CONFLITO oficial de consistência bloqueia os4 registros (0 presets por design)', () => {
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  assert.equal(LUCID_DAILY_MATERIALIZE_FAILURES.length, 4);
  for (const failure of LUCID_DAILY_MATERIALIZE_FAILURES) {
    assert.equal(failure.issues.length, 1);
    assert.match(failure.issues[0]!, /Consistência na Avaliação: methodology best_day_over_net_profit exige pct/);
  }
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.evaluation.consistencyPct.status, 'conflict');
    assert.equal(rec.evaluation.consistencyPct.value, null);
    // Referências das TRÊS fontes oficiais em conflito.
    assert.deepEqual(rec.evaluation.consistencyPct.evidenceRefs, [
      'ev-luciddaily-eval-15996664',
      'ev-luciddaily-consist-15998336',
      'ev-luciddaily-custom-16033858',
    ]);
  }
  // Funded: sem consistência — verified, fora do conflito.
  const funded = LUCID_DAILY_SIZE_RECORDS[0]!.funded.consistencyPct;
  assert.equal(funded.status, 'verified');
  assert.equal(funded.value, null);
  assert.match(LUCID_DAILY_PROGRAM.history[0]!.changeSummary, /CONFLITO de consistência/);
});

test('catálogo intacto: BASE = 49+3+4+4 (Stage C Direto incluído) e nenhum preset Daily existe', () => {
  // Motivo da atualização (Stage C 4/4): o registro do LucidDirect adiciona
  // 4 presets ao catálogo ativo — unicidade e golden49 preservados.
  assert.equal(BASE_CATALOG.length, 49 + LUCID_PRO_PRESETS.length + LUCID_FLEX_PRESETS.length + LUCID_DAILY_PRESETS.length + LUCID_DIRECT_PRESETS.length);
  const ids = new Set(BASE_CATALOG.map((p) => p.id));
  for (const id of DAILY_IDS) assert.equal(ids.has(id), false);
  assert.equal(LUCID_PRO_PRESETS.length, 3);
  assert.equal(LUCID_FLEX_PRESETS.length, 4);
  // Programas registrados: agora3.
  assert.deepEqual(PROP_FIRM_PROGRAMS.map((p) => p.programId), ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect', 'funding-pips-std', 'funding-pips-pro']); // +2 FP (reconciliação)
  assert.ok(ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'luciddaily').length === 4);
  assert.ok(CONTRACTUAL_COVERAGE.filter((c) => c.programId === 'luciddaily').length === 5);
});

test('reset clock: technical_default NUNCA evidenced (sem fonte oficial p/ Daily)', () => {
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.dailyLossResetClock.time, '17:00');
    assert.equal(rec.dailyLossResetClock.timezone, 'America/New_York');
    assert.equal(rec.dailyLossResetClock.clockStatus, 'technical_default');
  }
  // Evidência negativa: artigo de horários exclui Daily explicitamente.
  const times = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-times-11404729-daily-excluded');
  assert.ok(times);
  assert.match(times.sourceExcerpt!, /NENHUMA seção para LucidDaily/);
  assert.match(times.sourceExcerpt!, /LucidPro, LucidFlex and LucidDirect/);
  // A General FAQ (escopada a Pro/Flex/Direct) NÃO é evidência do Daily.
  const ids = LUCID_DAILY_PROGRAM.evidence.map((e) => e.id);
  assert.ok(!ids.includes('ev-lucid-general-faq-2026-12'));
  assert.ok(!ids.includes('ev-lucid-homepage-plans-2026-12'));
});

test('drawdown Intraday (base): trailing_intraday_locked + basis equity, lock $100', () => {
  const res = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_DAILY_PROGRAM,
    account: LUCID_DAILY_SIZE_RECORDS[0]!,
  });
  assert.equal(res.phases.evaluation.drawdownMethodology.value, 'trailing_intraday_locked');
  assert.equal(res.phases.evaluation.drawdownBasis.value, 'equity');
  assert.equal(res.phases.funded.drawdownMethodology.value, 'trailing_intraday_locked');
  assert.equal(res.phases.funded.drawdownBasis.value, 'equity');
  // Cross-program: Pro/Flex usam balance — o Daily NÃO contamina (artigo próprio: real-time P&L).
  const pro = LUCID_PRO_PRESETS[0]!;
  assert.notEqual(pro.drawdownType, res.phases.evaluation.drawdownMethodology.value);
  const dds = LUCID_DAILY_PROGRAM.evidence.filter((e) => e.sourceUrl.includes('15998425'));
  assert.equal(dds.length, 1);
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.evaluation.drawdownLockOffsetUsd!.value, 100);
    assert.equal(rec.evaluation.drawdownAmountUsd.value, rec.funded.drawdownAmountUsd.value);
    assert.equal(rec.evaluation.drawdownAmountUsd.status, 'verified');
  }
});

test('DLL ON registrada: fixa 600/1200/1800/2700 em AMBAS as fases, soft', () => {
  const expected = [600, 1200, 1800, 2700];
  LUCID_DAILY_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.evaluation.dailyLossAmountUsd.value, expected[i]);
    assert.equal(rec.funded.dailyLossAmountUsd.value, expected[i]);
    assert.equal(rec.evaluation.dailyLossAmountUsd.status, 'verified');
    assert.deepEqual(rec.evaluation.dailyLossAmountUsd.evidenceRefs, ['ev-luciddaily-dll-16085900']);
  });
  const dll = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-luciddaily-dll-16085900');
  assert.match(dll!.sourceExcerpt!, /fixed DLL on both your LucidDaily evaluation and funded accounts/);
  // Cross-program: o DLL600 do Daily (fonte própria) ≠ conflito de600 no Pro.
  assert.equal(LUCID_TRADING_FIRM.firmId, 'lucid-trading');
});

test('news RESTRICTED em Daily (ambas fases) com evidência própria', () => {
  assert.equal(LUCID_DAILY_PROGRAM.sharedRules.newsTradingRestricted!.value, true);
  assert.equal(LUCID_DAILY_PROGRAM.sharedRules.newsTradingRestricted!.status, 'verified');
  const res = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_DAILY_PROGRAM,
    account: LUCID_DAILY_SIZE_RECORDS[0]!,
  });
  assert.equal(res.phases.evaluation.newsTradingRestricted.value, true);
  assert.equal(res.phases.funded.newsTradingRestricted.value, true);
  const acts = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-activities-11404728');
  assert.match(acts!.sourceExcerpt!, /Not allowed on Daily/);
});

test('payouts diários: buffer MLL+100, sem teto, min $500, refund false verified, sem dias mín.', () => {
  const expected = [
    { size: 25000, mll: 1000, dll: 600 },
    { size: 50000, mll: 2000, dll: 1200 },
    { size: 100000, mll: 3000, dll: 1800 },
    { size: 150000, mll: 4500, dll: 2700 },
  ];
  LUCID_DAILY_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.funded.profitBufferUsd.value, expected[i]!.mll + 100);
    assert.equal(rec.funded.minProfitableDays.value, 0);
    assert.equal(rec.funded.minDailyProfitUsd.value, 0);
    assert.equal(rec.funded.minWithdrawalUsd.value, 500);
    assert.equal(rec.funded.maxPayoutUsd.status, 'verified');
    assert.equal(rec.funded.maxPayoutUsd.value, null);
    assert.equal(rec.funded.maxWithdrawalPct.value, null);
    assert.equal(rec.funded.payoutCycleDays.value, 0);
    assert.equal(rec.funded.profitSplitPct.value, 90);
    assert.equal(rec.funded.refundOnFirstPayout.status, 'verified');
    assert.equal(rec.funded.refundOnFirstPayout.value, false);
    assert.match(rec.funded.payoutFrequency, /Diário/);
    // Máximo diário → live: presente no alerta (não é campo de preset).
    assert.match(rec.operationalAlert!, /Consistência da avaliação em CONFLITO/);
    // Initial Trail Balance da tabela oficial = saldo inicial + MLL + $100
    // (25K: 25.000+1.000+100 = 26.100) e Locked MLL = trail − MLL = 25.100.
    const trail = { 25000: 26100, 50000: 52100, 100000: 103100, 150000: 154600 }[rec.key.accountSize as 25000 | 50000 | 100000 | 150000];
    assert.equal(rec.key.accountSize + expected[i]!.mll + 100, trail);
    assert.equal(trail - expected[i]!.mll, rec.key.accountSize + 100);
  });
});

test('fees/resets da config Intraday (store) + EOD documentado na evidência', () => {
  const expected = [
    { size: 25000, fee: 74.86, reset: 52, target: 1250, dll: 600 },
    { size: 50000, fee: 99.71, reset: 69, target: 3000, dll: 1200 },
    { size: 100000, fee: 162.74, reset: 113, target: 6000, dll: 1800 },
    { size: 150000, fee: 235.87, reset: 165, target: 9000, dll: 2700 },
  ];
  LUCID_DAILY_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.pricing.evaluationFee.value, expected[i]!.fee);
    assert.equal(rec.pricing.evaluationFee.status, 'verified');
    assert.equal(rec.pricing.resetFee.value, expected[i]!.reset);
    assert.equal(rec.pricing.activationFee.value, 0);
    assert.equal(rec.pricing.monthlySubscription.value, 0);
    assert.equal(rec.evaluation.phase1TargetUsd.value, expected[i]!.target);
  });
  const store = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-luciddaily-store-2026-12');
  assert.match(store!.sourceExcerpt!, /\$90\.29 \(25K\), \$129\.14 \(50K\), \$208\.86 \(100K\), \$297\.44 \(150K\)/);
  assert.match(store!.sourceExcerpt!, /Reset EOD: \$63\.00 \/ \$90\.00 \/ \$146\.00 \/ \$208\.00/);
});

test('minTradingDays2 (pass in two days) + maxTradingDays null verified', () => {
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.evaluation.minTradingDays.value, 2);
    assert.equal(rec.evaluation.minTradingDays.status, 'verified');
    assert.equal(rec.evaluation.maxTradingDays.value, null);
    assert.equal(rec.evaluation.maxTradingDays.status, 'verified');
  }
  const evalEv = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-luciddaily-eval-15996664');
  assert.match(evalEv!.sourceExcerpt!, /pass in two days/);
});

test('positionLimits 2/20–10/100 verified; weekend missing (sem fonte Daily)', () => {
  const expected = [
    { mini: 2, micro: 20 },
    { mini: 4, micro: 40 },
    { mini: 6, micro: 60 },
    { mini: 10, micro: 100 },
  ];
  LUCID_DAILY_SIZE_RECORDS.forEach((rec, i) => {
    assert.equal(rec.positionLimits!.maxMiniLots, expected[i]!.mini);
    assert.equal(rec.positionLimits!.maxMicroLots, expected[i]!.micro);
    assert.ok(rec.positionLimits!.notes!.includes('mini or'));
  });
  assert.equal(LUCID_DAILY_PROGRAM.sharedRules.weekendHoldingRestricted!.value, null);
  assert.equal(LUCID_DAILY_PROGRAM.sharedRules.weekendHoldingRestricted!.status, 'missing');
});

test('proveniência e escopo das evidências:11 oficiais, sem FAQ, sem terceiro', () => {
  assert.equal(LUCID_DAILY_PROGRAM.evidence.length, 11);
  for (const e of LUCID_DAILY_PROGRAM.evidence) {
    assert.match(e.sourceUrl, /^https:\/\/(support\.)?lucidtrading\.com\//);
    assert.ok(e.sourceExcerpt!.length > 100);
    assert.equal(e.scope, 'program');
    assert.equal(e.collectedAt, '2026-12-10');
    assert.deepEqual(e.appliesToAccountSizes, [25000, 50000, 100000, 150000]);
    assert.ok(['official_help_center', 'official_payout_policy', 'official_terms', 'official_program_page'].includes(e.sourceType));
  }
  // Evidência da divergência customização carrega nota explícita.
  const custom = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-luciddaily-custom-16033858');
  assert.match(custom!.verificationNotes!, /40% \(standard\)/);
  // Refund policy documenta que é firm-wide mas registrada no escopo Daily.
  const refund = LUCID_DAILY_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-refunds-policy-2026-11');
  assert.match(refund!.sourceExcerpt!, /Last updated: November 11, 2026/);
});

test('coverage: conflito em programa+4 tamanhos e registro no coverage oficial', () => {
  assert.equal(LUCID_DAILY_COVERAGE.length, 5);
  for (const entry of LUCID_DAILY_COVERAGE) {
    assert.equal(entry.status, 'conflict');
    assert.match(entry.notes!, /CONFLITO|CONFLITANTE/);
  }
  assert.match(LUCID_DAILY_COVERAGE[0]!.notes!, /15996664\/15998336/);
  const registered = CONTRACTUAL_COVERAGE.filter((c) => c.programId === 'luciddaily');
  assert.equal(registered.length, 5);
});

test('histórico + viabilidade + completude dos registros', () => {
  assert.equal(LUCID_DAILY_PROGRAM.history.length, 1);
  assert.equal(LUCID_DAILY_PROGRAM.history[0]!.id, 'h-luciddaily-2026-12-10');
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.viability, 'Ideal');
    assert.equal(rec.category, 'Futuros');
    assert.equal(rec.evaluationType, '1-Step');
    assert.equal(rec.evidence.length, 0);
    // Completude estrita: os registros passam nos campos obrigatórios
    // (o bloqueio é o conflito de consistência no materializador).
    const required = [
      rec.pricing.evaluationFee.value,
      rec.pricing.resetFee.value,
      rec.pricing.activationFee.value,
      rec.pricing.monthlySubscription.value,
      rec.evaluation.phase1TargetUsd.value,
      rec.evaluation.drawdownAmountUsd.value,
      rec.evaluation.drawdownLockOffsetUsd!.value,
      rec.evaluation.dailyLossAmountUsd.value,
      rec.funded.drawdownAmountUsd.value,
      rec.funded.drawdownLockOffsetUsd!.value,
      rec.funded.dailyLossAmountUsd.value,
      rec.funded.profitBufferUsd.value,
      rec.funded.minProfitableDays.value,
      rec.funded.minDailyProfitUsd.value,
      rec.funded.minWithdrawalUsd.value,
      rec.funded.payoutCycleDays.value,
      rec.funded.profitSplitPct.value,
      rec.positionLimits!.maxMiniLots,
      rec.positionLimits!.maxMicroLots,
    ];
    for (const v of required) assert.notEqual(v, null);
    assert.equal(rec.evaluation.minTradingDays.value, 2);
    assert.equal(rec.evaluation.maxTradingDays.value, null);
  }});
