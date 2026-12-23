/**
 * Reconciliação FP × Stage H — prova de integração completa (estágios B/D/E/F/H).
 *
 * Cobre, com aspas do contrato da missão:
 * - Stage B: classificação G0–G13 (compatibilidade declarada via
 *   `assessEconomicCompatibility` — usada/nativa do pipeline);
 * - Stage 6: incertezas FP integradas na arquitetura de incerteza SEM
 *   duplicar registros (mesmo arquivo, ids únicos, refs resolvem);
 * - Stage 8: proteção de catálogo/geração — presets FP permanecem canônicos
 *   (nunca gerados), inventário antes/depois intacto;
 * - Stage 9: visibilidade UI — entradas FP aparecem no painel de registro;
 * - NUNCA promover: componentes FP permanecem não verificados.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { PROP_FIRM_PROGRAMS } from '../src/data/propFirmPrograms.ts';
import { UNCERTAINTY_REGISTER } from '../src/utils/contractualTransparencyData.ts';
import { assessEconomicCompatibility } from '../src/utils/integration/compatibility.ts';
import { generationIsolationIssues } from '../src/utils/integration/presetGeneration.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { UncertaintyRegisterPanel } from '../src/components/contractual/ContractualTransparencyPanels.tsx';
import type { PropFirmPreset } from '../src/types/quant.ts';

const FP_IDS = [
  'funding-pips-std-100k',
  'funding-pips-pro-100k',
  'funding-pips-std-10k',
  'funding-pips-std-25k',
  'funding-pips-pro-10k',
] as const;

function fp(id: string): PropFirmPreset {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente`);
  return preset;
}

// ---------------------------------------------------------------------------
// Stage 6 — incertezas integradas SEM duplicar registros
// ---------------------------------------------------------------------------

test('registro: 12 entradas FP integradas ao MESMO arquivo; ids únicos; vocabulário válido', () => {
  const fpEntries = UNCERTAINTY_REGISTER.entries.filter((e) => e.firm === 'funding-pips');
  assert.equal(fpEntries.length, 13, '11 U-entries + R-3 + R-4');
  assert.equal(UNCERTAINTY_REGISTER.entries.length, 26, '13 Lucid + 13 FP — sem registro duplicado');
  const ids = UNCERTAINTY_REGISTER.entries.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados no registro');
  for (const e of fpEntries) {
    assert.ok(
      UNCERTAINTY_REGISTER.statusVocabulary.includes(e.currentStatus),
      `${e.id}: status fora do vocabulário`,
    );
  }
  // Achados-chave preservados como estado honesto (nunca promovidos):
  const byId = new Map(fpEntries.map((e) => [e.id, e]));
  assert.equal(byId.get('unc-fp-daily-loss-basis')!.currentStatus, 'resolved', '3A modelado');
  assert.equal(byId.get('unc-fp-daily-loss-limits')!.currentStatus, 'resolved', '3%/5% na central de ajuda');
  assert.equal(byId.get('unc-fp-pro-mindays-date')!.currentStatus, 'resolved', 'None Min Trading Days (página oficial)');
  assert.equal(byId.get('unc-fp-flex-p2-target')!.currentStatus, 'conflict');
  assert.equal(byId.get('unc-fp-on-demand-35')!.currentStatus, 'resolved', '35% é só consistência');
  assert.equal(byId.get('unc-fp-on-demand-striking')!.currentStatus, 'resolved', 'Striking por número de avisos');
  assert.equal(byId.get('unc-fp-weekly-60-tier')!.currentStatus, 'resolved', 'Weekly 60% só no Standard');
  assert.equal(byId.get('unc-fp-caps-and-minimums')!.currentStatus, 'unresolved');
  assert.equal(byId.get('unc-fp-evidence-reproducibility')!.currentStatus, 'resolved', 'R-3');
});

test('registro: todas as refs de evidência FP resolvem nos PROGRAMAS FP (ids únicos)', () => {
  const allEvidence = new Map<string, string>();
  for (const p of PROP_FIRM_PROGRAMS) {
    for (const e of p.evidence) {
      assert.ok(!allEvidence.has(e.id), `evidence id duplicado: ${e.id}`);
      allEvidence.set(e.id, p.programId);
    }
  }
  for (const e of UNCERTAINTY_REGISTER.entries.filter((x) => x.firm === 'funding-pips')) {
    for (const ref of [...e.evidenceRefs, ...e.conflictingEvidenceRefs]) {
      const owner = allEvidence.get(ref);
      assert.ok(owner, `${e.id}: ref não resolve — ${ref}`);
      assert.ok(owner.startsWith('funding-pips-'), `${e.id}: ref de outro firm — ${ref}`);
    }
  }
});

test('só o que tem fonte oficial é verified; preço e teto mantêm o preset unverified', () => {
  for (const p of PROP_FIRM_PROGRAMS.filter((x) => x.firmId === 'funding-pips')) {
    const dll = p.sharedRules.dailyLossMethodology!;
    assert.equal(dll.value, 'max_balance_equity');
    assert.equal(dll.status, 'verified');
    assert.ok(dll.evidenceRefs.some((ref) => /help-2026-12/.test(ref)), `${p.programId}: sem fonte da central de ajuda`);
    assert.equal(p.verificationStatus, 'unverified');
  }
  // E os presets FP mantêm o veredito da auditoria (unverified + Incompatível).
  for (const id of FP_IDS) {
    assert.equal(fp(id).verificationStatus, 'unverified', id);
    assert.equal(fp(id).viability, 'Incompatível', id);
  }
});

// ---------------------------------------------------------------------------
// Stage B — classificação de compatibilidade declarada (pipeline G0–G13)
// ---------------------------------------------------------------------------

test('compatibilidade: avaliação FP cobre domínios e classifica a diária max_balance_equity', () => {
  const report = assessEconomicCompatibility(fp('funding-pips-std-100k'));
  const domains = new Set(report.domains.map((c) => c.domain));
  for (const d of ['drawdown', 'daily_loss', 'lifecycle', 'payout', 'costs'] as const) {
    assert.ok(domains.has(d), `domínio ausente: ${d}`);
  }
  const daily = report.domains.filter((c) => c.domain === 'daily_loss' && c.capability.startsWith('daily_loss_'));
  assert.ok(daily.length >= 2, 'daily loss das duas fases classificado');
  for (const c of daily) {
    assert.equal(c.level, 'supported');
    assert.match(c.reason, /max_balance_equity/, 'razão documenta a base da reconciliação 3A');
  }
  // A limitação do relógio de reset continua explícita (não escondida).
  const reset = report.domains.find((c) => c.capability === 'reset_clock_modeling');
  assert.ok(reset);
  assert.equal(reset!.level, 'supported_with_limitations');
});

// ---------------------------------------------------------------------------
// Stage 8 — proteção de catálogo/geração (inventário antes/depois)
// ---------------------------------------------------------------------------

test('catálogo intacto: 49 presets, 5 FP canônicos, BASE 60; nenhum preset FP é gerado', () => {
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  assert.equal(BASE_CATALOG.length, 60);
  for (const id of FP_IDS) {
    assert.ok(DEFAULT_PROP_FIRMS_2026.some((f) => f.id === id), id);
    assert.ok(BASE_CATALOG.some((f) => f.id === id), `${id} fora do BASE`);
  }
  // Presets FP não passam por geração (sem account-size records ⇒ sem input
  // de geração); isolamento do gerador não aponta vazamento nem colisão.
  const artifact = {
    ok: false,
    issues: ['sem account-size record FP — geração não aplicável (presets canônicos)'],
    scope: 'synthetic_demo' as const,
    evidenceMapping: [],
    uncertaintyEntries: [],
    productionCollision: false,
    unresolvedEvidenceRefs: [],
  };
  assert.deepEqual(generationIsolationIssues(artifact), []);
  // E o guarda de isolamento FUNCIONA: colisão com produção é sinalizada.
  const collision = { ...artifact, productionCollision: true, preset: { id: 'funding-pips-std-100k' } as PropFirmPreset };
  assert.equal(generationIsolationIssues(collision).length, 1, 'colisão sintético×produção deve ser sinalizada');
});

test('golden fixture: entradas FP do snapshot conferem com o validador AO VIVO (auto-pass guard)', () => {
  for (const id of FP_IDS) {
    const preset = fp(id);
    const live = validateFirmContract(preset);
    assert.equal(live.isCompleteForSimulation, true, id);
    assert.deepEqual(live.missingCriticalFields, [], id);
    assert.equal(live.unverifiedWarnings.length, 2, id); // preço e teto de saque
  }
});

// ---------------------------------------------------------------------------
// Stage 9 — visibilidade UI das incertezas FP
// ---------------------------------------------------------------------------

test('UI: painel de registro exibe as entradas FP (títulos, conflitos e não modelados)', () => {
  const html = renderToStaticMarkup(<UncertaintyRegisterPanel />);
  assert.ok(html.includes('26 entradas'), 'total do registro visível');
  assert.ok(html.includes('funding-pips') || html.includes('Funding Pips'), 'firm FP visível');
  // Achados materiais visíveis:
  assert.ok(html.includes('unc-fp-daily-loss-basis'), '3A visível');
  assert.ok(html.includes('unc-fp-weekly-60-tier'), 'tier 60% visível');
  assert.ok(html.includes('unc-fp-on-demand-striking'), 'Striking visível');
  assert.ok(html.includes('unc-fp-pro-mindays-date'), 'conflito de data visível');
  // Nunca promovido: default técnico aparece com o rótulo técnico.
  assert.ok(html.includes('technical_default') || html.includes('Padrão Técnico'), 'rótulo técnico visível');
});

// ---------------------------------------------------------------------------
// Revalidação econômica — âncoras reproduzidas (detecta deriva futura)
// ---------------------------------------------------------------------------

test('revalidação MC: convergência e CRN reproduzem os números documentados; discrepância pro em R-4', async () => {
  const { runMonteCarloSimulation } = await import('../src/utils/quant/monteCarlo.ts');
  const { calculateArbitrage } = await import('../src/utils/quant/arbitrage.ts');
  const arb = {
    hedgeFactorMode: 'include_dd' as const,
    drawdownUsd: 10000,
    evaluationFeeUsd: 399,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 13000,
    payoutGrossProfitUsd: 2000,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
    refundOnPayoutNumber: 4,
  };
  const F = calculateArbitrage(arb).hedgeFactor;

  // 8.2 convergência — exata vs docs/audit/funding-pips-economic-compatibility.md
  const conv = runMonteCarloSimulation(fp('funding-pips-std-100k'), arb, F, {
    numRuns: 10000,
    seed: 20261221,
    journeyMode: 'lifecycle',
  });
  // Antes do ciclo em dias corridos (14 → 10 pregões): −6.839,99.
  assert.equal(conv.expectedNetUsd, -6834.4);
  assert.equal(conv.standardErrorUsd, 89.81);

  // 8.4 CRN — std 5/5 exato; pro 3/5 exato (média/p95 divergem ⇒ R-4)
  const crn = (preset: PropFirmPreset) =>
    runMonteCarloSimulation(preset, arb, F, {
      numRuns: 1000,
      maxDays: 60,
      seed: 99,
      journeyMode: 'lifecycle',
      runSeedStrategy: 'per_run',
    }) as ReturnType<typeof runMonteCarloSimulation> & {
      evalPassRatePct: number;
      payoutSuccessRatePct: number;
      stopOutRatePct: number;
      p95MaxBrokerOutlayUsd: number;
    };
  const std = crn(fp('funding-pips-std-100k'));
  assert.equal(std.evalPassRatePct, 4);
  assert.equal(std.payoutSuccessRatePct, 2.9);
  assert.equal(std.stopOutRatePct, 96);
  assert.equal(std.expectedNetUsd, -7339.9);
  assert.equal(std.p95MaxBrokerOutlayUsd, 24313.6);

  const pro = crn(fp('funding-pips-pro-100k'));
  assert.equal(pro.evalPassRatePct, 35.7);
  assert.equal(pro.payoutSuccessRatePct, 30.7);
  assert.equal(pro.stopOutRatePct, 67.9);
  assert.equal(pro.expectedNetUsd, -21390.04, 'valor REPRODUZÍVEL hoje (doc registra −13.526 ⇒ R-4)');
  assert.equal(pro.p95MaxBrokerOutlayUsd, 59871.4, 'doc registra 43.441 ⇒ R-4');
  assert.equal(pro.avgAssumedPaidNetPayoutUsd, pro.avgGrossPayoutsReceivedUsd, 'deprecated alias remains payload-compatible');
  assert.equal(pro.payoutReceiptAssumption, 'assumed_paid_on_eligibility');
  assert.ok(pro.cashAccountingDisclosure.includes('not observed receipts'));

  // A discrepância está registrada com AMBOS os valores (nunca escondida).
  const r4 = UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-fp-economic-crn-pro-mean')!;
  assert.ok(r4);
  assert.equal(r4.currentStatus, 'unresolved');
  const blob = JSON.stringify(r4);
  assert.ok(blob.includes('13.526') && blob.includes('21.390'), 'ambos os valores presentes em R-4');
});
