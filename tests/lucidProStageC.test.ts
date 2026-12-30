import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import {
  LUCID_PRO_COVERAGE,
  LUCID_PRO_MATERIALIZE_FAILURES,
  LUCID_PRO_PRESETS,
  LUCID_PRO_SIZE_RECORDS,
  LUCID_PRO_SIZES_NOT_OFFERED,
  LUCID_PRO_PROGRAM,
  LUCID_TRADING_FIRM,
} from '../src/data/stageC/lucidTrading.ts';
import { LUCID_FLEX_PRESETS } from '../src/data/stageC/lucidFlex.ts';
import { LUCID_DAILY_PRESETS } from '../src/data/stageC/luciddaily.ts';
import { LUCID_DIRECT_PRESETS } from '../src/data/stageC/lucidDirect.ts';
import { resolveContractualRecord } from '../src/utils/contractualResolver.ts';
import { buildEvidenceIndex } from '../src/utils/contractualCatalog.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage.ts';

// ---------------------------------------------------------------------------
// Stage C · LucidPro (1/4) — validação estrita, cobertura e anti-extrapolação
// ---------------------------------------------------------------------------

const FIRM_ID = 'lucid-trading';
const VERSION = '2026.11';

test('identidade única: firmId + programId + accountSize + contractVersion (sem planId)', () => {
  const keys = LUCID_PRO_SIZE_RECORDS.map((r) =>
    [r.key.firmId, r.key.programId, r.key.accountSize, r.key.contractVersion].join('::'),
  );
  assert.equal(new Set(keys).size, keys.length, 'chaves duplicadas');
  for (const r of LUCID_PRO_SIZE_RECORDS) {
    assert.equal(r.key.firmId, FIRM_ID);
    assert.equal(r.key.programId, 'lucidpro');
    assert.equal(r.key.contractVersion, VERSION);
  }
  const presetIds = LUCID_PRO_PRESETS.map((p) => p.id);
  assert.equal(new Set(presetIds).size, presetIds.length);
  for (const p of LUCID_PRO_PRESETS) {
    assert.ok(p.id.startsWith(`${FIRM_ID}-lucidpro-`), `id inesperado: ${p.id}`);
    assert.ok(!('planId' in p) || p.planId === p.id, 'planId deve ser a id anticolição, nunca identidade');
  }
});

test('descoberta de tamanhos: 4 oficiais cobertos; 11 universais não oferecidos', () => {
  assert.deepEqual([...LUCID_PRO_PROGRAM.coveredAccountSizes], [25000, 50000, 100000, 150000]);
  assert.equal(LUCID_PRO_SIZE_RECORDS.length, 4);
  assert.equal(LUCID_PRO_SIZES_NOT_OFFERED.length, 11);
  for (const size of LUCID_PRO_SIZES_NOT_OFFERED) {
    assert.ok(
      !BASE_CATALOG.some((p) => p.id === `${FIRM_ID}-lucidpro-${size / 1000}k`),
      `preset gerado para tamanho não oferecido: ${size}`,
    );
  }
  // Cobertura explícita por nível.
  const cov = (scope: string, size?: number) =>
    LUCID_PRO_COVERAGE.find(
      (c) => c.scope === scope && (size === undefined || c.accountSize === size),
    );
  assert.equal(cov('firm')?.status, 'partial');
  assert.equal(cov('program')?.status, 'partial');
  assert.equal(cov('account_size', 25000)?.status, 'conflict');
  for (const size of [50000, 100000, 150000]) {
    assert.equal(cov('account_size', size)?.status, 'partial');
  }
});

test('materialização estrita: 3 presets válidos; 25K bloqueado por conflito (fora do catálogo)', () => {
  assert.deepEqual(
    LUCID_PRO_PRESETS.map((p) => p.id).sort(),
    ['lucid-trading-lucidpro-100k', 'lucid-trading-lucidpro-150k', 'lucid-trading-lucidpro-50k'],
  );
  assert.equal(LUCID_PRO_MATERIALIZE_FAILURES.length, 1);
  const failure = LUCID_PRO_MATERIALIZE_FAILURES[0]!;
  assert.ok(failure.key.includes('"accountSize":25000'), failure.key);
  assert.ok(
    failure.issues.some((i) => i.includes('conflito')),
    `esperava issue de conflito: ${failure.issues.join(' | ')}`,
  );
  // O preset25K NÃO existe no catálogo base.
  assert.ok(!BASE_CATALOG.some((p) => p.id === `${FIRM_ID}-lucidpro-25k`));

  for (const preset of LUCID_PRO_PRESETS) {
    const validation = validateFirmContract(preset);
    assert.ok(
      validation.isCompleteForSimulation,
      `${preset.id} incompleto: ${validation.missingCriticalFields.join(' | ')}`,
    );
    // Nenhum default legado silencioso nos campos críticos.
    assert.ok((preset.evaluationFeeUsd ?? 0) > 0);
    assert.ok((preset.phase1TargetUsd ?? 0) > 0);
  }
});

test('herança program-level: EOD/trailing/balance vêm do programa com evidência própria', () => {
  for (const preset of LUCID_PRO_PRESETS) {
    assert.equal(preset.evaluationRules.maxDrawdown.methodology, 'trailing_eod_locked');
    assert.equal(preset.evaluationRules.maxDrawdown.basis, 'balance');
    assert.equal(preset.evaluationRules.maxDrawdown.basisStatus, 'evidenced');
    assert.equal(preset.evaluationRules.maxDrawdown.lockOffsetUsd, 100);
    assert.equal(preset.fundedRules.maxDrawdown.methodology, 'trailing_eod_locked');
    assert.equal(preset.evaluationRules.dailyLossLimit.methodology, 'balance_based');
    assert.equal(preset.evaluationRules.dailyLossLimit.breachMode, 'soft');
    // Evidência referenciada existe no registro do programa (não copiada de tamanho).
    const index = buildEvidenceIndex(LUCID_PRO_PROGRAM.evidence, [], LUCID_TRADING_FIRM.evidence);
    for (const ref of preset.evaluationRules.maxDrawdown.amountUsd.evidenceRefs ?? []) {
      assert.ok(index.has(ref), `evidência órfã: ${ref}`);
    }
  }
});

test('camadas de fase: avaliação e funded resolvem separadamente (arquitetura Stage C)', () => {
  const record = LUCID_PRO_SIZE_RECORDS.find((r) => r.key.accountSize === 50000)!;
  const resolved = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_PRO_PROGRAM,
    account: record,
  });
  // Base (sem fase) mantém comportamento Stage B — sem faceta de consistência
  // no programa (ela é por fase).
  assert.equal(resolved.sharedRules.consistencyMethodology.status, 'missing');
  assert.equal(resolved.phases.evaluation.consistencyMethodology.value, 'none');
  assert.equal(resolved.phases.funded.consistencyMethodology.value, 'best_day_over_net_profit');
  assert.equal(resolved.phases.evaluation.drawdownMethodology.value, 'trailing_eod_locked');
  assert.equal(resolved.phases.funded.drawdownMethodology.value, 'trailing_eod_locked');
});

test('precedência de override: 25K tem DLL ausente na avaliação e conflito na funded', () => {
  const record25k = LUCID_PRO_SIZE_RECORDS.find((r) => r.key.accountSize === 25000)!;
  const resolved = resolveContractualRecord({
    firm: LUCID_TRADING_FIRM,
    program: LUCID_PRO_PROGRAM,
    account: record25k,
  });
  // Override de fase vence o programa (que diz balance_based).
  assert.equal(resolved.phases.evaluation.dailyLossMethodology.value, 'none');
  assert.equal(resolved.phases.evaluation.dailyLossMethodology.status, 'verified');
  // Funded: conflito explícito — nunca precedência silenciosa.
  assert.equal(resolved.phases.funded.dailyLossMethodology.status, 'conflict');
  assert.equal(resolved.phases.funded.dailyLossMethodology.value, null);
  assert.ok(resolved.phases.funded.dailyLossMethodology.evidenceRefs.length >= 2);
  // E o registro25K não materializa preset (já coberto acima).
  assert.equal(record25k.verificationStatus, 'conflict');
});

test('reset clock: 18:00 America/New_York com proveniência — NUNCA o default 17:00', () => {
  for (const record of LUCID_PRO_SIZE_RECORDS) {
    assert.equal(record.dailyLossResetClock.time, '18:00');
    assert.equal(record.dailyLossResetClock.timezone, 'America/New_York');
    assert.equal(record.dailyLossResetClock.clockStatus, 'evidenced');
    assert.notEqual(record.dailyLossResetClock.time, '17:00');
  }
  for (const preset of LUCID_PRO_PRESETS) {
    assert.equal(preset.evaluationRules.dailyLossLimit.resetTime, '18:00');
    assert.equal(preset.evaluationRules.dailyLossLimit.timezone, 'America/New_York');
    assert.equal(preset.evaluationRules.dailyLossLimit.resetClockStatus, 'evidenced');
  }
  // A evidência do relógio é a FAQ oficial (cadeia de sessão 4:45 PM → 6:00 PM).
  const faq = LUCID_PRO_PROGRAM.evidence.find((e) => e.id === 'ev-lucid-faq-general');
  assert.ok(faq?.sourceExcerpt?.includes('trading resumes at 6:00 PM EST'));
});

test('condições de payout: buffer = MLL+100, caps da1ª/seguintes, split 90, sem janela fixa', () => {
  const expected: Record<number, { buffer: number; cap1: number }> = {
    25000: { buffer: 1100, cap1: 1000 },
    50000: { buffer: 2100, cap1: 2000 },
    100000: { buffer: 3100, cap1: 2500 },
    150000: { buffer: 4600, cap1: 3000 },
  };
  for (const preset of LUCID_PRO_PRESETS) {
    const size = preset.accountSize;
    assert.equal(preset.fundedRules.profitBufferUsd.value, expected[size]!.buffer);
    assert.equal(preset.fundedRules.maxPayoutUsd.value, expected[size]!.cap1);
    assert.equal(preset.fundedRules.minWithdrawalUsd.value, 500);
    assert.equal(preset.fundedRules.payoutCycleDays.value, 0);
    assert.equal(preset.fundedRules.minProfitableDays.value, 0);
    assert.equal(preset.fundedRules.minDailyProfitUsd.value, 0);
    assert.equal(preset.fundedRules.profitSplitPct.value, 90);
    assert.equal(preset.fundedRules.consistency.pct.value, 40);
    assert.equal(preset.fundedRules.consistency.methodology, 'best_day_over_net_profit');
    // Ausências documentadas — nunca defaultadas.
    assert.equal(preset.fundedRules.maxWithdrawalPct.value, null);
    assert.equal(preset.fundedRules.maxWithdrawalPct.status, 'missing');
    assert.equal(preset.fundedRules.refundOnFirstPayout.value, null);
    assert.equal(preset.fundedRules.refundOnFirstPayout.status, 'unverified');
    assert.equal(preset.evaluationRules.consistency.pct.value, null);
    assert.equal(preset.evaluationRules.consistency.methodology, 'none');
  }
});

test('fees e targets são valores oficiais distintos — sem extrapolação proporcional', () => {
  const fees: Record<number, number> = {
    25000: 117.43,
    50000: 181.43,
    100000: 280.16,
    150000: 375.96,
  };
  const resets: Record<number, number> = { 25000: 82, 50000: 127, 100000: 196.11, 150000: 263.17 };
  const targets: Record<number, number> = { 25000: 1250, 50000: 3000, 100000: 6000, 150000: 9000 };
  const mlls: Record<number, number> = { 25000: 1000, 50000: 2000, 100000: 3000, 150000: 4500 };
  const dlls: Record<number, number> = { 50000: 1200, 100000: 1800, 150000: 2700 };
  for (const preset of LUCID_PRO_PRESETS) {
    const size = preset.accountSize;
    assert.equal(preset.evaluationFeeUsd, fees[size]);
    assert.equal(preset.pricing.resetFee.value, resets[size]);
    assert.equal(preset.phase1TargetUsd, targets[size]);
    assert.equal(preset.maxDrawdownUsd, mlls[size]);
    assert.equal(preset.dailyLossLimitUsd, dlls[size]);
    assert.equal(preset.activationFeeUsd, 0);
    assert.equal(preset.pricing.monthlySubscription.value, 0);
  }
  // O registro25K (não materializado) preserva o fee oficial mesmo assim.
  const rec25k = LUCID_PRO_SIZE_RECORDS.find((r) => r.key.accountSize === 25000)!;
  assert.equal(rec25k.pricing.evaluationFee.value, 117.43);
});

test('sem permissões de estratégia não suportadas: exatamente o que a FAQ declara', () => {
  for (const preset of LUCID_PRO_PRESETS) {
    const strategies = preset.evaluationRules.permittedStrategies;
    assert.deepEqual([...strategies].sort(), [
      'Copy trading (in-platform e terceiros)',
      'EA/bots automatizados',
      'Futuros (produtos aprovados)',
    ]);
    // Hedging NÃO é permitido (proibido oficialmente) — fora da lista.
    assert.ok(!strategies.some((s) => s.toLowerCase().includes('hedg')));
    assert.equal(preset.evaluationRules.newsTradingRestricted, false);
    assert.equal(preset.evaluationRules.weekendHoldingRestricted, true);
  }
});

test('golden Stage 0 intacto: 49 originais + presets Stage C (Pro/Flex/Daily/Direct) no catálogo base (únicos)', () => {
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  // Base = 49 Stage 0 + 3 LucidPro + 4 LucidFlex (Stage C · 2/4).
  // Motivo da atualização (Stage C 4/4): +4 presets LucidDirect; fórmula
  // relativa a todos os arrays Stage C (unicidade e golden49 preservados).
  assert.equal(
    BASE_CATALOG.length,
    49 + LUCID_PRO_PRESETS.length + LUCID_FLEX_PRESETS.length + LUCID_DAILY_PRESETS.length + LUCID_DIRECT_PRESETS.length,
  );
  const ids = BASE_CATALOG.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados no catálogo base');
  // Presets legados Lucid permanecem intactos (não alterados pela Stage C).
  for (const legacyId of ['lucid-50k-flex', 'lucid-lucidflex-50k', 'lucid-lucidflex-25k']) {
    const legacy = BASE_CATALOG.find((p) => p.id === legacyId);
    assert.ok(legacy, `preset legado ausente: ${legacyId}`);
    // Completeness do preset legado = resultado da validação (fonte única).
    assert.equal(validateFirmContract(legacy!).isCompleteForSimulation, true);
  }
  // Versão de catálogo bumpada documentadamente (Stage C consumiu a v4; a v5 é a correção do piso pós-saque e a v6, a evidência dela).
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v6');
});

test('evidências: só domínio oficial, hash calculado, sem terceiros como verified', () => {
  assert.ok(LUCID_PRO_PROGRAM.evidence.length >= 10);
  for (const ev of LUCID_PRO_PROGRAM.evidence) {
    assert.ok(
      ev.sourceUrl.startsWith('https://lucidtrading.com/') ||
        ev.sourceUrl.startsWith('https://support.lucidtrading.com/'),
      `fonte não oficial: ${ev.sourceUrl}`,
    );
    assert.ok(ev.contentHash && ev.contentHash.length === 64, `hash ausente: ${ev.id}`);
    assert.ok(ev.sourceExcerpt && ev.sourceExcerpt.length > 40, `excerpt ausente: ${ev.id}`);
    assert.equal(ev.collectedAt, ev.id === 'ev-lucidpro-live-16558826' ? '2026-12-22' : '2026-12-10');
    assert.deepEqual(
      [...(ev.appliesToAccountSizes ?? [])].sort((a, b) => a - b),
      [25000, 50000, 100000, 150000],
    );
    assert.notEqual(ev.sourceType, 'third_party_lead');
  }
  // Todo evidenceRefs de todo registro resolve para uma evidência existente.
  const index = buildEvidenceIndex(LUCID_PRO_PROGRAM.evidence, [], LUCID_TRADING_FIRM.evidence);
  const visit = (refs: string[] | undefined, where: string): void => {
    for (const ref of refs ?? []) assert.ok(index.has(ref), `ref órfã em ${where}: ${ref}`);
  };
  for (const record of LUCID_PRO_SIZE_RECORDS) {
    visit(record.evaluation.dailyLossAmountUsd.evidenceRefs, `${record.key.accountSize} eval.dll`);
    visit(record.funded.dailyLossAmountUsd.evidenceRefs, `${record.key.accountSize} funded.dll`);
    visit(record.pricing.evaluationFee.evidenceRefs, `${record.key.accountSize} fee`);
    for (const phase of ['evaluation', 'funded'] as const) {
      const overrides = record.phaseSharedRuleOverrides?.[phase];
      for (const rule of Object.values(overrides ?? {})) visit(rule?.evidenceRefs, `${record.key.accountSize} ${phase}`);
    }
  }
  for (const rule of Object.values(LUCID_PRO_PROGRAM.sharedRules)) {
    visit(rule?.evidenceRefs, 'program.sharedRules');
  }
  for (const phase of ['evaluation', 'funded'] as const) {
    for (const rule of Object.values(LUCID_PRO_PROGRAM.sharedRulesByPhase?.[phase] ?? {})) {
      visit(rule?.evidenceRefs, `program.sharedRulesByPhase.${phase}`);
    }
  }
});

test('histórico append-only: entrada inicial do programa registrada', () => {
  assert.equal(LUCID_PRO_PROGRAM.history.length, 1);
  const entry = LUCID_PRO_PROGRAM.history[0]!;
  assert.equal(entry.id, 'h-lucidpro-2026-12-10');
  assert.equal(entry.subject.kind, 'program');
  assert.equal(entry.recordedAt, '2026-12-10');
  assert.equal(entry.contractVersion, VERSION);
  assert.ok(entry.changeSummary.includes('LucidPro'));
});
