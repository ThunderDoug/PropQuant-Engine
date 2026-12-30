/**
 * Stage E · Registro de incerteza contratual + resoluções E1/E2 + cenários.
 *
 * Objetivos (escopo da Stage E — NÃO é release):
 *  E1. Conflito de consistência do Daily classificado (Outcome D — sem arbitragem).
 *  E2. Tiers de payout do Direct representados como estrutura com evidências e
 *       intervalos NÃO resolvidos (ausência NUNCA vira ilimitado).
 *  E3. Registro central `contractual-uncertainty-register.json` (≥5 entradas,
 *       schema completo, refs resolvem, presets ⊆ catálogo).
 *  E4. Cenários de sensibilidade FORA dos presets (A/B/C hypothetical; Daily40/50;
 *       apenas cenário documentado é contractual=true).
 *  E5. Auditoria do modelo de status + regressão cross-program + integridade
 *       do catálogo (60) e da versão (v4 sem release).
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { BASE_CATALOG } from '../src/data/catalogBase';
import { PROP_FIRM_PROGRAMS } from '../src/data/propFirmPrograms';
import { LUCID_DAILY_PROGRAM, LUCID_DAILY_PRESETS } from '../src/data/stageC/luciddaily';
import { LUCID_DIRECT_PRESETS, LUCID_DIRECT_PROGRAM, LUCID_DIRECT_PAYOUT_TIERS } from '../src/data/stageC/lucidDirect';
import { LUCID_PRO_PRESETS } from '../src/data/stageC/lucidTrading';
import { LUCID_FLEX_PRESETS } from '../src/data/stageC/lucidFlex';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage';
import { LUCID_DIRECT_SIZE_RECORDS } from '../src/data/stageC/lucidDirect';

interface RegisterEntry {
  id: string;
  firm: string;
  program: string;
  accountSize: number | null;
  facet: string;
  field: string;
  currentStatus: string;
  question: string;
  evidenceRefs: string[];
  conflictingEvidenceRefs: string[];
  affectedPresetIds: string[];
  financialImpact: string;
  operationalImpact: string;
  resolutionOptions: { option: string; description: string; status: string }[];
  resolutionDecision: string;
  decisionRationale: string;
  lastVerifiedAt: string;
  nextAction: string;
  ownerStatus: string;
}

interface Register {
  registerId: string;
  stage: string;
  statusVocabulary: string[];
  entries: RegisterEntry[];
  sensitivityScenarios: {
    id: string;
    relatedEntryIds: string[];
    assumption: string;
    contractual: boolean;
    expectedFinancialEffect: string;
    evidenceLimitations: string;
    prohibited: string;
  }[];
  rules: string[];
}

const register: Register = JSON.parse(
  readFileSync('docs/audit/contractual-uncertainty-register.json', 'utf8'),
);
const REQUIRED_ENTRY_FIELDS: (keyof RegisterEntry)[] = [
  'id', 'firm', 'program', 'accountSize', 'facet', 'field', 'currentStatus', 'question',
  'evidenceRefs', 'conflictingEvidenceRefs', 'affectedPresetIds', 'financialImpact',
  'operationalImpact', 'resolutionOptions', 'resolutionDecision', 'decisionRationale',
  'lastVerifiedAt', 'nextAction', 'ownerStatus',
];
const ALL_EVIDENCE = new Map<string, string>();
for (const p of PROP_FIRM_PROGRAMS) for (const e of p.evidence) ALL_EVIDENCE.set(e.id, p.programId);
const BASE_IDS = new Set(BASE_CATALOG.map((p) => p.id));

// ---------------------------------------------------------------------------
// E3 · registro central
// ---------------------------------------------------------------------------

const RECHECKED = new Set([
  'unc-fp-caps-and-minimums',
  'unc-fp-daily-loss-limits',
  'unc-fp-evidence-reproducibility',
  'unc-fp-on-demand-35',
  'unc-fp-on-demand-striking',
  'unc-fp-pro-mindays-date',
  'unc-fp-weekly-60-tier',
  'unc-luciddaily-eval-consistency',
  'unc-lucidpro-25k-dll',
]);

test('E3a · registro: identidade, ≥5 entradas, schema completo, vocabulário, ids únicos', () => {
  assert.equal(register.registerId, 'lucid-contractual-uncertainty-register');
  assert.equal(register.stage, 'E');
  assert.ok(register.entries.length >= 5, `esperado ≥5 entradas, obtido ${register.entries.length}`);
  assert.deepEqual(register.statusVocabulary, ['conflict', 'missing', 'technical_default', 'unresolved', 'resolved']);
  const seen = new Set<string>();
  for (const e of register.entries) {
    for (const f of REQUIRED_ENTRY_FIELDS) {
      assert.ok(f in e, `${e.id}: campo obrigatório ausente — ${f}`);
    }
    assert.ok(!seen.has(e.id), `id duplicado: ${e.id}`);
    seen.add(e.id);
    assert.ok(['lucid-trading', 'funding-pips'].includes(e.firm), `${e.id}: firm desconhecido — ${e.firm}`);
    assert.ok(register.statusVocabulary.includes(e.currentStatus), `${e.id}: status inválido ${e.currentStatus}`);
    // Finalização: só o que foi reconferido nas fontes oficiais mudou de data.
    const checkedAt = RECHECKED.has(e.id) ? '2026-12-22' : e.firm === 'funding-pips' ? '2026-12-21' : '2026-12-10';
    assert.equal(e.lastVerifiedAt, checkedAt, e.id);
    assert.ok(e.question.length > 20, `${e.id}: question curta demais`);
    assert.ok(e.decisionRationale.length > 30, `${e.id}: rationale curto demais`);
    assert.ok(e.financialImpact.length > 30, `${e.id}: financialImpact ausente`);
    assert.ok(e.operationalImpact.length > 20, `${e.id}: operationalImpact ausente`);
    assert.ok(e.nextAction.length > 10, `${e.id}: nextAction ausente`);
    assert.ok(Array.isArray(e.resolutionOptions) && e.resolutionOptions.length >= 2, `${e.id}: resolutionOptions <2`);
    for (const o of e.resolutionOptions) {
      assert.ok(o.option && o.description && o.status, `${e.id}: resolutionOption incompleta`);
    }
  }
});

test('E3b · registro: refs de evidência resolvem nos programas; presets ⊆ catálogo', () => {
  for (const e of register.entries) {
    const all = [...e.evidenceRefs, ...e.conflictingEvidenceRefs];
    for (const ref of all) {
      assert.ok(ALL_EVIDENCE.has(ref), `${e.id}: evidenceRef não resolve — ${ref}`);
    }
    // Proibido promover status do código pelo registro: entrada "resolved" não
    // altera o estado do preset — apenas documenta a decisão.
    for (const pid of e.affectedPresetIds) {
      assert.ok(BASE_IDS.has(pid), `${e.id}: affectedPreset inexistente — ${pid}`);
    }
    // Presets afetados devem existir no catálogo (programa coberto pelo id do preset).
    for (const pid of e.affectedPresetIds) {
      assert.ok(pid.startsWith(`${e.firm}-`), `${e.id}: preset fora do firm — ${pid}`);
    }
  }
});

test('E3c · registro: cobertura dos programas (todos os4 presentes; status coerentes)', () => {
  const programs = new Set(register.entries.map((e) => e.program));
  for (const p of ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect']) {
    assert.ok(programs.has(p), `registro sem entrada para ${p}`);
  }
  const daily = register.entries.filter((e) => e.program === 'luciddaily');
  assert.ok(daily.some((e) => e.currentStatus === 'conflict'), 'Daily sem entrada de conflito');
  assert.ok(daily.some((e) => e.currentStatus === 'technical_default'), 'Daily sem entrada de technical_default');
  assert.ok(daily.some((e) => e.currentStatus === 'missing'), 'Daily sem entrada de missing');
  const direct = register.entries.filter((e) => e.program === 'luciddirect');
  assert.ok(direct.some((e) => e.currentStatus === 'unresolved'), 'Direct sem entrada unresolved');
  assert.ok(direct.some((e) => e.currentStatus === 'resolved'), 'Direct sem entrada resolved (MLL25K)');
});

// ---------------------------------------------------------------------------
// E1 · conflito Daily — Outcome D, sem arbitragem
// ---------------------------------------------------------------------------

test('E1 · Daily: Outcome D registrado, conflito preservado,0 presets, sem arbitragem', () => {
  const entry = register.entries.find((e) => e.id === 'unc-luciddaily-eval-consistency')!;
  assert.ok(entry, 'entrada do conflito Daily ausente');
  assert.equal(entry.currentStatus, 'conflict');
  assert.equal(entry.ownerStatus, 'pending_user_decision');
  assert.match(entry.resolutionDecision, /Outcome D/);
  assert.match(entry.decisionRationale, /cronologia/i);
  // Nenhuma arbitragem: a decisão não adota A, B ou C.
  const adopted = entry.resolutionOptions.filter((o) => o.status.startsWith('ADOPTED'));
  assert.equal(adopted.length, 1, 'esperava exat1 opção adotada (D)');
  assert.match(adopted[0]!.option, /^D/);
  for (const forbidden of ['superseded', 'obsolet', 'a fonte mais recente', 'predomina']) {
    assert.ok(!entry.resolutionDecision.toLowerCase().includes(forbidden), `decisão contém ${forbidden}`);
  }
  // Estado do programa intacto.
  assert.equal(LUCID_DAILY_PROGRAM.verificationStatus, 'conflict');
  assert.equal(LUCID_DAILY_PRESETS.length, 0, 'Daily deve continuar com0 presets');
  assert.ok(LUCID_DAILY_PRESETS.length === 0 && BASE_IDS.size === 60);
  // Interpretations I1-I3 rejeitadas, I4 pendente documentadas.
  assert.match(entry.decisionRationale, /I4|não resolvida/i);
});

// ---------------------------------------------------------------------------
// E2 · tiers de payout Direct
// ---------------------------------------------------------------------------

test('E2a · artefato de tiers:12 linhas; verified para1-5; [6,∞) unresolved capUsd null', () => {
  assert.equal(LUCID_DIRECT_PAYOUT_TIERS.length, 12, '4 tamanhos ×3 intervalos');
  const sizes = [25000, 50000, 100000, 150000];
  for (const size of sizes) {
    const rows = LUCID_DIRECT_PAYOUT_TIERS.filter((t) => t.accountSize === size);
    assert.equal(rows.length, 3);
    const [t1, t2, t6] = rows;
    assert.equal(t1!.fromRequest, 1);
    assert.equal(t1!.toRequest, 3);
    assert.equal(t1!.status, 'verified');
    assert.equal(t2!.fromRequest, 4);
    assert.equal(t2!.toRequest, 5);
    assert.equal(t2!.status, 'verified');
    assert.equal(t6!.fromRequest, 6);
    assert.equal(t6!.toRequest, null, 'intervalo6+ deve ser aberto');
    assert.equal(t6!.capUsd, null, 'cap não publicado = null (NUNCA ilimitado)');
    assert.equal(t6!.status, 'unresolved');
    assert.ok(t6!.evidenceRefs.length >= 3, 'tiers6+ devem referenciar as3 fontes (payouts, live-new, live-legacy)');
    assert.ok(t1!.evidenceRefs.every((r) => ALL_EVIDENCE.has(r)));
    assert.ok(t6!.evidenceRefs.every((r) => ALL_EVIDENCE.has(r)));
    assert.ok(!JSON.stringify(LUCID_DIRECT_PAYOUT_TIERS).includes('unlimited'), 'string "unlimited" proibida');
  }
});

test('E2b · tiers verificados casam com os caps dos registros (tier1) e evidência payouts', () => {
  for (const size of [25000, 50000, 100000, 150000]) {
    const rec = LUCID_DIRECT_SIZE_RECORDS.find((r) => r.key.accountSize === size)!;
    const recordCap = rec.funded.maxPayoutUsd.value;
    const tierRow = LUCID_DIRECT_PAYOUT_TIERS.find((t) => t.accountSize === size && t.fromRequest === 1)!;
    assert.equal(tierRow.capUsd, recordCap, `${size}: cap do tier1 difere do registro`);
    assert.equal(tierRow.status, 'verified');
    assert.ok(tierRow.evidenceRefs.includes('ev-luciddirect-payouts-12890164'));
  }
});

test('E2c · entrada do registro tiers6+: unresolved, fontes legado+atual, sub-abertos declarados', () => {
  const entry = register.entries.find((e) => e.id === 'unc-luciddirect-payout-tier-6plus')!;
  assert.ok(entry);
  assert.equal(entry.currentStatus, 'unresolved');
  assert.ok(entry.evidenceRefs.includes('ev-luciddirect-live-new-16558826'));
  assert.ok(entry.evidenceRefs.includes('ev-luciddirect-live-legacy-13425070'));
  assert.ok(entry.evidenceRefs.includes('ev-luciddirect-payouts-12890164'));
  assert.match(entry.resolutionDecision, /UNRESOLVED-NOT-UNLIMITED/);
  assert.match(`${entry.resolutionDecision} ${entry.question}`, /NUNCA interpretar como ilimitado|ilimitado/i);
  const prohibited = entry.resolutionOptions.find((o) => o.status === 'prohibited');
  assert.ok(prohibited, 'opção C (assumir ilimitado) deve existir como prohibited');
  // Presets Direct afetados = os4, nenhum com campo pós-5º inventado.
  assert.equal(entry.affectedPresetIds.length, 4);
  for (const p of LUCID_DIRECT_PRESETS) {
    assert.ok(entry.affectedPresetIds.includes(p.id));
  }
  // Estrutura atual: máximo5 → evidência nova presente no programa.
  assert.ok(ALL_EVIDENCE.has('ev-luciddirect-live-new-16558826'));
  assert.ok(ALL_EVIDENCE.has('ev-luciddirect-live-legacy-13425070'));
  assert.equal(LUCID_DIRECT_PROGRAM.evidence.length, 12);
});

// ---------------------------------------------------------------------------
// E4 · cenários de sensibilidade (fora dos presets)
// ---------------------------------------------------------------------------

test('E4a · cenários: apenas o documentado é contractual=true; A/B/C e Daily são hipotéticos', () => {
  const byId = new Map(register.sensitivityScenarios.map((s) => [s.id, s]));
  assert.ok(byId.size >= 4, `esperado ≥4 cenários, obtido ${byId.size}`);
  for (const id of ['scen-daily-consistency-40', 'scen-daily-consistency-50', 'scen-direct-tier-a', 'scen-direct-tier-b', 'scen-direct-tier-c']) {
    const s = byId.get(id);
    assert.ok(s, `cenário ${id} ausente`);
    assert.equal(s!.contractual, false, `${id} deve ser hipotético (contractual=false)`);
    assert.ok(s!.assumption.length > 30);
    assert.ok(s!.evidenceLimitations.length > 20, `${id} sem limitationes`);
    assert.ok(s!.prohibited.length > 10, `${id} sem proibições`);
  }
  const documented = byId.get('scen-direct-documented-structure')!;
  assert.ok(documented, 'cenário documentado ausente');
  assert.equal(documented.contractual, true);
  assert.match(documented.expectedFinancialEffect, /3×t1\+2×t2|3×t1/);
  // Cenário C explicita unbounded hipotético.
  const c = byId.get('scen-direct-tier-c')!;
  assert.match(c.expectedFinancialEffect, /ilimitado|unbounded/i);
  assert.match(c.prohibited, /PROIBIDO/);
  // Nenhum cenário referencia ou altera presets (fora dos presets).
  const ids = JSON.stringify(register.sensitivityScenarios);
  assert.ok(!ids.includes('"affectedPresetIds"'), 'cenários não devem ter affectedPresetIds');
});

test('E4b · aritmética dos cenários Direct confere com os caps oficiais', () => {
  // Caps tier1/tier2 oficiais:25K1000/1000 ·50K2000/2500 ·100K2500/3000 ·150K3000/3500.
  const caps: Record<number, [number, number]> = {
    25000: [1000, 1000], 50000: [2000, 2500], 100000: [2500, 3000], 150000: [3000, 3500],
  };
  for (const [sizeStr, [t1, t2]] of Object.entries(caps)) {
    const size = Number(sizeStr);
    const tierRows = LUCID_DIRECT_PAYOUT_TIERS.filter((t) => t.accountSize === size);
    assert.equal(tierRows[0]!.capUsd, t1);
    assert.equal(tierRows[1]!.capUsd, t2);
    // Cenário A (5×t1) e documentado (3×t1+2×t2) — valores esperados verificados contra a tabela.
    const a = 5 * t1;
    const documented = 3 * t1 + 2 * t2;
    assert.ok(a <= documented + 1000, `${size}: cenário A não pode exceder o documentado por mais de$1000`);
    assert.ok(documented >= a, `${size}: documentado ≥ A`);
    // Cenário B (documentado + t2) é maior, mas continua limitado.
    const b = documented + t2;
    assert.ok(b > documented && b < Infinity);
  }
  // Valores batem com o texto do cenário documentado.
  const docScenario = register.sensitivityScenarios.find((s) => s.id === 'scen-direct-documented-structure')!;
  assert.match(docScenario.expectedFinancialEffect, /\$5\.000/);
  assert.match(docScenario.expectedFinancialEffect, /\$11\.000/);
  assert.match(docScenario.expectedFinancialEffect, /\$13\.500/);
  assert.match(docScenario.expectedFinancialEffect, /\$16\.000/);
});

// ---------------------------------------------------------------------------
// E5 · modelo de status + regressão cross-program + guarda de release
// ---------------------------------------------------------------------------

test('E5a · modelo de status: enum de código intacto (sem extensão silenciosa) + mapeamento no registro', () => {
  // O enum de código NÃO foi estendido com not_applicable (Stage E apenas registra).
  // Qualquer entrada not_applicable do briefing é mapeada via statusVocabularyNotes.
  assert.ok(register.statusVocabulary.includes('resolved'));
  assert.ok(typeof (register as unknown as { statusVocabularyNotes?: string }).statusVocabularyNotes === 'string');
  const notes = (register as unknown as { statusVocabularyNotes: string }).statusVocabularyNotes;
  assert.match(notes, /not_applicable/);
  // Regras do registro presentes (cronologia proibida, ilimitado proibido).
  assert.ok(register.rules.some((r) => /cronologia/.test(r)));
  assert.ok(register.rules.some((r) => /ilimitado/.test(r)));
});

test('E5b · regressão cross-program:6 programas (4 Lucid + 2 FP),61 evidências,60 presets, Daily0, v6 sem release', () => {
  // 11/9/11/12 = Lucid (Stage C+E); 7/7 = Funding Pips (reconciliação 2026-12-21).
  assert.deepEqual(PROP_FIRM_PROGRAMS.map((p) => p.evidence.length), [12, 10, 11, 12, 8, 8]);
  const allIds = new Set(PROP_FIRM_PROGRAMS.flatMap((p) => p.evidence.map((e) => e.id)));
  assert.equal(allIds.size, 61, 'ids globais únicos');
  assert.equal(BASE_CATALOG.length, 60);
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  assert.equal(LUCID_PRO_PRESETS.length + LUCID_FLEX_PRESETS.length + LUCID_DIRECT_PRESETS.length, 11);
  // v5 = correção do piso pós-saque, v6 = evidência dela; Stage E não mudou a versão.
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v6');
  // Daily permanece conflict; Direct verified; nada promovido silenciosamente.
  assert.equal(LUCID_DAILY_PROGRAM.verificationStatus, 'conflict');
  assert.equal(LUCID_DIRECT_PROGRAM.verificationStatus, 'verified');
});

test('E5c · entradas needs_user_authorization: Pro/Flex intactos (registro não altera presets)', () => {
  const auth = register.entries.filter((e) => e.ownerStatus === 'needs_user_authorization');
  assert.ok(auth.length >= 2, 'esperava entradas de refund Pro e Flex aguardando autorização');
  for (const e of auth) {
    assert.match(e.resolutionDecision, /unverified|nenhum preset|não altera/i);
    assert.ok(['lucidpro', 'lucidflex'].includes(e.program));
  }
  // Registros Pro/Flex inalterados: contagens de evidência e presets.
  const pro = PROP_FIRM_PROGRAMS.find((p) => p.programId === 'lucidpro')!;
  const flex = PROP_FIRM_PROGRAMS.find((p) => p.programId === 'lucidflex')!;
  assert.equal(pro.evidence.length, 12);
  assert.equal(flex.evidence.length, 10);
  assert.equal(LUCID_PRO_PRESETS.length, 3);
  assert.equal(LUCID_FLEX_PRESETS.length, 4);
});
