/**
 * Funding Pips — suíte contratual focada (Estágio I, parte 1).
 *
 * Auditoria independente da integração Funding Pips (branch
 * audit/funding-pips-complete-integration, 21/Dez/2026). Cobre:
 *  - identidade dos presets (sem duplicatas, IDs estáveis);
 *  - isolamento Standard × Pro (regras nunca cruzadas sem evidência);
 *  - aplicação das regras por tamanho de conta (sem scaling implícito);
 *  - justificativa dos status de verificação (mais fraco governa);
 *  - conflitos visíveis (operationalAlert) e fail-closed em campos ausentes;
 *  - resolução das referências de fonte;
 *  - imutabilidade da versão do catálogo (v3 no código — ver doc de auditoria).
 */
import { rateFirm } from '../src/data/firmRatings.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

const EFF_2026 = '2026-11-01'; // espelha a const local de propFirms2026.ts

const FUNDING_PIPS_IDS = [
  'funding-pips-std-100k',
  'funding-pips-pro-100k',
  'funding-pips-std-10k',
  'funding-pips-std-25k',
  'funding-pips-pro-10k',
] as const;

function fp(id: string): PropFirmPreset {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente do catálogo`);
  return preset;
}

const all = FUNDING_PIPS_IDS.map(fp);

// ---------------------------------------------------------------------------
// Identidade e inventário
// ---------------------------------------------------------------------------

test('inventário: exatamente 5 presets funding-pips, IDs únicos, sem duplicatas', () => {
  const found = DEFAULT_PROP_FIRMS_2026.filter((f) => f.firmId === 'funding-pips');
  assert.equal(found.length, 5, 'catálogo deve ter exatamente 5 presets Funding Pips');
  const ids = found.map((f) => f.id);
  assert.deepEqual([...ids].sort(), [...FUNDING_PIPS_IDS].sort());
  assert.equal(new Set(ids).size, ids.length, 'IDs duplicados');
  // planId também identifica o produto — sem duplicatas
  assert.equal(new Set(found.map((f) => f.planId)).size, found.length);
  // toda a família preserva EFF_2026 como effectiveDate
  for (const f of found) assert.equal(f.effectiveDate, EFF_2026);
});

test('todos os presets funding-pips resolvem em validateFirmContract sem campo crítico ausente', () => {
  for (const f of all) {
    const v = validateFirmContract(f);
    assert.equal(v.isCompleteForSimulation, true, `${f.id}: ${v.missingCriticalFields.join('; ')}`);
  }
});

test('referências de fonte: https válidas, sem duplicatas, cobrem T&C + página do produto', () => {
  for (const f of all) {
    const urls = f.sourceUrls ?? [];
    assert.ok(urls.length >= 3, `${f.id}: sourceUrls deve citar T&C + página oficial`);
    assert.equal(new Set(urls).size, urls.length, `${f.id}: sourceUrls duplicadas`);
    for (const url of urls) {
      assert.ok(/^https:\/\/(help\.)?fundingpips\.com\//.test(url), `${f.id}: fonte não oficial ${url}`);
    }
    assert.ok(
      urls.includes('https://fundingpips.com/terms-and-conditions'),
      `${f.id}: T&C ausente das fontes`
    );
    const hasProductPage =
      urls.includes('https://fundingpips.com/2-step-standard') ||
      urls.includes('https://fundingpips.com/2-step-pro');
    assert.ok(hasProductPage, `${f.id}: página do produto ausente das fontes`);
  }
});

// ---------------------------------------------------------------------------
// Isolamento Standard × Pro
// ---------------------------------------------------------------------------

test('Standard e Pro permanecem isolados: metas, DLL, DD e reembolso distintos', () => {
  for (const size of [100000, 10000] as const) {
    const std = fp(`funding-pips-std-${size === 100000 ? '100k' : '10k'}`);
    const pro = fp(`funding-pips-pro-${size === 100000 ? '100k' : '10k'}`);
    // Metas: Standard 8%/5% × Pro 6%/6% (T&C §8c) — nunca iguais
    assert.equal(std.evaluationRules.phase1TargetUsd.value, size * 0.08);
    assert.equal(std.evaluationRules.phase2TargetUsd.value, size * 0.05);
    assert.equal(pro.evaluationRules.phase1TargetUsd.value, size * 0.06);
    assert.equal(pro.evaluationRules.phase2TargetUsd.value, size * 0.06);
    // Daily loss: Standard 5% × Pro 3% (T&C §8b)
    assert.equal(std.evaluationRules.dailyLossLimit.amountUsd.value, size * 0.05);
    assert.equal(pro.evaluationRules.dailyLossLimit.amountUsd.value, size * 0.03);
    // Max loss: Standard 10% × Pro 6% (T&C §8a)
    assert.equal(std.evaluationRules.maxDrawdown.amountUsd.value, size * 0.1);
    assert.equal(pro.evaluationRules.maxDrawdown.amountUsd.value, size * 0.06);
    // Reembolso: Standard no 4º reward; Pro sem reembolso (Get Started)
    assert.equal(std.fundedRules.refundOnFirstPayout.value, false);
    assert.equal(std.fundedRules.refundOnPayoutNumber?.value, 4);
    assert.notEqual(pro.fundedRules.refundOnPayoutNumber?.value, 4);
    // Ciclos modelados: Standard Bi-Weekly 14d; Pro Weekly 7d
    assert.equal(std.fundedRules.payoutCycleDays.value, 14);
    assert.equal(pro.fundedRules.payoutCycleDays.value, 7);
  }
});

test('Pro nunca herda regra do Standard: 0 dias mínimos próprios (T&C §8d)', () => {
  for (const id of ['funding-pips-pro-100k', 'funding-pips-pro-10k'] as const) {
    const pro = fp(id);
    assert.equal(pro.evaluationRules.minTradingDays.value, 0, `${id}: min days deve ser 0`);
  }
  for (const id of ['funding-pips-std-100k', 'funding-pips-std-10k', 'funding-pips-std-25k'] as const) {
    const std = fp(id);
    assert.equal(std.evaluationRules.minTradingDays.value, 3, `${id}: config 5% exige 3 dias`);
  }
});

// ---------------------------------------------------------------------------
// Regras por tamanho de conta
// ---------------------------------------------------------------------------

test('regras por tamanho: limites em USD batem com a % contratual em cada size', () => {
  const expected: Array<{ id: string; size: number; dllPct: number; ddPct: number }> = [
    { id: 'funding-pips-std-100k', size: 100000, dllPct: 0.05, ddPct: 0.1 },
    { id: 'funding-pips-std-25k', size: 25000, dllPct: 0.05, ddPct: 0.1 },
    { id: 'funding-pips-std-10k', size: 10000, dllPct: 0.05, ddPct: 0.1 },
    { id: 'funding-pips-pro-100k', size: 100000, dllPct: 0.03, ddPct: 0.06 },
    { id: 'funding-pips-pro-10k', size: 10000, dllPct: 0.03, ddPct: 0.06 },
  ];
  for (const e of expected) {
    const f = fp(e.id);
    assert.equal(f.accountSize, e.size);
    assert.equal(f.evaluationRules.dailyLossLimit.amountUsd.value, e.size * e.dllPct, e.id);
    assert.equal(f.evaluationRules.maxDrawdown.amountUsd.value, e.size * e.ddPct, e.id);
    // funded espelha evaluation
    assert.equal(f.fundedRules.dailyLossLimit.amountUsd.value, e.size * e.dllPct, e.id);
    assert.equal(f.fundedRules.maxDrawdown.amountUsd.value, e.size * e.ddPct, e.id);
  }
});

test('mínimo de saque segue 1% do tamanho documentado ($1.000/$250/$100)', () => {
  assert.equal(fp('funding-pips-std-100k').fundedRules.minWithdrawalUsd.value, 1000);
  assert.equal(fp('funding-pips-pro-100k').fundedRules.minWithdrawalUsd.value, 1000);
  assert.equal(fp('funding-pips-std-25k').fundedRules.minWithdrawalUsd.value, 250);
  assert.equal(fp('funding-pips-std-10k').fundedRules.minWithdrawalUsd.value, 100);
  assert.equal(fp('funding-pips-pro-10k').fundedRules.minWithdrawalUsd.value, 100);
});

// ---------------------------------------------------------------------------
// Verificação: o mais fraco governa
// ---------------------------------------------------------------------------

test('status de verificação: presets rebaixados a unverified e nada finge verified', () => {
  for (const f of all) {
    assert.equal(
      f.verificationStatus,
      'unverified',
      `${f.id}: campos materiais sem fonte campo-a-campo (preço e teto de saque) devem rebaixar o preset`
    );
    // regra do mais fraco: existe ao menos um campo material unverified/missing
    const material = [
      f.pricing.evaluationFee.status,
      f.fundedRules.maxPayoutUsd.status,
    ];
    assert.ok(
      material.some((s) => s === 'unverified' || s === 'missing'),
      `${f.id}: deveria ter campo material não-verificado`
    );
  }
});

test('campos unverified/missing carregam missingReason e data — nada oculto', () => {
  for (const f of all) {
    const entries = [
      ['pricing.evaluationFee', f.pricing.evaluationFee],
      ['pricing.resetFee', f.pricing.resetFee],
      ['eval.dailyLossLimit', f.evaluationRules.dailyLossLimit.amountUsd],
      ['funded.payoutCycleDays', f.fundedRules.payoutCycleDays],
      ['funded.profitSplitPct', f.fundedRules.profitSplitPct],
      ['funded.minProfitableDays', f.fundedRules.minProfitableDays],
      ['funded.minWithdrawalUsd', f.fundedRules.minWithdrawalUsd],
      ['funded.maxPayoutUsd', f.fundedRules.maxPayoutUsd],
      ['funded.maxWithdrawalPct', f.fundedRules.maxWithdrawalPct],
    ] as const;
    for (const [label, entry] of entries) {
      if (entry.status === 'verified') continue;
      assert.ok(entry.effectiveDate, `${f.id}:${label} sem data (effectiveDate)`);
      assert.ok(entry.missingReason, `${f.id}:${label} sem nota explicativa (missingReason)`);
    }
  }
});

test('teto de payout nulo ≠ ilimitado: nota registra silêncio contratual', () => {
  for (const f of all) {
    const cap = f.fundedRules.maxPayoutUsd;
    assert.equal(cap.value, null);
    assert.equal(cap.status, 'unverified');
    assert.ok(
      /sil.ncio contratual/i.test(cap.missingReason ?? ''),
      `${f.id}: nota deve registrar a incerteza`
    );
  }
});

test('reembolso: refundOnFirstPayout=false + refundOnPayoutNumber=4 só no Standard', () => {
  for (const id of ['funding-pips-std-100k', 'funding-pips-std-25k', 'funding-pips-std-10k'] as const) {
    const std = fp(id);
    assert.equal(std.fundedRules.refundOnFirstPayout.value, false, id);
    assert.equal(std.fundedRules.refundOnPayoutNumber?.value, 4, id);
  }
  for (const id of ['funding-pips-pro-100k', 'funding-pips-pro-10k'] as const) {
    const pro = fp(id);
    assert.equal(pro.fundedRules.refundOnFirstPayout.value, false, id);
    assert.notEqual(pro.fundedRules.refundOnPayoutNumber?.value, 4, id);
  }
});

// ---------------------------------------------------------------------------
// Conflitos visíveis e fail-closed
// ---------------------------------------------------------------------------

test('conflitos visíveis: operationalAlert presente em todos os 5 com a proibição de hedge', () => {
  for (const f of all) {
    assert.ok(f.operationalAlert, `${f.id}: operationalAlert ausente`);
    assert.ok(
      /hedge proibido \(T&C/i.test(f.operationalAlert),
      `${f.id}: alerta deve citar a proibição de hedge (T&C §9b)`
    );
    assert.ok(/só simulação/i.test(f.operationalAlert), `${f.id}: deve marcar hedge como simulação`);
  }
});

test('rótulo curado antigo preservado; a proibição não rebaixa a avaliação econômica', () => {
  for (const f of all) {
    const ratings = rateFirm(f);
    assert.equal(ratings.contractual, 'Incompatível', f.id);
    assert.equal(ratings.execution, 'Somente simulação', f.id);
    assert.equal(ratings.economic, f.evaluationFeeUsd / f.maxDrawdownUsd <= 0.075 ? 'Favorável' : 'Moderada', f.id);
    assert.equal(f.viability, 'Incompatível', f.id);
  }
});

test('fail-closed: campo material missing invalida o contrato para simulação', () => {
  const base = fp('funding-pips-std-100k');
  const broken: PropFirmPreset = {
    ...base,
    fundedRules: {
      ...base.fundedRules,
      profitSplitPct: { value: null, status: 'missing', effectiveDate: '2026-12-21', missingReason: 'teste' },
    },
  };
  const v = validateFirmContract(broken);
  assert.equal(v.isCompleteForSimulation, false);
  assert.ok(v.missingCriticalFields.length > 0);
});

test('fail-closed: resetFee missing não derruba simulação mas fica registrado', () => {
  for (const f of all) {
    assert.equal(f.pricing.resetFee.status, 'missing', f.id);
    assert.ok(f.pricing.resetFee.missingReason, `${f.id}: resetFee precisa da nota`);
  }
});

// ---------------------------------------------------------------------------
// Metadados imutáveis
// ---------------------------------------------------------------------------

test('versão do catálogo permanece intocada pela reconciliação FP (v5 e v6 vieram do piso pós-saque)', () => {
  // Proveniência (auditada em funding-pips-stage-h-reconciliation.md §N):
  // v3 era o valor em main/branch FP; v4 foi introduzido por 6ba835f (Stage C
  // LucidPro, transição intencional com BASE_CATALOG) na linhagem Stage H e
  // chegou aqui pelo merge documentado de 1ade564. A RECONCILIAÇÃO FP nunca
  // edita a constante; a v5 veio da correção autorizada do piso pós-saque e a v6 da evidência dela.
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v6');
});

test('catálogo global: 49 presets, outros firmantes sem efeito colateral', () => {
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  // nenhum preset alheio pode citar funding-pips
  for (const f of DEFAULT_PROP_FIRMS_2026) {
    if (f.firmId === 'funding-pips') continue;
    assert.ok(!f.id.includes('funding-pips'), `preset alheio contaminado: ${f.id}`);
    assert.ok(f.id !== 'funding-pips', 'firmId duplicado');
  }
});

test('permitidas estratégias refletem o T&C §9b: EA só como risk manager', () => {
  for (const f of all) {
    const text = f.evaluationRules.permittedStrategies.join(' | ');
    assert.ok(/risk manager/i.test(text), f.id);
    assert.ok(/hedging\/arbitragem\/latency proibidos/i.test(text), f.id);
  }
});
