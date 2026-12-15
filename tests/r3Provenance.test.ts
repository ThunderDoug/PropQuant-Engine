/**
 * R3 — Proveniência, calibração e qualidade de evidência (§10).
 *
 * 13 testes cobrindo: completude de proveniência; validação de status;
 * tratamento de fonte ausente; versionamento de contrato; datas efetivas;
 * preservação em clone; consistência UI/API/AI/exportação; classificação de
 * defaults; metadados de calibração; reprodutibilidade; compatibilidade
 * R1/R2; fail-closed em informação contratual ausente.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  PROVENANCE_REGISTRY_VERSION,
  SCENARIO_INPUTS,
  buildScenarioEvidence,
  cloneWithProvenance,
  collectContractEvidence,
  summarizeEvidence,
  validateProvenance,
} from '../src/utils/quant/provenance';
import type { ParameterProvenance } from '../src/utils/quant/provenance';
import type { EvidenceSummary, SavedSimulation } from '../src/types/quant';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import {
  makeMissing,
  makeUnverified,
  makeVerified,
  validateFirmContract,
} from '../src/utils/contractual';
import { ContractIncompleteError } from '../src/utils/quant/errors';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Item de referência já válido (fonte + data + limitação). */
const validItem: ParameterProvenance = {
  id: 'demo.input',
  label: 'Input de demonstração',
  value: '1',
  status: 'verified',
  origin: 'design_decision',
  source: 'docs/audit/r3-scenario-evidence-matrix.md',
  effectiveDate: '2026-12-10',
  limitations: 'limite documentado',
};

const runAudit = (...args: string[]) =>
  spawnSync(
    process.execPath,
    [path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs'), path.join(repoRoot, 'scripts/audit-provenance.ts'), ...args],
    { cwd: repoRoot, encoding: 'utf8', timeout: 60_000 },
  );

describe('R3 · Proveniência e evidência', () => {
  it('T1 · completude de proveniência: registro válido passa sem violações e alimenta o sumário', () => {
    assert.deepEqual(validateProvenance(validItem), []);
    const counts = summarizeEvidence([validItem]).counts;
    assert.equal(counts.verified, 1);
    assert.equal(counts.unverified, 0);
  });

  it('T2 · fail-closed: "verified" sem fonte ou sem data é violação estrutural', () => {
    const semFonte = validateProvenance({ ...validItem, source: undefined });
    assert.ok(semFonte.some((v) => v.includes('source')), `esperava violação de fonte: ${semFonte}`);

    const semData = validateProvenance({ ...validItem, effectiveDate: undefined, observedDate: undefined });
    assert.ok(semData.some((v) => v.includes('effectiveDate')), `esperava violação de data: ${semData}`);
  });

  it('T3 · calibrado exige método, dataset e amostra — e NUNCA conta como verificado', () => {
    const incompleto = validateProvenance({ ...validItem, status: 'calibrated', source: undefined, effectiveDate: undefined, observedDate: '2026-12-10' });
    assert.ok(incompleto.length > 0, 'calibrated incompleto deve violar');
    assert.ok(incompleto.some((v) => v.includes('calibration')), incompleto.join(' | '));

    const completo: ParameterProvenance = {
      ...validItem,
      status: 'calibrated',
      source: 'docs/audit/r2-monte-carlo-statistical-uncertainty-and-convergence.md',
      calibration: { method: 'bootstrap percentílico', dataset: 'runs R2 seed 424242', sampleSize: 1000 },
    };
    assert.deepEqual(validateProvenance(completo), []);

    const summary = summarizeEvidence([completo, validItem]);
    assert.equal(summary.counts.calibrated, 1);
    assert.equal(summary.counts.verified, 1);
    // calibrado ≠ verificado: calibrado entra em "sem evidência completa"
    assert.equal(summary.hasUnsupported, true);
    assert.equal(summary.verdict, 'mixed');
    assert.ok(summary.label.includes('calibrado'), summary.label);
    assert.ok(summary.label.includes('não é previsão validada'), summary.label);
    // e nunca 'empirical' enquanto houver calibrado/ lacuna
    assert.notEqual(summary.verdict, 'empirical');
  });

  it('T4 · user_assumed/unverified/missing exigem nota declarando a lacuna', () => {
    const base = { ...validItem, status: 'unverified' as const, source: undefined, effectiveDate: undefined, limitations: undefined, notes: undefined };
    assert.ok(validateProvenance(base).length > 0, 'unverified sem notes/limitations deve violar');
    assert.deepEqual(validateProvenance({ ...base, limitations: 'aguardando fonte oficial' }), []);

    const assumed = { ...base, status: 'user_assumed' as const, limitations: undefined, notes: undefined };
    assert.ok(validateProvenance(assumed).length > 0, 'user_assumed sem nota deve violar');
    assert.deepEqual(validateProvenance({ ...assumed, notes: 'premissa escolhida pelo usuário' }), []);

    const ausente = { ...base, status: 'missing' as const, limitations: undefined, notes: undefined };
    assert.ok(validateProvenance(ausente).length > 0, 'missing sem motivo deve violar');
    assert.deepEqual(validateProvenance({ ...ausente, notes: 'regra não publicada' }), []);
  });

  it('T5 · datas efetivas ISO e ordem vigência/expiração validadas', () => {
    assert.ok(validateProvenance({ ...validItem, effectiveDate: '10/12/2026' }).some((v) => v.includes('ISO')));
    assert.deepEqual(validateProvenance({ ...validItem, effectiveDate: '2026-12-10' }), []);
    assert.ok(
      validateProvenance({ ...validItem, effectiveDate: '2026-12-10', expiresDate: '2026-01-01' }).some((v) =>
        v.includes('anterior'),
      ),
    );
  });

  it('T6 · inventário do registro: 16 entradas únicas, válidas e classificadas honestamente', () => {
    assert.equal(SCENARIO_INPUTS.length, 16);
    assert.equal(new Set(SCENARIO_INPUTS.map((i) => i.id)).size, 16);

    for (const input of SCENARIO_INPUTS) {
      assert.ok(input.id && input.label && input.value !== undefined, `${input.id}: campos obrigatórios`);
      assert.deepEqual(validateProvenance(input), [], `${input.id} inválido`);
    }

    // defaults ilustrativos NUNCA são 'verified' (§6 — não silenciar)
    const winRate = SCENARIO_INPUTS.find((i) => i.id === 'trading.winRatePct')!;
    assert.equal(winRate.status, 'unverified');
    assert.equal(winRate.origin, 'illustrative_default');
    const funded = SCENARIO_INPUTS.find((i) => i.id === 'sim.fundedWinRatePct')!;
    assert.equal(funded.status, 'unverified');
    assert.equal(funded.origin, 'illustrative_default');
    // decisões de projeto rastreáveis podem ser verified com fonte+data
    const journey = SCENARIO_INPUTS.find((i) => i.id === 'sim.journeyMode')!;
    assert.equal(journey.status, 'verified');
    assert.ok(journey.source && journey.effectiveDate);
    // lacunas de modelo declaradas como missing
    const gaps = SCENARIO_INPUTS.filter((i) => i.status === 'missing');
    assert.ok(gaps.length >= 2, 'lacunas de modelo (reset, correlação) devem constar');
    // cobertura temática §3: A (trading), C (hedge), D (sim)
    assert.ok(SCENARIO_INPUTS.some((i) => i.id.startsWith('trading.')));
    assert.ok(SCENARIO_INPUTS.some((i) => i.id.startsWith('hedge.')));
    assert.ok(SCENARIO_INPUTS.some((i) => i.id.startsWith('sim.')));
  });

  it('T7 · audit de proveniência roda limpo e --matrix emite tabela', () => {
    const plain = runAudit();
    assert.equal(plain.status, 0, plain.stderr);
    assert.ok(plain.stdout.includes('AUDIT OK'), plain.stdout.slice(0, 500));

    const matrix = runAudit('--matrix');
    assert.equal(matrix.status, 0, matrix.stderr);
    assert.ok(matrix.stdout.includes('| Firmante (preset) |'), matrix.stdout.slice(0, 500));
    assert.ok(matrix.stdout.includes('Status geral'));
    assert.ok(matrix.stdout.includes(PROVENANCE_REGISTRY_VERSION));
  });

  it('T8 · presets reais: 16 insumos por firmante, sem calibrado inventado', () => {
    const provs: ParameterProvenance[] = [];
    for (const firm of DEFAULT_PROP_FIRMS_2026) {
      const ev = collectContractEvidence(firm);
      // walker cobre todos os ContractualValue (arrays expandem: 24–25/preset)
      assert.ok(ev.length >= 24, `${firm.id}: esperado ≥24 insumos, veio ${ev.length}`);
      provs.push(...ev);
    }
    const counts = summarizeEvidence(provs).counts;
    assert.ok(counts.verified > 0, 'sem nenhum verified');
    assert.ok(counts.unverified > 0, 'sem nenhum unverified');
    assert.equal(counts.calibrated, 0, 'calibrated inventado sem evidência');
    assert.equal(
      counts.verified + counts.unverified + counts.user_assumed + counts.calibrated + counts.missing + counts.historical,
      provs.length,
    );

    // overviews dos presets: status ∈ {verified, unverified, missing} — sem 'calibrated'
    const overallStatuses = new Set(DEFAULT_PROP_FIRMS_2026.map((f) => f.verificationStatus));
    for (const st of overallStatuses) {
      assert.ok(['verified', 'unverified', 'missing'].includes(st), `status geral ${st} inesperado`);
    }
    assert.equal(overallStatuses.has('calibrated'), false);
  });

  it('T9 · veredito honesto: cenário só com lacunas → illustrative, lacunas listadas', () => {
    const lacunas: ParameterProvenance[] = SCENARIO_INPUTS.map((i) => ({
      ...i,
      status: 'missing' as const,
      notes: 'não coletado',
      limitations: undefined,
      calibration: undefined,
    }));
    const summary = summarizeEvidence(lacunas);
    assert.equal(summary.verdict, 'illustrative');
    assert.ok(summary.label.includes('ilustrativo'), summary.label);
    assert.ok(summary.label.includes('não é previsão validada'), summary.label);
    assert.ok(summary.gapIds.length > 0);
    assert.equal(summary.counts.verified, 0);
    assert.equal(summary.counts.calibrated, 0);
    assert.equal(summary.hasUnsupported, true);
  });

  it('T10 · clone preserva evidenceSnapshot (JSON é a forma canônica do clone)', () => {
    const ev = buildScenarioEvidence(DEFAULT_PROP_FIRMS_2026[0]);
    const record = { id: 'sim-1', createdAt: '2026-12-10T00:00:00.000Z', evidenceSnapshot: ev, payload: { k: [1, 2] } };
    const cloned = cloneWithProvenance(record);
    assert.deepEqual(cloned, record);
    assert.deepEqual(cloned.evidenceSnapshot, ev);
    // deep: mutação do clone não afeta o original
    cloned.payload.k.push(3);
    assert.equal(record.payload.k.length, 2);
    // e o snapshot sobrevive ao roundtrip JSON (localStorage/exportação)
    assert.deepEqual(JSON.parse(JSON.stringify(cloned.evidenceSnapshot)), ev);
  });

  it('T11 · evidência do cenário construída a partir do preset ativo é consistente', () => {
    const firm = DEFAULT_PROP_FIRMS_2026[0];
    const ev = buildScenarioEvidence(firm);
    assert.equal(ev.registryVersion, PROVENANCE_REGISTRY_VERSION);
    // registro estático (16) + coleta contratual do preset (24–25)
    assert.equal(ev.total, 16 + collectContractEvidence(firm).length);
    assert.ok(ev.counts.verified > 0);
    assert.ok(['empirical', 'mixed', 'illustrative'].includes(ev.verdict));
    // enquanto houver lacuna, nunca 'empirical'
    if (ev.hasUnsupported) assert.notEqual(ev.verdict, 'empirical');
    // forma canônica salva em SavedSimulation.evidenceSnapshot
    const snapshot: EvidenceSummary = ev;
    const saved = { id: 's1', createdAt: '2026-12-10T00:00:00.000Z', evidenceSnapshot: snapshot } as unknown as SavedSimulation;
    assert.deepEqual(saved.evidenceSnapshot?.counts, ev.counts);
    assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), ev);
  });

  it('T12 · classificação de defaults: ilustrativos sem fonte nunca viram verified', () => {
    // Derivação direta dos defaults do motor: se o default ilustrativo fosse
    // marked verified, o registro inteiro ficaria 'empirical' — proibido.
    const illustratives = SCENARIO_INPUTS.filter((i) => i.origin === 'illustrative_default');
    assert.ok(illustratives.length >= 4, 'defaults ilustrativos devem estar inventariados');
    for (const i of illustratives) {
      assert.notEqual(i.status, 'verified', `${i.id} é ilustrativo e não pode ser verified`);
      assert.ok(i.limitations || i.notes, `${i.id} deve declarar limitação`);
    }
    const allIllustrativeSummary = summarizeEvidence(illustratives);
    assert.equal(allIllustrativeSummary.verdict, 'illustrative');
    // inputs do usuário são user_assumed (declarados, não validados)
    const userInputs = SCENARIO_INPUTS.filter((i) => i.origin === 'ui_default');
    assert.ok(userInputs.length > 0);
    for (const i of userInputs) assert.equal(i.status, 'user_assumed', `${i.id} deve ser user_assumed`);
  });

  it('T13 · compatibilidade R1/R2: fail-closed contratual e superfície estatística intactos', () => {
    const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
    const arb: ArbitrageInputs = {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: 2000,
      evaluationFeeUsd: 98,
      activationFeeUsd: 0,
      additionalProfitUsd: 150,
      totalTargetUsd: 3000,
      payoutGrossProfitUsd: 2000,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };

    // R1 · fail-closed: preset real completo; campo CRÍTICO missing → motor
    // lança ContractIncompleteError (nunca converte desconhecido em 0).
    const valid = validateFirmContract(firm);
    assert.equal(valid.isCompleteForSimulation, true, 'preset real completo esperado');
    // lacunas unverified seguem visíveis em ALGUM preset (fail-open seria silêncio)
    const firmComWarnings = DEFAULT_PROP_FIRMS_2026.find((f) => validateFirmContract(f).unverifiedWarnings.length > 0);
    assert.ok(firmComWarnings, 'algum preset deve expor unverifiedWarnings');

    const broken = {
      ...firm,
      evaluationRules: {
        ...firm.evaluationRules,
        phase1TargetUsd: makeMissing('meta da fase 1 não publicada'),
      },
    };
    const invalid = validateFirmContract(broken as PropFirmPreset);
    assert.equal(invalid.isCompleteForSimulation, false, 'phase1Target missing deve ser crítico');
    assert.ok(invalid.missingCriticalFields.length > 0);
    assert.throws(
      () => runMonteCarloSimulation(broken as PropFirmPreset, arb, 1.124, { numRuns: 100, seed: 424242 }),
      ContractIncompleteError,
    );

    // R1 · helpers de status preservados
    assert.equal(makeVerified(50, '2026-01-01', 'manual').status, 'verified');
    assert.equal(makeUnverified(50, 'sem fonte').status, 'unverified');
    assert.equal(makeMissing('não aplicável').missingReason, 'não aplicável');

    // R2 · superfície estatística continua no sumário
    const summary = runMonteCarloSimulation(firm as PropFirmPreset, arb, 1.124, {
      numRuns: 50,
      seed: 424242,
      journeyMode: 'lifecycle',
    });
    assert.ok(summary.standardErrorUsd > 0, 'standardErrorUsd ausente');
    assert.ok(summary.meanCi95LowUsd < summary.expectedNetUsd, 'IC95 ausente');
    assert.equal(summary.runSeedStrategy, 'shared_stream', 'default de seed do R2 deve permanecer');
    assert.equal(summary.independentSeeds, 1, 'shared_stream usa um seed compartilhado');
  });
});
