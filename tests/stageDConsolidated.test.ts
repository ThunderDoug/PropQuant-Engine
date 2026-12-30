/**
 * Stage D · Auditoria consolidada dos4 programas (60 entradas do catálogo).
 *
 * Objetivos (escopo da auditoria — NÃO é release):
 *  1. Auditar as60 entradas (completude, unicidade, identidade).
 *  2. Verificar regras shared vs program-specific (precedência + sem vazamento).
 *  3. Reconciliar referências de evidência e coverage.
 *  4. Revisar a divergência MLL $25K do LucidDirect.
 *  5. Verificar modelagem de ciclo de payout e tiers não resolvidos.
 *  6. Preservar o conflito de consistência do LucidDaily.
 *  7. Testar isolamento cross-program.
 *  8. (Relatório) prontidão para v4 — guarda: versão NÃO muda nesta etapa.
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { BASE_CATALOG } from '../src/data/catalogBase';
import {
  ACCOUNT_SIZE_CONTRACT_RECORDS,
  CONTRACTUAL_COVERAGE,
  PROP_FIRM_PROGRAMS,
} from '../src/data/propFirmPrograms';
import { LUCID_PRO_PRESETS, LUCID_TRADING_FIRM } from '../src/data/stageC/lucidTrading';
import { LUCID_FLEX_PRESETS } from '../src/data/stageC/lucidFlex';
import { LUCID_DAILY_PRESETS, LUCID_DAILY_PROGRAM, LUCID_DAILY_SIZE_RECORDS } from '../src/data/stageC/luciddaily';
import { LUCID_DIRECT_PRESETS, LUCID_DIRECT_PROGRAM, LUCID_DIRECT_SIZE_RECORDS } from '../src/data/stageC/lucidDirect';
import { SHARED_RULE_FACETS, resolveContractualRecord } from '../src/utils/contractualResolver';
import { buildEvidenceIndex as buildIndex } from '../src/utils/contractualCatalog';
import { validateFirmContract } from '../src/utils/contractual';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage';

const PROGRAM_MODULES = [
  { id: 'lucidpro', presets: LUCID_PRO_PRESETS, records: ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'lucidpro') },
  { id: 'lucidflex', presets: LUCID_FLEX_PRESETS, records: ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'lucidflex') },
  { id: 'luciddaily', presets: LUCID_DAILY_PRESETS, records: ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'luciddaily') },
  { id: 'luciddirect', presets: LUCID_DIRECT_PRESETS, records: ACCOUNT_SIZE_CONTRACT_RECORDS.filter((r) => r.key.programId === 'luciddirect') },
];

// ---------------------------------------------------------------------------
// Objetivo 1 — auditoria das60 entradas
// ---------------------------------------------------------------------------

test('D1 · catálogo:60 entradas, ids únicos, completude estrita e composição verificável', () => {
  assert.equal(BASE_CATALOG.length, 60);
  const ids = BASE_CATALOG.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados no catálogo');

  // Completude estrita: as PAs Apex não têm taxa de ativação publicada e a
  // UProfit 25K não tem drawdown Funded publicado. Nenhum valor é inventado.
  const expectedIncomplete = ['apex-50k-eod-pa', 'uprofit-25k-eod', 'apex-25k-eod'];
  const incomplete = BASE_CATALOG.filter((preset) => !validateFirmContract(preset).isCompleteForSimulation);
  assert.deepEqual(incomplete.map((preset) => preset.id), expectedIncomplete);
  for (const preset of BASE_CATALOG) {
    const v = validateFirmContract(preset);
    if (preset.id === 'uprofit-25k-eod') {
      assert.ok(v.missingCriticalFields.some((field) => field.includes('Drawdown Máximo (Funded)')), preset.id);
    } else if (expectedIncomplete.includes(preset.id)) {
      assert.ok(v.missingCriticalFields.some((field) => field.includes('Taxa de Ativação Funded')), preset.id);
    } else {
      assert.equal(v.isCompleteForSimulation, true, `${preset.id}: ${v.missingCriticalFields.join(' | ')}`);
    }
  }

  // Composição:49 golden (Stage0) +3 Pro +4 Flex +0 Daily +4 Direct.
  const baseline = JSON.parse(readFileSync('docs/audit/stage0-account-size-baseline.json', 'utf8'));
  const goldenIds: string[] = baseline.catalog.ids;
  assert.equal(goldenIds.length, 49);
  const stageCIds = ids.filter((id) => id.startsWith('lucid-trading-'));
  const goldenSet = new Set(goldenIds);
  for (const id of goldenIds) assert.ok(ids.includes(id), `golden ausente: ${id}`);
  for (const id of stageCIds) assert.ok(!goldenSet.has(id), `preset Stage C colide com golden: ${id}`);
  assert.equal(stageCIds.length, 11, 'Stage C deve ter11 presets (3+4+0+4)');
  assert.equal(LUCID_PRO_PRESETS.length, 3);
  assert.equal(LUCID_FLEX_PRESETS.length, 4);
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  assert.equal(LUCID_DIRECT_PRESETS.length, 4);

  // Identidade:4-tuple firmId+programId+accountSize+contractVersion (sem planId).
  for (const rec of ACCOUNT_SIZE_CONTRACT_RECORDS) {
    assert.equal(rec.key.firmId, 'lucid-trading');
    assert.equal(rec.key.contractVersion, '2026.11');
    assert.ok([25000, 50000, 100000, 150000].includes(rec.key.accountSize));
    assert.equal(rec.key.programId, PROGRAM_MODULES.find((m) => m.records.includes(rec))?.id);
  }
});

// ---------------------------------------------------------------------------
// Objetivo 2 — regras shared vs program-specific
// ---------------------------------------------------------------------------

test('D2 · shared vs program-specific: firma sem regras, precedência por faceta, sem vazamento', () => {
  // Camada firma VAZIA — todas as regras shared são de programa (nenhuma
  // regra contratual silenciosa herdada da firma).
  assert.deepEqual(LUCID_TRADING_FIRM.sharedRules, {});
  assert.equal(LUCID_TRADING_FIRM.evidence.length, 0);

  // Os8 facets shared existem e cada programa declara seus sharedRules.
  assert.equal(SHARED_RULE_FACETS.length, 8);
  // Lucid: strict original — verified | missing honesto (sem 'unverified').
  const lucidPrograms = PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'lucid-trading');
  // FP (reconciliação 2026-12-21): verified | missing | unverified (nunca
  // promover default técnico a verified — decisão 3A).
  const fpPrograms = PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'funding-pips');
  assert.equal(lucidPrograms.length, 4);
  assert.equal(fpPrograms.length, 2, 'reconciliação FP: 2 programas (std/pro)');
  for (const program of lucidPrograms) {
    for (const facet of ['drawdownMethodology', 'drawdownBasis', 'dailyLossMethodology', 'breachMode', 'newsTradingRestricted', 'weekendHoldingRestricted', 'permittedStrategies'] as const) {
      const rule = program.sharedRules[facet];
      assert.ok(rule, `${program.programId} sem sharedRule ${facet}`);
      if (rule.status === 'missing') {
        // missing honesto = sem refs e valor null (caso único: weekend Daily).
        assert.deepEqual(rule.evidenceRefs, [], `${program.programId}.${facet} missing com refs`);
        assert.equal(rule.value, null);
      } else {
        assert.equal(rule.status, 'verified', `${program.programId}.${facet} não verified`);
      }
      // Cada ref de sharedRule resolve na evidência do PRÓPRIO programa.
      for (const ref of rule.evidenceRefs) {
        assert.ok(
          program.evidence.some((e) => e.id === ref),
          `${program.programId}.${facet} referencia evidência de outro escopo: ${ref}`,
        );
      }
    }
  }
  for (const program of fpPrograms) {
    for (const facet of ['drawdownMethodology', 'drawdownBasis', 'dailyLossMethodology', 'breachMode', 'newsTradingRestricted', 'weekendHoldingRestricted', 'permittedStrategies'] as const) {
      const rule = program.sharedRules[facet];
      assert.ok(rule, `${program.programId} sem sharedRule ${facet}`);
      assert.ok(
        ['verified', 'missing', 'unverified'].includes(rule.status),
        `${program.programId}.${facet} status inesperado: ${rule.status}`,
      );
      if (rule.status === 'missing') {
        assert.deepEqual(rule.evidenceRefs, [], `${program.programId}.${facet} missing com refs`);
        assert.equal(rule.value, null);
      }
      for (const ref of rule.evidenceRefs) {
        assert.ok(
          program.evidence.some((e) => e.id === ref),
          `${program.programId}.${facet} referencia evidência de outro escopo: ${ref}`,
        );
      }
    }
    // Base confirmada na central de ajuda oficial (2026-12-22), com fonte própria.
    const dll = program.sharedRules.dailyLossMethodology!;
    assert.equal(dll.value, 'max_balance_equity', `${program.programId}: base diária`);
    assert.equal(dll.status, 'verified');
    assert.ok(dll.evidenceRefs.some((ref) => ref.startsWith(program.programId.replace('funding-pips-', 'fp-ev-') + '-help')), program.programId);
  }
  // sharedRulesByPhase: só consistência (fases) — refs também próprias.
  // (aplica-se a TODOS os programas; FP funded = missing honesto sem refs.)
  for (const program of PROP_FIRM_PROGRAMS) {
    for (const phase of ['evaluation', 'funded'] as const) {
      const rule = program.sharedRulesByPhase![phase]!.consistencyMethodology!;
      for (const ref of rule.evidenceRefs) {
        assert.ok(program.evidence.some((e) => e.id === ref), `${program.programId}.${phase} ref cruzada: ${ref}`);
      }
    }
  }

  // Precedência: override de tamanho vence o programa (Direct25K → DLL none).
  const direct25 = LUCID_DIRECT_SIZE_RECORDS[0]!;
  const res25 = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: direct25 });
  assert.equal(res25.phases.evaluation.dailyLossMethodology.value, 'none');
  const res50 = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DIRECT_PROGRAM, account: LUCID_DIRECT_SIZE_RECORDS[1]! });
  assert.equal(res50.phases.evaluation.dailyLossMethodology.value, 'balance_based');
  // Override sem evidência própria não seria válido — o do25K tem refs do Direct.
  assert.ok(direct25.sharedRuleOverrides?.dailyLossMethodology!.evidenceRefs.every((r) => r.includes('direct')));
});

// ---------------------------------------------------------------------------
// Objetivo 3 — reconciliação de evidência e coverage
// ---------------------------------------------------------------------------

test('D3 · evidência: ids globais únicos, metadados completos, refs de records/programs resolvem', () => {
  // Ids únicos globalmente (nenhum id em dois programas).
  const seen = new Map<string, string>();
  for (const program of PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'lucid-trading')) {
    for (const ev of program.evidence) {
      const prev = seen.get(ev.id);
      assert.equal(prev, undefined, `evidence id duplicado: ${ev.id} em ${prev} e ${program.programId}`);
      seen.set(ev.id, program.programId);
      // Metadados obrigatórios (Lucid).
      assert.match(ev.sourceUrl, /^https:\/\/(support\.)?lucidtrading\.com\//);
      assert.ok(ev.contentHash!.length > 0, `${ev.id} sem contentHash`);
      const added = ['ev-lucidflex-scaling-12945808', 'ev-lucidpro-live-16558826'].includes(ev.id);
      assert.equal(ev.collectedAt, added ? '2026-12-22' : '2026-12-10');
      assert.equal(ev.scope, 'program');
      assert.ok(ev.appliesToAccountSizes && ev.appliesToAccountSizes.length === 4);
      assert.ok(ev.sourceExcerpt && ev.sourceExcerpt.length > 100);
    }
  }
  // FP (reconciliação 2026-12-21): domínio oficial fundingpips.com; terceiros
  // são third_party_lead (nunca estabelecem regra sozinhos).
  for (const program of PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'funding-pips')) {
    for (const ev of program.evidence) {
      const prev = seen.get(ev.id);
      assert.equal(prev, undefined, `evidence id duplicado: ${ev.id} em ${prev} e ${program.programId}`);
      seen.set(ev.id, program.programId);
      assert.ok(
        /^https:\/\/(help\.)?fundingpips\.com\//.test(ev.sourceUrl) ||
          (ev.sourceType === 'third_party_lead' && ev.sourceUrl.startsWith('https://')),
        `${ev.id}: URL fora do domínio oficial sem ser third_party_lead`,
      );
      assert.ok(ev.contentHash!.length > 0, `${ev.id} sem contentHash`);
      assert.equal(ev.collectedAt, /-help-/.test(ev.id) ? '2026-12-22' : '2026-12-21');
      if (ev.sourceType !== 'third_party_lead') {
        assert.match(ev.sourceUrl, /^https:\/\/(help\.)?fundingpips\.com\//, ev.id);
      }
      assert.equal(ev.scope, 'program');
      assert.ok(ev.appliesToAccountSizes && ev.appliesToAccountSizes.length === (program.programId === 'funding-pips-std' ? 5 : 6));
      assert.ok(ev.sourceExcerpt && ev.sourceExcerpt.length > 100);
      if (ev.sourceType === 'third_party_lead') {
        assert.ok(
          ev.verificationNotes && /nunca estabelece|não estabelece/i.test(ev.verificationNotes),
          `${ev.id}: third_party_lead sem nota de não-verificação`,
        );
      }
    }
  }
  // Contagens por programa: Lucid Pro12 + Flex10 + Daily11 + Direct12 = 45;
  // FP std 8 + pro 8 = 16 ⇒ 61 no total.
  assert.deepEqual(
    PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'lucid-trading').map((p) => p.evidence.length),
    [12, 10, 11, 12],
  );
  assert.deepEqual(
    PROP_FIRM_PROGRAMS.filter((p) => p.firmId === 'funding-pips').map((p) => p.evidence.length),
    [8, 8],
  );
  assert.equal(seen.size, 61, 'total de evidências Stage C+E+FP');

  // Refs de TODOS os campos dos records resolvem no programa de origem.
  for (const rec of ACCOUNT_SIZE_CONTRACT_RECORDS) {
    const program = PROP_FIRM_PROGRAMS.find((p) => p.programId === rec.key.programId)!;
    const index = buildIndex(program.evidence);
    const collect = (value: unknown): void => {
      if (Array.isArray(value)) for (const v of value) collect(v);
      else if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (Array.isArray(obj.evidenceRefs)) {
          for (const ref of obj.evidenceRefs as string[]) {
            assert.ok(index.has(ref), `${rec.key.programId}/${rec.key.accountSize}: ref não resolve: ${ref}`);
          }
        }
      }
    };
    collect(rec);
    collect(program.sharedRules);
    collect(program.sharedRulesByPhase);
  }

  // Coverage do registry:1 entrada firm (Stage B) +4 programas Lucid ×5 =21;
  // +2 programas FP ×1 (apenas nível programa — sem sizes) = 23.
  assert.equal(CONTRACTUAL_COVERAGE.length, 23);
  assert.equal(CONTRACTUAL_COVERAGE.filter((c) => c.scope === 'firm').length, 1);
  for (const program of PROP_FIRM_PROGRAMS) {
    const entries = CONTRACTUAL_COVERAGE.filter((c) => c.programId === program.programId);
    const expected = program.firmId === 'funding-pips' ? 1 : 5;
    assert.equal(entries.length, expected, `${program.programId} coverage incompleto`);
    for (const entry of entries) {
      assert.ok(entry.notes && entry.notes.length > 50, `${program.programId} coverage sem notes`);
      assert.equal(entry.contractVersion, '2026.11');
      assert.equal(entry.checkedAt, program.firmId === 'funding-pips' ? '2026-12-21' : '2026-12-10');
    }
  }
});

test('D3b · coverage JSON reconcilia com o registry (programas, presets, evidência)', () => {
  const coverage = JSON.parse(readFileSync('docs/audit/lucid-stage-c-coverage.json', 'utf8'));
  assert.equal(coverage.baseCatalogSize, 60);
  assert.deepEqual(
    coverage.programs.map((p: { programId: string }) => p.programId),
    ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect'],
  );
  for (const entry of coverage.programs) {
    const program = PROP_FIRM_PROGRAMS.find((p) => p.programId === entry.programId)!;
    // Tamanhos cobertos batem com o registro.
    assert.deepEqual(entry.coveredAccountSizes, program.coveredAccountSizes, `${entry.programId} tamanhos divergentes`);
    // Evidência do JSON ⊆ evidência do programa.
    for (const ev of entry.evidence) {
      assert.ok(program.evidence.some((e) => e.id === ev.id), `${entry.programId} coverage JSON ref desconhecida: ${ev.id}`);
    }
    // Status coerente com o estado do programa.
    if (entry.programId === 'luciddaily') assert.equal(entry.status, 'conflict');
    else assert.equal(entry.status, 'partial');
    // Presets declarados ⊆ catálogo; null só quando coverage=conflict
    // (Pro25K e Daily — conflitos preservados, presets fora do catálogo).
    for (const size of entry.sizes) {
      if (size.preset === null) {
        assert.equal(size.coverage, 'conflict', `${entry.programId}/${size.accountSize} sem preset mas sem conflito`);
      } else {
        assert.ok(BASE_CATALOG.some((p) => p.id === size.preset), `preset declarado ausente: ${size.preset}`);
      }
    }
    if (entry.programId === 'luciddaily') {
      assert.ok(entry.sizes.every((s: { preset: null }) => s.preset === null), 'Daily deve ter0 presets');
    }
    if (entry.programId === 'lucidpro') {
      assert.equal(entry.sizes.find((s: { accountSize: number }) => s.accountSize === 25000).preset, null);
    }
  }
  // byStatus coerente.
  assert.deepEqual(coverage.byStatus.conflict, ['luciddaily']);
  assert.deepEqual([...coverage.byStatus.partial].sort(), ['luciddirect', 'lucidflex', 'lucidpro']);
});

// ---------------------------------------------------------------------------
// Objetivo 4 — divergência MLL $25K do LucidDirect
// ---------------------------------------------------------------------------

test('D4 · Direct25K MLL: $1.000 oficial, divergência de listing documentada (não resolvida por cronologia)', () => {
  const rec = LUCID_DIRECT_SIZE_RECORDS[0]!;
  assert.equal(rec.evaluation.drawdownAmountUsd.value, 1000);
  assert.equal(rec.evaluation.drawdownAmountUsd.status, 'verified');
  // Duas tabelas oficiais + listing Rithmic concordam em $1.000.
  assert.deepEqual(rec.evaluation.drawdownAmountUsd.evidenceRefs, [
    'ev-luciddirect-drawdown-12890192',
    'ev-luciddirect-funded-12890148',
  ]);
  const dd = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-drawdown-12890192')!;
  assert.match(dd.sourceExcerpt!, /\$25\.000 \$1\.000 \$26\.100 \$25\.100/);
  const funded = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-funded-12890148')!;
  assert.match(funded.sourceExcerpt!, /\$25\.000 · \$1\.000 · None · None/);
  // A divergência do listing TDV/NT ($1.500) está registrada, não silenciosa.
  const store = LUCID_DIRECT_PROGRAM.evidence.find((e) => e.id === 'ev-luciddirect-store-2026-12')!;
  assert.match(store.verificationNotes!, /MLL \$1\.500 vs \$1\.000/);
  const coverage = JSON.parse(readFileSync('docs/audit/lucid-stage-c-coverage.json', 'utf8'));
  const direct = coverage.programs.find((p: { programId: string }) => p.programId === 'luciddirect');
  const divergence = direct.divergences.find((d: { id: string }) => d.id === 'luciddirect-store-25k-mll-1500');
  assert.ok(divergence, 'divergência MLL25K ausente do coverage');
  assert.match(divergence.resolution, /NÃO facet conflict/);
  // O registro NÃO foi alterado para $1.500 nem virou conflict.
  assert.equal(rec.verificationStatus, 'verified');
  assert.equal(rec.evaluation.drawdownAmountUsd.value, 1000);
});

// ---------------------------------------------------------------------------
// Objetivo 5 — modelagem de ciclo de payout e tiers não resolvidos
// ---------------------------------------------------------------------------

test('D5 · payouts: split90 nas4 fases, refs próprias, Direct tier1 + abertos documentados', () => {
  const stageC = [...LUCID_PRO_PRESETS, ...LUCID_FLEX_PRESETS, ...LUCID_DIRECT_PRESETS];
  assert.equal(stageC.length, 11);
  for (const preset of stageC) {
    // Split90 verified em todos os programas.
    assert.equal(preset.fundedRules.profitSplitPct.value, 90, preset.id);
    assert.equal(preset.fundedRules.profitSplitPct.status, 'verified', preset.id);
    // Refs de payout resolvem na evidência do próprio programa.
    const program = PROP_FIRM_PROGRAMS.find((p) => p.programId === preset.id.split('-')[2])!;
    const index = buildIndex(program.evidence);
    for (const ref of preset.fundedRules.profitSplitPct.evidenceRefs ?? []) assert.ok(index.has(ref), `${preset.id}: ${ref}`);
    assert.ok((preset.fundedRules.profitBufferUsd.evidenceRefs ?? []).every((r) => index.has(r)));
  }

  // Direct: cap = tier1 (conservador) + tier2 e payouts6+ documentados.
  const caps = LUCID_DIRECT_PRESETS.map((p) => p.fundedRules.maxPayoutUsd.value);
  assert.deepEqual(caps, [1000, 2000, 2500, 3000]);
  for (const rec of LUCID_DIRECT_SIZE_RECORDS) {
    assert.match(rec.operationalAlert!, /Payouts 4-5/);
    assert.match(rec.operationalAlert!, /NÃO são campo de preset|payouts 6\+/i);
  }
  const coverage = JSON.parse(readFileSync('docs/audit/lucid-stage-c-coverage.json', 'utf8'));
  const direct = coverage.programs.find((p: { programId: string }) => p.programId === 'luciddirect');
  assert.ok(direct.openQuestions.some((q: string) => /6\+|tiers/i.test(q)), 'aberto dos tiers ausente');
  const research = readFileSync('docs/audit/lucid-direct-stage-c-research.md', 'utf8');
  assert.match(research, /payouts 6\+ não publicados/i);

  // Daily: sem teto por request (null verified) + MaxDailyProfit no alerta.
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.funded.maxPayoutUsd.value, null);
    assert.equal(rec.funded.maxPayoutUsd.status, 'verified');
    assert.match(rec.rulesSummary, /Max Daily Profit/);
  }
});

// ---------------------------------------------------------------------------
// Objetivo 6 — conflito do Daily preservado
// ---------------------------------------------------------------------------

test('D6 · conflito Daily preservado: conflict,0 presets, funding none intacto', () => {
  assert.equal(LUCID_DAILY_PROGRAM.verificationStatus, 'conflict');
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  for (const rec of LUCID_DAILY_SIZE_RECORDS) {
    assert.equal(rec.evaluation.consistencyPct.status, 'conflict');
    assert.equal(rec.evaluation.consistencyPct.value, null);
    assert.equal(rec.evaluation.consistencyPct.evidenceRefs.length, 3);
    // Funded: none verified intacto (fora do conflito).
    assert.equal(rec.funded.consistencyPct.status, 'verified');
    assert.equal(rec.funded.consistencyPct.value, null);
    // Clock técnico do Daily intacto (não promovido a evidenced).
    assert.equal(rec.dailyLossResetClock.clockStatus, 'technical_default');
  }
  // Nenhum preset luciddaily no catálogo.
  assert.ok(!BASE_CATALOG.some((p) => p.id.includes('luciddaily')));
  // A documentação do conflito existe (research + coverage + validation).
  const research = readFileSync('docs/audit/lucid-stage-c-research.md', 'utf8');
  assert.match(research, /CONFLITO BLOQUEANTE/);
  const validation = readFileSync('docs/audit/lucid-stage-c-validation.md', 'utf8');
  assert.match(validation, /50%.*vs.*40%/s);
});

// ---------------------------------------------------------------------------
// Objetivo 7 — isolamento cross-program (consolidado)
// ---------------------------------------------------------------------------

test('D7 · isolamento cross-program: namespaces, facetas distintas, nada herdado', () => {
  // Namespaces de preset por programa.
  for (const preset of LUCID_PRO_PRESETS) assert.match(preset.id, /^lucid-trading-lucidpro-\d+k$/);
  for (const preset of LUCID_FLEX_PRESETS) assert.match(preset.id, /^lucid-trading-lucidflex-\d+k$/);
  for (const preset of LUCID_DIRECT_PRESETS) assert.match(preset.id, /^lucid-trading-luciddirect-\d+k$/);
  // Daily sem nenhum preset no namespace.
  assert.ok(!BASE_CATALOG.some((p) => /^lucid-trading-luciddaily-/.test(p.id)));

  // Facetas que DEVEM diferir entre programas (prova de não contaminação):
  const proEval = LUCID_PRO_PRESETS[0]!.evaluationRules;
  const dailyRec = LUCID_DAILY_SIZE_RECORDS[0]!;
  const directEval = LUCID_DIRECT_PRESETS[0]!.evaluationRules;
  const dailyRes = resolveContractualRecord({ firm: LUCID_TRADING_FIRM, program: LUCID_DAILY_PROGRAM, account: dailyRec });
  // Drawdown: Daily intraday/equity ≠ Pro/Direct EOD/balance.
  assert.equal(dailyRes.phases.evaluation.drawdownMethodology.value, 'trailing_intraday_locked');
  assert.equal(proEval.maxDrawdown.methodology, 'trailing_eod_locked');
  assert.equal(directEval.maxDrawdown.methodology, 'trailing_eod_locked');
  assert.notEqual(dailyRes.phases.evaluation.drawdownBasis.value, directEval.maxDrawdown.basis);
  // News: Daily true ≠ Pro/Direct false.
  assert.equal(LUCID_DAILY_PROGRAM.sharedRules.newsTradingRestricted!.value, true);
  assert.equal(LUCID_DIRECT_PROGRAM.sharedRules.newsTradingRestricted!.value, false);
  // Clock: Daily technical_default ≠ Direct evidenced.
  assert.equal(dailyRec.dailyLossResetClock.clockStatus, 'technical_default');
  assert.equal(LUCID_DIRECT_SIZE_RECORDS[0]!.dailyLossResetClock.clockStatus, 'evidenced');
  // Consistência: eval Pro none/Daily best_day/Direct none; funded Daily none/Direct20.
  assert.equal(LUCID_PRO_PRESETS[0]!.evaluationRules.consistency.methodology, 'none');
  assert.equal(directEval.consistency.methodology, 'none');
  assert.equal(LUCID_DIRECT_PRESETS[0]!.fundedRules.consistency.pct.value, 20);
  assert.equal(LUCID_FLEX_PRESETS[0]!.fundedRules.consistency.methodology, 'none');
  // Fees: nenhum preset Stage C repete o fee de outro programa no mesmo tamanho.
  const feesBySize = new Map<number, Set<number>>();
  for (const preset of [...LUCID_PRO_PRESETS, ...LUCID_FLEX_PRESETS, ...LUCID_DIRECT_PRESETS]) {
    const set = feesBySize.get(preset.accountSize) ?? new Set<number>();
    const fee = preset.pricing.evaluationFee.value!;
    assert.ok(!set.has(fee), `fee duplicado entre programas no tamanho ${preset.accountSize}: ${fee}`);
    set.add(fee);
    feesBySize.set(preset.accountSize, set);
  }
  // Daily (mesmos tamanhos) tem fees próprios — comparação com Pro no25K…
  // (Daily25K não materializou; usa o registro).
  assert.notEqual(dailyRec.pricing.evaluationFee.value, LUCID_DIRECT_SIZE_RECORDS[0]!.pricing.evaluationFee.value);
});

// ---------------------------------------------------------------------------
// Objetivo 8 (guarda) — Stage D NÃO é release: versão permanece
// ---------------------------------------------------------------------------

test('D8 · guarda de release: CURRENT_CATALOG_VERSION é a v6, da evidência do piso pós-saque; o registro da Stage C segue na v4', () => {
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v6');
  // Stage D não tocou em catalogStorage/App; o relatório dela é histórico.
  const stageC = JSON.parse(readFileSync('docs/audit/lucid-stage-c-coverage.json', 'utf8'));
  assert.equal(stageC.currentCatalogVersion, '2026-nov-contractual-v4');
});
