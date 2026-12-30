/**
 * R6 · Workstream C — evidência de SavedSimulation.
 * Categorias: round-trip, compatibilidade legado, paridade API/export,
 * badge nunca "calibrado/verde" para ilustrativo, clone preserva evidência.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { SavedSimulation } from '../src/types/quant';
import { PROVENANCE_REGISTRY_VERSION, cloneWithProvenance, SCENARIO_INPUTS } from '../src/utils/quant/provenance';
import {
  buildCalibrationSnapshot,
  captureSavedEvidence,
  deriveEvidenceBadge,
  ENGINE_VERSION,
  getEngineMismatchNotice,
  getScenarioComparisonNotice,
  migrateSavedSimulations,
  normalizeSavedSimulation,
} from '../src/utils/quant/savedScenarioEvidence';

const LEGACY_RECORD: Partial<SavedSimulation> = {
  id: 'sim-legacy',
  createdAt: '2025-11-01T00:00:00.000Z',
  firmName: 'Mesa X',
  firmModel: 'Flex 50k',
  hedgeFactor: 1.124,
  scenarioANet: -100,
  scenarioBFirstNet: 200,
  bonusPct: 10,
  arbitrageInputs: {} as SavedSimulation['arbitrageInputs'],
  instrumentId: 'US100',
  propFirmLot: 1,
  brokerHedgeLot: 2,
  requiredEquityUsd: 1000,
  realDepositUsd: 500,
};

describe('R6 · SavedSimulation evidence preservation (Workstream C)', () => {
  it('T1 · novo salvamento captura bundle completo (registry, opções, saídas, engine)', () => {
    const summary = {
      expectedNetUsd: -2705.36,
      expectedExternalCashNetUsd: -2500,
      meanCi95LowUsd: -2913,
      meanCi95HighUsd: -2498,
      payoutSuccessRatePct: 45.4,
      negativeOutcomeRatePct: 59.8,
      stopOutRatePct: 69.3,
      avgDaysToFinish: 22.1,
      avgMaxBrokerOutlayUsd: 4075,
      executionCostPerDayUsd: 0,
      numRuns: 1000,
      payoutCount: 454,
      incompleteCount: 10,
      invalidCount: 2,
      payoutSuccessDenominator: 998,
      statSampleSize: 998,
      statPopulation: 'all_runs',
      payoutReceiptAssumption: 'assumed_paid_on_receipt',
      cashAccountingDisclosure: 'receipt no ledger',
    } as Parameters<typeof captureSavedEvidence>[0]['summary'];
    const evidence = captureSavedEvidence({
      mcContext: { numRuns: 1000, fundedWinRatePct: 92 },
      summary,
      datasetRef: {
        id: 'ds-abc',
        name: 'meu-dataset',
        version: 'v2',
        fingerprint: 'f'.repeat(64),
        periodStart: '2025-01-01',
        periodEnd: '2025-12-31',
        nAccountDays: 400,
        nAccounts: 6,
        sourceClass: 'user_provided',
      },
    });
    assert.equal(evidence.evidenceStatus, 'captured');
    assert.equal(evidence.engineVersion, ENGINE_VERSION);
    assert.equal(evidence.registryVersion, PROVENANCE_REGISTRY_VERSION);
    assert.equal(evidence.calibrationSnapshot?.registryVersion, PROVENANCE_REGISTRY_VERSION);
    assert.ok((evidence.mcContext as { numRuns?: number })?.numRuns === 1000);
    assert.equal(evidence.keyOutputs?.expectedNetUsd, -2705.36);
    assert.equal(evidence.keyOutputs?.expectedExternalCashNetUsd, -2500);
    assert.equal(evidence.keyOutputs?.payoutCount, 454);
    assert.equal(evidence.keyOutputs?.payoutSuccessDenominator, 998);
    assert.equal(evidence.keyOutputs?.invalidCount, 2);
    assert.equal(evidence.keyOutputs?.statSampleSize, 998);
    assert.equal(evidence.mcContext?.payoutReceiptAssumption, 'assumed_paid_on_receipt');
    assert.equal(evidence.mcContext?.statPopulation, 'all_runs');
    assert.equal(evidence.mcContext?.invalidCount, 2);
    assert.equal(evidence.datasetRef?.fingerprint, 'f'.repeat(64));

    // roundtrip JSON (save → load/export)
    const record = { ...LEGACY_RECORD, ...evidence } as unknown as Record<string, unknown>;
    const roundtrip = JSON.parse(JSON.stringify(record));
    assert.deepEqual(roundtrip.calibrationSnapshot, evidence.calibrationSnapshot);
    assert.equal(roundtrip.evidenceStatus, 'captured');
  });

  it('T2 · registro legado vira explicitamente "unknown_legacy" — nunca inferido dos valores', () => {
    const migrated = migrateSavedSimulations([LEGACY_RECORD]);
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0]!.evidenceStatus, 'unknown_legacy');
    // nenhum campo de verificação é inventado
    assert.equal(migrated[0]!.calibrationSnapshot, undefined);
    assert.equal(migrated[0]!.engineVersion, undefined);
    // e o original não é mutado
    assert.equal((LEGACY_RECORD as { evidenceStatus?: string }).evidenceStatus, undefined);
    // lista inválida → []
    assert.deepEqual(migrateSavedSimulations('nope'), []);
    assert.deepEqual(migrateSavedSimulations(null), []);
    // registro R6 já migrado é preservado
    const captured = { id: 'x', evidenceStatus: 'captured' as const };
    assert.equal(normalizeSavedSimulation(captured).evidenceStatus, 'captured');
    // registro corrompido lança (nunca reescrito em silêncio)
    assert.throws(() => normalizeSavedSimulation({ semId: true }));
  });

  it('T3 · selo de evidência: ilustrativo NUNCA é verde/calibrado; legado = desconhecido', () => {
    const snapshot = buildCalibrationSnapshot();
    assert.equal(snapshot.registryVersion, PROVENANCE_REGISTRY_VERSION);
    // fundedWinRate vem do REGISTRO como unverified (R3/R4 preservados)
    const fwr = snapshot.params.find((p) => p.id === 'sim.fundedWinRatePct');
    assert.ok(fwr, 'parâmetro presente no snapshot');
    assert.equal(fwr!.status, 'unverified');
    assert.equal(fwr!.origin, 'illustrative_default');

    const illustrative = deriveEvidenceBadge({
      evidenceStatus: 'captured',
      calibrationSnapshot: snapshot,
    });
    assert.equal(illustrative.kind, 'illustrative');
    assert.notEqual(illustrative.tone, 'emerald', 'ilustrativo nunca usa verde');

    const legacy = deriveEvidenceBadge({});
    assert.equal(legacy.kind, 'missing');
    assert.equal(legacy.tone, 'slate');

    // forged "calibrated" só aparece se o REGISTRO um dia aprovar (aqui: não há)
    const forgedOk = deriveEvidenceBadge({
      evidenceStatus: 'captured',
      calibrationSnapshot: {
        registryVersion: PROVENANCE_REGISTRY_VERSION,
        params: [{ id: 'sim.fundedWinRatePct', value: '92', status: 'unverified', origin: 'illustrative_default' }],
      },
    });
    assert.notEqual(forgedOk.kind, 'calibrated');

    // todos os parâmetros do snapshot são status conhecidos do registro
    const allowed = new Set(SCENARIO_INPUTS.map((i) => i.status));
    for (const p of snapshot.params) assert.ok(allowed.has(p.status as never), p.id);
  });

  it('T4 · clone/export preservam evidência (JSON canônico)', () => {
    const evidence = captureSavedEvidence({});
    const record = { ...LEGACY_RECORD, ...evidence } as unknown as SavedSimulation;
    const cloned = cloneWithProvenance(record);
    assert.deepEqual(cloned.calibrationSnapshot, record.calibrationSnapshot);
    assert.equal(cloned.evidenceStatus, 'captured');
    assert.equal(cloned.engineVersion, ENGINE_VERSION);
    // export/import via string JSON
    const imported = JSON.parse(JSON.stringify(cloned)) as SavedSimulation;
    assert.deepEqual(imported.datasetRef ?? null, record.datasetRef ?? null);
    assert.equal(imported.registryVersion, PROVENANCE_REGISTRY_VERSION);
  });

  it('T5 · resultado de outro motor fica identificado e não é apresentado como comparável', () => {
    assert.equal(ENGINE_VERSION, 'r37-2026-12-23');
    // A migração não toca na versão gravada: o registro da r9 continua da r9.
    const r9 = { ...LEGACY_RECORD, ...captureSavedEvidence({}), engineVersion: 'r9-2026-12-23' };
    assert.equal(migrateSavedSimulations([r9])[0]!.engineVersion, 'r9-2026-12-23');

    assert.equal(getEngineMismatchNotice(ENGINE_VERSION), null);
    assert.match(getEngineMismatchNotice('r9-2026-12-23')!, /r9-2026-12-23 × r37-2026-12-23.*não são comparáveis/);
    assert.match(getEngineMismatchNotice(undefined)!, /sem versão/);

    const saved = (engineVersion?: string | null) => ({ snapshot: { evidence: { engineVersion } } });
    assert.equal(getScenarioComparisonNotice(saved(ENGINE_VERSION), saved(ENGINE_VERSION)), null);
    assert.equal(getScenarioComparisonNotice(saved('r9-2026-12-23'), saved('r9-2026-12-23')), null);
    assert.match(getScenarioComparisonNotice(saved('r9-2026-12-23'), saved(ENGINE_VERSION))!, /não são comparáveis/);
    // Dois registros sem versão podem ser de motores diferentes: também avisa.
    assert.match(getScenarioComparisonNotice(saved(null), { snapshot: {} })!, /sem versão × sem versão/);

    const receiptSaved = (assumption?: string) => ({
      snapshot: {
        evidence: {
          engineVersion: ENGINE_VERSION,
          payoutReceiptAssumption: assumption,
        },
      },
    });
    assert.equal(
      getScenarioComparisonNotice(
        receiptSaved('assumed_paid_on_receipt'),
        receiptSaved('assumed_paid_on_receipt'),
      ),
      null,
    );
    assert.match(
      getScenarioComparisonNotice(
        receiptSaved('assumed_paid_on_eligibility'),
        receiptSaved('assumed_paid_on_receipt'),
      )!,
      /evidência de receipt não é comparável/,
    );
    assert.match(
      getScenarioComparisonNotice(receiptSaved(), receiptSaved('assumed_paid_on_receipt'))!,
      /não registrada/,
    );
  });
});
