/**
 * Stage F · Apresentação contratual, transparência e ISOLAMENTO DE CENÁRIOS
 * (F7 — camada de dados/lógica; a UI é coberta em stageFUiTransparency).
 *
 * Objetivos:
 *  1. Todo status de apresentação suportado mapeia corretamente; desconhecido
 *     falha seguro (nunca 'verified'); technical_default não é regra oficial;
 *     not_applicable é distinto de unresolved.
 *  2. Evidência: refs resolvem, propriedade de programa preservada (sem
 *     herança cross-program), conflitos com todas as fontes, fontes ausentes
 *     nunca fabricadas.
 *  3. Portfólio: Daily visível com0 presets; Direct6+ unresolved (null ≠ zero
 *     nem ilimitado); refunds exigem autorização; Flex DLL ON não é preset.
 *  4. Isolamento de cenários: hipotéticos NUNCA entram em contagens de
 *     presets, rankings verificados nem exports contratuais; C proibido.
 *  5. Econômico: avisos ligados a entradas reais; string oficial quando não
 *     quantificável; nenhum número inventado.
 *  6. Regressão: catálogo60, versão v4, evidências43, IDs inalterados.
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BASE_CATALOG } from '../src/data/catalogBase';
import { PROP_FIRM_PROGRAMS } from '../src/data/propFirmPrograms';
import { LUCID_DIRECT_PAYOUT_TIERS } from '../src/data/stageC/lucidDirect';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage';
import {
  PRESENTATION_STATUS_META,
  mapOwnerStatus,
  mapRegisterCurrentStatus,
  mapVerificationStatus,
  notApplicable,
  presentPresetContractStatus,
  presentRegisterStatus,
  toPresentationStatus,
  type PresentationStatus,
} from '../src/utils/contractualPresentation';
import {
  ECONOMIC_IMPACT_NOT_QUANTIFIED,
  LUCID_COVERAGE,
  UNCERTAINTY_REGISTER,
  buildEconomicUncertaintyNotices,
  buildLucidProgramCards,
  buildTransparencySummary,
  classifyPreset,
  classifyScenario,
  evidenceFieldCitations,
  evidenceOwner,
  getDocumentedScenarios,
  getHypotheticalScenarios,
  isScenarioContractual,
  presentRegisterEntry,
  programEvidence,
} from '../src/utils/contractualTransparencyData';
import {
  SIMULATION_DATA_CLASSIFICATION,
  buildTransparencyExportPayload,
  classifySimulations,
} from '../src/utils/contractualExports';
import { exportSimulationsToCsv } from '../src/utils/quant/csv';
import type { SavedSimulation } from '../src/types/quant';

// ---------------------------------------------------------------------------
// F1 · modelo de status
// ---------------------------------------------------------------------------

test('F1a · todos os status mandados existem com semântica correta (flags oficiais/uso)', () => {
  const mandated: PresentationStatus[] = [
    'verified', 'partially_verified', 'conflict', 'unresolved',
    'needs_user_authorization', 'technical_default', 'not_applicable',
  ];
  for (const status of mandated) {
    assert.ok(PRESENTATION_STATUS_META[status], `meta ausente: ${status}`);
    const m = PRESENTATION_STATUS_META[status];
    assert.ok(m.label.length > 0 && m.description.length > 0 && m.className.includes('bg-'));
  }
  // technical_default NUNCA é regra oficial e o rótulo explicita isso.
  assert.equal(PRESENTATION_STATUS_META.technical_default.isOfficialRule, false);
  assert.match(PRESENTATION_STATUS_META.technical_default.label, /não contratual/);
  assert.equal(PRESENTATION_STATUS_META.technical_default.contractualUse, 'blocked');
  // not_applicable ≠ unresolved (rótulos distintos; none vs blocked).
  assert.notEqual(PRESENTATION_STATUS_META.not_applicable.label, PRESENTATION_STATUS_META.unresolved.label);
  assert.equal(PRESENTATION_STATUS_META.not_applicable.contractualUse, 'none');
  // verified é a ÚNICA entrada com uso 'allowed' + oficial.
  const allowed = Object.entries(PRESENTATION_STATUS_META)
    .filter(([, m]) => m.contractualUse === 'allowed')
    .map(([k]) => k);
  assert.deepEqual(allowed, ['verified']);
  // needs_user_authorization nunca é tratado como autorizado por padrão.
  assert.equal(PRESENTATION_STATUS_META.needs_user_authorization.contractualUse, 'conditional');
});

test('F1b · mapeamentos: enum de código → apresentação; desconhecido falha seguro', () => {
  assert.equal(mapVerificationStatus('verified'), 'verified');
  assert.equal(mapVerificationStatus('conflict'), 'conflict');
  assert.equal(mapVerificationStatus('missing'), 'missing');
  assert.equal(mapVerificationStatus('historical'), 'historical');
  assert.equal(mapVerificationStatus('user_assumed'), 'user_assumed');
  assert.equal(mapVerificationStatus('calibrated'), 'calibrated');
  assert.equal(mapVerificationStatus('unverified'), 'unresolved');
  // Fail-safe: qualquer coisa fora do enum → unknown (NUNCA verified).
  for (const raw of ['something_new', '', null, undefined, 42, { fake: true }, 'VERIFIED']) {
    assert.equal(toPresentationStatus(raw), 'unknown', `raw=${String(raw)}`);
    assert.equal(mapVerificationStatus(raw as never), 'unknown');
  }
  // Registro: vocabulário Stage E.
  assert.equal(mapRegisterCurrentStatus('technical_default'), 'technical_default');
  assert.equal(mapRegisterCurrentStatus('unresolved'), 'unresolved');
  assert.equal(mapRegisterCurrentStatus('resolved'), 'verified');
  assert.equal(mapRegisterCurrentStatus('bogus'), 'unknown');
  // ownerStatus prevalece só para needs_user_authorization.
  assert.equal(mapOwnerStatus('needs_user_authorization'), 'needs_user_authorization');
  assert.equal(mapOwnerStatus('pending_user_decision'), null);
  assert.equal(presentRegisterStatus('conflict', 'pending_user_decision'), 'conflict');
  assert.equal(presentRegisterStatus('unresolved', 'needs_user_authorization'), 'needs_user_authorization');
  // Preset: incompleto ou missing → missing; senão o enum.
  assert.equal(presentPresetContractStatus('missing', true), 'missing');
  assert.equal(presentPresetContractStatus('verified', false), 'missing');
  assert.equal(presentPresetContractStatus('verified', true), 'verified');
  assert.equal(presentPresetContractStatus('unverified', true), 'unresolved');
  // not_applicable só via mapeamento explícito.
  const na = notApplicable('campo inexistente neste programa');
  assert.equal(na.status, 'not_applicable');
});

// ---------------------------------------------------------------------------
// F3 · resumo e cards
// ---------------------------------------------------------------------------

test('F3a · resumo: contagens distintas (presets/programas/cenários) e invariantes Stage F', () => {
  const s = buildTransparencySummary();
  assert.equal(s.totalCatalogPresets, 60);
  assert.equal(s.totalCatalogPresets, BASE_CATALOG.length);
  // Presets verificados = derivado do catálogo (nunca de cenários).
  const verifiedByCatalog = BASE_CATALOG.filter((p) => p.verificationStatus === 'verified').length;
  assert.equal(s.verifiedPresets, verifiedByCatalog);
  assert.ok(s.verifiedPresets > 0 && s.verifiedPresets < 60);
  // Programas Lucid:3 partial +1 conflict (Daily).
  assert.equal(s.partiallyVerifiedPrograms, 3);
  assert.equal(s.conflictPrograms, 1);
  // luciddirect (Stage E) + funding-pips-std/pro (reconciliação: caps/tier não resolvidos).
  assert.equal(s.unresolvedPayoutPrograms, 3);
  // Cenários:5 hipotéticos (Daily40/50 + Direct A/B/C) +1 documentado.
  assert.equal(s.hypotheticalScenarios, 5);
  assert.equal(s.documentedScenarios, 1);
  // Presets excluídos por config incompleta: Pro25K + Daily4 =5.
  assert.equal(s.excludedPresets, 5);
  // Não-conflação: unidades diferentes nunca se misturam nos campos.
  assert.notEqual(s.hypotheticalScenarios, s.totalCatalogPresets);
  assert.notEqual(s.partiallyVerifiedPrograms, s.conflictPrograms);
});

test('F3b · cards: Daily visível com0 presets + fontes do conflito; Direct tiers; Flex alternativa; refunds', () => {
  const cards = buildLucidProgramCards();
  assert.deepEqual(cards.map((c) => c.programId), ['lucidpro', 'lucidflex', 'luciddaily', 'luciddirect']);

  const daily = cards.find((c) => c.programId === 'luciddaily')!;
  assert.equal(daily.status, 'conflict');
  assert.equal(daily.presetCount, 0);
  assert.match(daily.zeroPresetReason ?? '', /Não avaliado — conflito de consistência contratual não resolvido/);
  assert.ok(daily.conflictSources.length >= 3, 'fontes do conflito devem ser listadas');
  for (const src of daily.conflictSources) {
    assert.ok(src.url.startsWith('https://'), `fonte sem URL: ${src.id}`);
    assert.ok(src.id.startsWith('ev-'));
  }

  const direct = cards.find((c) => c.programId === 'luciddirect')!;
  assert.equal(direct.presetCount, 4);
  assert.equal(direct.directTiers!.length, 3);
  const tier6 = direct.directTiers!.find((t) => t.band.includes('6+'))!;
  assert.equal(tier6.status, 'unresolved');
  assert.ok(tier6.capDisplay.includes('desconhecido'));
  assert.ok(tier6.capDisplay.includes('NÃO é zero'));
  assert.ok(!tier6.capDisplay.includes('$'), 'tier6+ não pode exibir valor fabricado');
  assert.ok(!tier6.capDisplay.includes('∞'));
  assert.deepEqual(tier6.prohibitedRenderings, [
    'Ilimitado', 'Sem teto de payout', 'Payout infinito', 'Continuação garantida',
  ]);
  // Faixa1-3 verified com caps oficiais por tamanho.
  const t1 = direct.directTiers!.find((t) => t.band.includes('1–3'))!;
  assert.equal(t1.status, 'verified');
  assert.deepEqual(t1.capsBySize.map((c) => c.capUsd), [1000, 2000, 2500, 3000]);

  const flex = cards.find((c) => c.programId === 'lucidflex')!;
  assert.equal(flex.flexAlternative!.registeredAsPreset, false);
  assert.equal(flex.flexAlternative!.status, 'missing');
  assert.match(flex.flexAlternative!.note, /DLL ON/);

  // Refunds: só Pro e Flex exigem autorização (Daily/Direct têm política registrada).
  assert.equal(cards.find((c) => c.programId === 'lucidpro')!.refundAuthorization!.status, 'needs_user_authorization');
  assert.equal(cards.find((c) => c.programId === 'lucidflex')!.refundAuthorization!.status, 'needs_user_authorization');
  assert.equal(cards.find((c) => c.programId === 'luciddaily')!.refundAuthorization, null);
  assert.equal(cards.find((c) => c.programId === 'luciddirect')!.refundAuthorization, null);
  for (const card of cards) {
    if (card.refundAuthorization) assert.match(card.refundAuthorization.note, /NUNCA tratado como garantido/);
  }
});

test('F3c · Direct: dados do artefato — [6,∞) capUsd null em todos os tamanhos, nunca ilimitado', () => {
  const rows6 = LUCID_DIRECT_PAYOUT_TIERS.filter((t) => t.fromRequest === 6);
  assert.equal(rows6.length, 4, 'um registro por tamanho');
  for (const row of rows6) {
    assert.equal(row.capUsd, null);
    assert.equal(row.status, 'unresolved');
    assert.ok(row.evidenceRefs.length >= 3);
  }
  // Nenhuma linha do artefato usa a palavra "unlimited".
  assert.ok(!JSON.stringify(LUCID_DIRECT_PAYOUT_TIERS).includes('unlimited'));
});

// ---------------------------------------------------------------------------
// F5 · avisos econômicos
// ---------------------------------------------------------------------------

test('F5 · avisos econômicos: entradas reais, string oficial, sem números inventados', () => {
  const notices = buildEconomicUncertaintyNotices();
  assert.ok(notices.length >= 6, `esperado ≥6 avisos, obtido ${notices.length}`);
  const entryIds = new Set(UNCERTAINTY_REGISTER.entries.map((e) => e.id));
  const entryByField = new Map(UNCERTAINTY_REGISTER.entries.map((e) => [`${e.program}.${e.field}`, e]));
  for (const n of notices) {
    assert.ok(entryIds.has(n.entryId), `aviso aponta entrada inexistente: ${n.entryId}`);
    assert.equal(n.quantified, false, 'nenhum impacto é quantificado nesta etapa');
    assert.equal(n.disclaimer, ECONOMIC_IMPACT_NOT_QUANTIFIED);
    assert.equal(n.disclaimer, 'Economic impact not quantified — contractual rule unresolved.');
    assert.ok(entryByField.has(n.affectedRule), `campo do aviso fora do registro: ${n.affectedRule}`);
    assert.ok(n.outputAffected.length > 15 && n.knownValues.length > 15 && n.assumptions.length > 15);
    // Nenhum substituto silencioso: o disclaimer nunca é0/infinito/default.
    assert.ok(!/\b0\b|infinity|∞/.test(n.disclaimer));
  }
  // Autorização e padrão técnico sinalizados.
  assert.ok(notices.some((n) => n.authorizationRequired));
  assert.ok(notices.some((n) => n.technicalDefault));
  // Daily e Direct cobertos.
  assert.ok(notices.some((n) => n.affectedRule.startsWith('luciddaily.')));
  assert.ok(notices.some((n) => n.affectedRule.startsWith('luciddirect.')));
});

// ---------------------------------------------------------------------------
// F4 · isolamento de cenários (caminhos de dados — não só UI)
// ---------------------------------------------------------------------------

test('F4a · isolamento: cenários hipotéticos fora do catálogo, presets e classificação', () => {
  const scenarioIds = UNCERTAINTY_REGISTER.sensitivityScenarios.map((s) => s.id);
  assert.equal(scenarioIds.length, 6);
  const baseIds = new Set(BASE_CATALOG.map((p) => p.id));
  for (const id of scenarioIds) {
    assert.ok(!baseIds.has(id), `cenário contamina o catálogo: ${id}`);
    assert.equal(classifyPreset(id), null, 'cenário não classifica como preset');
  }
  // JSON do catálogo não contém nenhum id de cenário (caminho de dados).
  const catalogJson = JSON.stringify(BASE_CATALOG);
  for (const id of scenarioIds) assert.ok(!catalogJson.includes(id), `id de cenário no catálogo: ${id}`);
  // Classificação correta:5 hipotéticos +1 documentado; C proibido.
  for (const id of ['scen-daily-consistency-40', 'scen-daily-consistency-50', 'scen-direct-tier-a', 'scen-direct-tier-b', 'scen-direct-tier-c']) {
    assert.equal(classifyScenario(id), 'hypothetical_non_contractual');
    assert.equal(isScenarioContractual(id), false);
  }
  assert.equal(classifyScenario('scen-direct-documented-structure'), 'documented_arithmetic');
  assert.equal(isScenarioContractual('scen-direct-documented-structure'), true);
  // Preset real classifica como contratual.
  const realPreset = BASE_CATALOG[0]!.id;
  assert.equal(classifyPreset(realPreset), 'contractual_preset');
  // Cenários não carregam affectedPresetIds (nunca viram preset).
  for (const s of UNCERTAINTY_REGISTER.sensitivityScenarios) {
    assert.ok(!('affectedPresetIds' in s), `cenário com presets impactados: ${s.id}`);
  }
  // C: proibições explícitas presentes no dado.
  const c = UNCERTAINTY_REGISTER.sensitivityScenarios.find((s) => s.id === 'scen-direct-tier-c')!;
  assert.equal(c.contractual, false);
  assert.match(c.prohibited, /PROIBIDO/);
  assert.match(c.expectedFinancialEffect, /ilimitado|unbounded/i);
  // Documentado mantém a aritmética auditada.
  const doc = getDocumentedScenarios();
  assert.equal(doc.length, 1);
  assert.match(doc[0]!.expectedFinancialEffect, /\$16\.000/);
  assert.equal(getHypotheticalScenarios().length, 5);
});

test('F4b · exports: classificação explícita; nenhum dado hipotético em campo contratual', () => {
  // Payload de transparência — preserva status, evidência e classificação.
  const payload = buildTransparencyExportPayload('2026-12-10T00:00:00.000Z');
  assert.equal(payload.format, 'propquant-contractual-transparency');
  assert.equal(payload.catalogVersion, CURRENT_CATALOG_VERSION);
  assert.equal(payload.catalogVersion, '2026-nov-contractual-v4');
  assert.equal(payload.catalog.totalCatalogPresets, 60);
  assert.equal(payload.register.entries.length, 26); // 13 Lucid (Stage E) + 13 Funding Pips (reconciliação 2026-12-21, inclui R-4)
  assert.equal(payload.scenarios.length, 6);
  const hyp = payload.scenarios.filter((s) => s.classification === 'hypothetical_non_contractual');
  const doc = payload.scenarios.filter((s) => s.classification === 'documented_arithmetic');
  assert.equal(hyp.length, 5);
  assert.equal(doc.length, 1);
  for (const s of payload.scenarios) {
    assert.ok(s.assumption && s.prohibited, `cenário sem semântica: ${s.id}`);
    assert.equal(s.classification === 'documented_arithmetic', s.contractual);
  }
  // Nenhum id de cenário hipotético aparece como preset no payload.
  const payloadIds = new Set(BASE_CATALOG.map((p) => p.id));
  for (const s of payload.scenarios) assert.ok(!payloadIds.has(s.id));
  // Registro completo preserva vocabulário de status e fontes.
  assert.deepEqual(payload.register.statusVocabulary, UNCERTAINTY_REGISTER.statusVocabulary);

  // CSV de simulações — colunas novas de classificação/status/evidência.
  const sim: SavedSimulation = {
    id: 'sim-stage-f',
    createdAt: '2026-12-10T00:00:00.000Z',
    firmName: 'Lucid Trading',
    firmModel: 'Flex 50K',
    contractVersion: '2026.11',
    arbitrageInputs: {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 49,
      activationFeeUsd: 149,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    },
    hedgeFactor: 1.5,
    scenarioANet: 1000,
    scenarioBFirstNet: 800,
    instrumentId: 'US100',
    propFirmLot: 2,
    brokerHedgeLot: 3,
    requiredEquityUsd: 5000,
    realDepositUsd: 10000,
    bonusPct: 50,
    unverifiedWarningCount: 2,
  };
  const csv = exportSimulationsToCsv([sim]);
  const header = csv.split('\n')[0]!;
  for (const col of ['Classificacao_Dados', 'Evidencia_Verdico', 'Evidencia_Label', 'Evidencia_Gaps', 'Ultima_Verificacao_Evidencia']) {
    assert.ok(header.includes(col), `coluna ausente no CSV: ${col}`);
  }
  assert.ok(csv.includes(SIMULATION_DATA_CLASSIFICATION));
  // Sem snapshot: evidência marcada como não capturada — nunca fabricada.
  assert.ok(csv.includes('nao_capturada'));
  // Nenhum id/valor de cenário hipotético no CSV.
  for (const s of UNCERTAINTY_REGISTER.sensitivityScenarios) assert.ok(!csv.includes(s.id));
  // JSON de simulações classificado (aditivo).
  const classified = classifySimulations([sim]);
  assert.equal(classified.length, 1);
  assert.equal(classified[0]!.dataClassification, SIMULATION_DATA_CLASSIFICATION);
  assert.equal(classified[0]!.id, sim.id, 'campos originais intactos');
  assert.equal(classified[0]!.scenarioANet, sim.scenarioANet);
});

// ---------------------------------------------------------------------------
// F2 · evidência: propriedade, refs e escopo
// ---------------------------------------------------------------------------

test('F2 · evidência: refs resolvem, propriedade de programa preservada, sem vazamento cross-program', () => {
  // Todo ref do registro resolve em evidência real.
  for (const entry of UNCERTAINTY_REGISTER.entries) {
    for (const ref of [...entry.evidenceRefs, ...entry.conflictingEvidenceRefs]) {
      const owner = evidenceOwner(ref);
      assert.ok(owner, `evidenceRef inexistente: ${ref} (${entry.id})`);
      // Propriedade: a fonte citada pertence ao programa da entrada (sem
      // herança cross-program — nenhuma entrada Stage E cita fonte de outro).
      assert.equal(owner, entry.program, `${entry.id} cita fonte de ${owner} ≠ ${entry.program}`);
    }
  }
  // Program ownership direto.
  const daily = programEvidence('luciddaily');
  assert.equal(daily.length, 11);
  for (const e of daily) {
    assert.equal(e.programId, 'luciddaily');
    assert.equal(e.scope, 'program');
    assert.ok(e.appliesToAccountSizes.length > 0, `${e.id} sem aplicabilidade explícita`);
  }
  // Citação de campo (fonte → campo) existe para o conflito Daily.
  const cites = evidenceFieldCitations('ev-luciddaily-eval-15996664');
  assert.ok(cites.includes('luciddaily.phases.evaluation.consistencyPct'));
  // Escopo só nos valores do modelo ('program' hoje; 'firm' reservado p/ compartilhada).
  for (const p of PROP_FIRM_PROGRAMS) {
    for (const e of p.evidence) {
      assert.ok(['program', 'firm'].includes(e.scope), `escopo inválido: ${e.scope}`);
      assert.ok(e.sourceUrl.startsWith('https://'), `URL inválida em ${e.id}`);
      assert.ok(e.contentHash && e.contentHash.length > 0, `contentHash ausente em ${e.id}`);
    }
  }
  // Conflitos preservam TODAS as fontes.
  const dllConflict = UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-lucidpro-25k-dll')!;
  assert.ok(dllConflict.conflictingEvidenceRefs.includes('ev-lucidpro-dll-12890122'));
  assert.ok(dllConflict.conflictingEvidenceRefs.includes('ev-lucidpro-funded-12890069'));
  // Fontes ausentes nunca fabricadas: entrada sem fonte tem lista vazia.
  const weekend = UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-luciddaily-weekend-holding')!;
  assert.deepEqual(weekend.evidenceRefs, []);
  const presentation = presentRegisterEntry(weekend);
  assert.deepEqual(presentation.sources, []);
  // Valor verificado só quando a decisão documenta um valor $.
  const mll = presentRegisterEntry(
    UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-luciddirect-25k-mll-listing')!,
  );
  assert.equal(mll.status, 'verified');
  assert.equal(mll.verifiedValue, '$1.000');
  const dailyConflict = presentRegisterEntry(
    UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-luciddaily-eval-consistency')!,
  );
  assert.equal(dailyConflict.status, 'conflict');
  assert.equal(dailyConflict.verifiedValue, null, 'conflito nunca expõe valor verificado');
});

// ---------------------------------------------------------------------------
// regressão · invariantes Stage F
// ---------------------------------------------------------------------------

test('regressão Stage F: catálogo60, v4 intacta, evidências43, cobertura inalterada', () => {
  assert.equal(BASE_CATALOG.length, 60);
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v4');
  const allEvidence = new Set(PROP_FIRM_PROGRAMS.flatMap((p) => p.evidence.map((e) => e.id)));
  assert.equal(allEvidence.size, 57); // 43 Lucid + 14 FP (reconciliação)
  // Cobertura Stage E preservada.
  assert.deepEqual(LUCID_COVERAGE.byStatus.conflict, ['luciddaily']);
  assert.equal(LUCID_COVERAGE.baseCatalogSize, 60);
  const daily = LUCID_COVERAGE.programs.find((p) => p.programId === 'luciddaily')!;
  assert.equal(daily.status, 'conflict');
  assert.ok(daily.sizes.every((s) => s.preset === null));
  // Registro:13 entradas, vocabulário de5, nenhuma entrada promove status do código.
  assert.equal(UNCERTAINTY_REGISTER.entries.length, 26); // 13 Lucid + 13 FP (reconciliação, inclui R-4)
  assert.equal(UNCERTAINTY_REGISTER.statusVocabulary.length, 5);
  // IDs de preset do catálogo inalterados (conjunto esperado intacto — soma60 únicos).
  assert.equal(new Set(BASE_CATALOG.map((p) => p.id)).size, 60);
});
