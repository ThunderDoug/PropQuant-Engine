/**
 * Histórico (aba History) — bateria §7 (12 cenários obrigatórios) +
 * indicadores/versões/exportação.
 *
 * `npm test` = node:test via tsx (NUNCA vitest/pytest).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';
import type { HistoryRecord } from '../src/types/history.ts';
import { STORAGE_KEYS } from '../src/utils/catalogStorage.ts';
import {
  APP_VERSION,
  dailyRunSourceFromKind,
  HISTORY_SCHEMA_VERSION,
  MAX_HISTORY_RECORDS,
  appendHistoryRecord,
  buildHistoryCsv,
  buildHistoryJson,
  compactDailySteps,
  computeMaxDrawdownUsd,
  diffHistorySnapshots,
  historyConfigHash,
  loadHistory,
  newHistoryId,
  queryHistory,
  recordResultUsd,
  redactSecretsDeep,
  summarizeHistory,
} from '../src/utils/history.ts';
import type { DailySimulationStep } from '../src/types/quant.ts';

// ---------------------------------------------------------------------------
// localStorage em memória (polyfill antes dos testes — store é lazy)
// ---------------------------------------------------------------------------

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const memStorage = new MemoryStorage();
(globalThis as unknown as { localStorage: Storage }).localStorage = memStorage;

beforeEach(() => {
  memStorage.clear();
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function mcSnapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    firmName: 'Apex',
    plan: '100K Static',
    contractVersion: '2026-09',
    config: { numRuns: 1000, seed: 42, journeyMode: 'lifecycle' },
    result: { expectedNetUsd: 1234.5, payoutSuccessRatePct: 61.2 },
    versions: { app: APP_VERSION, engine: 'r6-2026-12-10' },
    ...overrides,
  };
}

function dailySnapshot(kind: 'random' | 'manual' = 'random'): Record<string, unknown> {
  const steps = compactDailySteps(makeSteps(3));
  return {
    sessionId: 'sess-fixture',
    kind,
    source: dailyRunSourceFromKind(kind),
    firmName: 'Lucid',
    plan: '50K Two-Step',
    result: {
      status: 'Em Andamento',
      totalDays: 3,
      finalNetOutcomeUsd: 450.25,
      feesPaidTotalUsd: 120,
      payoutsCount: 0,
    },
    payoutEligibility: { isEligible: false, blockedReasons: ['min_days'] },
    steps,
    versions: { app: APP_VERSION },
  };
}

function makeSteps(n: number): DailySimulationStep[] {
  return Array.from({ length: n }, (_, i) => ({
    dayIndex: i + 1,
    entryId: `day-${i + 1}`,
    phase: 'Avaliação',
    lifecycleState: 'Em Avaliação',
    mesaPnlUsd: 100,
    commissionAndFeesUsd: 0,
    netMesaPnlUsd: 100,
    intradayPeakOffsetUsd: 0,
    intradayAdverseOffsetUsd: 0,
    mesaPhaseEquityUsd: 1000 + i * 100,
    mesaPhasePnlUsd: 100 * (i + 1),
    drawdownFloorUsd: 0,
    drawdownRemainingUsd: 900 - i * 100,
    brokerDailyPnlUsd: -20,
    brokerCumulativePnlUsd: -20 * (i + 1),
    appliedHedgeFactor: 1,
    feesPaidCumulativeUsd: 0,
    combinedNetCashflowUsd: 80 * (i + 1),
  })) as unknown as DailySimulationStep[];
}

function seedRecords(): void {
  appendHistoryRecord({
    type: 'mc_run',
    status: 'completed',
    timestamp: '2026-12-01T10:00:00.000Z',
    configHash: historyConfigHash({ a: 1 }),
    snapshot: mcSnapshot(),
  });
  appendHistoryRecord({
    type: 'daily_run',
    status: 'completed',
    timestamp: '2026-12-02T11:00:00.000Z',
    snapshot: dailySnapshot(),
  });
  appendHistoryRecord({
    type: 'scenario_save',
    status: 'completed',
    timestamp: '2026-12-03T12:00:00.000Z',
    sourceRef: { kind: 'scenario', id: 'sim-1', name: 'Apex · 100K' },
    snapshot: { scenarioId: 'sim-1', firmName: 'Apex', plan: '100K', params: { lots: 2 } },
  });
  appendHistoryRecord({
    type: 'dataset_import',
    status: 'completed',
    timestamp: '2026-12-04T13:00:00.000Z',
    snapshot: {
      fileName: 'funded.csv',
      datasetName: 'funded',
      fingerprint: 'abc123',
      recordsImported: 100,
      validRows: 98,
      rejectedRows: 2,
    },
  });
  appendHistoryRecord({
    type: 'config_change',
    status: 'completed',
    timestamp: '2026-12-05T14:00:00.000Z',
    snapshot: { setting: 'selectedFirm', firmName: 'FTMO' },
  });
}

// ---------------------------------------------------------------------------

describe('History tab (persistência, integridade, consulta, exportação)', () => {
  // §7.1 — simulações persistem
  it('persists MC and daily simulation records with their execution snapshots', () => {
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      configHash: historyConfigHash({ numRuns: 100 }),
      snapshot: mcSnapshot(),
    });
    appendHistoryRecord({ type: 'daily_run', status: 'completed', snapshot: dailySnapshot() });

    const records = loadHistory();
    assert.equal(records.length, 2);
    const mc = records.find((r) => r.type === 'mc_run')!;
    const daily = records.find((r) => r.type === 'daily_run')!;
    const mcSnap = mc.snapshot as { result: { expectedNetUsd: number } };
    assert.equal(mcSnap.result.expectedNetUsd, 1234.5);
    assert.ok(daily.timestamp, 'timestamp UTC gravado');
    assert.equal(mc.status, 'completed');
    assert.equal(mc.version.app, APP_VERSION);
    assert.equal(mc.version.recordSchema, HISTORY_SCHEMA_VERSION);
  });

  // §7.2 — sessions registradas (paper testing)
  it('records paper-testing sessions with session ID, events and payout eligibility', () => {
    const sessionId = newHistoryId('daily_run');
    const rec = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      id: sessionId,
      // H1: apenas sessão salva explicitamente é classificada como paper.
      snapshot: { ...dailySnapshot('manual'), sessionId },
    });
    const loaded = loadHistory().find((r) => r.id === rec.id)!;
    assert.ok(loaded.categories.includes('paper_session'));
    assert.ok(
      !loaded.categories.includes('simulation'),
      'H1: manual NÃO é classificada também como simulação gerada',
    );
    assert.equal(
      loaded.snapshot.source,
      'manual_paper_session',
      'H1: fonte original preservada no snapshot imutável',
    );
    const snap = loaded.snapshot as {
      sessionId: string;
      payoutEligibility: { isEligible: boolean };
      steps: unknown[];
      result: { finalNetOutcomeUsd: number };
    };
    assert.equal(snap.sessionId, loaded.id, 'session ID = id do registro');
    assert.equal(snap.payoutEligibility.isEligible, false);
    assert.equal(snap.steps.length, 3);
    assert.equal(snap.result.finalNetOutcomeUsd, 450.25);
  });

  // §7.3 — modificação preserva versões anteriores
  it('keeps every scenario version: modifying and re-saving never overwrites the original', () => {
    const originalParams = { lots: 2, hedgeFactor: 1.5 };
    appendHistoryRecord({
      type: 'scenario_save',
      status: 'completed',
      timestamp: '2026-12-01T00:00:00.000Z',
      id: 'scen-v1',
      snapshot: { scenarioId: 'sim-1', firmName: 'Apex', params: { ...originalParams } },
    });
    appendHistoryRecord({
      type: 'scenario_save',
      status: 'completed',
      timestamp: '2026-12-02T00:00:00.000Z',
      id: 'scen-v2',
      snapshot: { scenarioId: 'sim-1', firmName: 'Apex', params: { lots: 5, hedgeFactor: 2 } },
    });

    const records = loadHistory();
    assert.equal(records.length, 2, 'ambas as versões coexistem');
    const v1 = records.find((r) => r.id === 'scen-v1')!;
    assert.deepEqual(
      (v1.snapshot as { params: { lots: number } }).params,
      originalParams,
      'params originais intactos após a modificação',
    );
    const v2 = records.find((r) => r.id === 'scen-v2')!;
    assert.equal((v2.snapshot as { params: { lots: number } }).params.lots, 5);
  });

  // §7.4 — importação registrada
  it('records dataset imports with fingerprint, counts and validation outcome', () => {
    appendHistoryRecord({
      type: 'dataset_import',
      status: 'completed',
      relatedIds: ['deadbeef'],
      snapshot: {
        fileName: 'funded.csv',
        fingerprint: 'deadbeef',
        rawRowCount: 120,
        recordsImported: 100,
        validRows: 98,
        rejectedRows: 2,
        validationStatus: 'valid_warnings',
      },
    });
    const [record] = loadHistory();
    assert.equal(record.type, 'dataset_import');
    const snap = record.snapshot as Record<string, unknown>;
    assert.equal(snap.fingerprint, 'deadbeef');
    assert.equal(snap.rejectedRows, 2);
    assert.equal(snap.validationStatus, 'valid_warnings');
    assert.deepEqual(record.relatedIds, ['deadbeef']);
  });

  // §7.5 — sobrevive a restart
  it('survives an app restart: records are read back from persistent storage', () => {
    appendHistoryRecord({ type: 'mc_run', status: 'completed', snapshot: mcSnapshot() });
    appendHistoryRecord({ type: 'daily_run', status: 'completed', snapshot: dailySnapshot() });

    // "Restart": nenhum estado em memória do módulo — apenas o storage.
    const raw = memStorage.getItem(STORAGE_KEYS.history);
    assert.ok(raw, 'envelope persistido');
    const restarted = loadHistory();
    assert.equal(restarted.length, 2);
    assert.equal(restarted[0].type, 'mc_run');
    assert.equal(restarted[1].type, 'daily_run');
  });

  // §7.6 — busca e filtros
  it('searches and filters by text, category, status and period', () => {
    seedRecords();

    const byText = queryHistory(loadHistory(), { text: 'apex' });
    assert.equal(byText.total, 2, 'busca casa mesa (mc) e cenário');

    const byDataset = queryHistory(loadHistory(), { text: 'funded.csv' });
    assert.equal(byDataset.total, 1);

    const byCategory = queryHistory(loadHistory(), { categories: ['dataset_import'] });
    assert.equal(byCategory.total, 1);
    assert.equal(byCategory.items[0].type, 'dataset_import');

    // H1: seed é GERADO — não pode aparecer como paper session.
    const paper = queryHistory(loadHistory(), { categories: ['paper_session'] });
    assert.equal(paper.total, 0, 'H1: simulação gerada não conta como sessão paper');

    const failed = appendHistoryRecord({ type: 'mc_run', status: 'failed', snapshot: {} });
    assert.equal(queryHistory(loadHistory(), { status: 'failed' }).total, 1);
    assert.equal(queryHistory(loadHistory(), { status: 'completed' }).total, 5);
    assert.ok(failed.status === 'failed');

    // tzOffsetMinutes explícito = determinístico independente do fuso da máquina (H2).
    const period = queryHistory(loadHistory(), {
      dateFrom: '2026-12-02',
      dateTo: '2026-12-03',
      tzOffsetMinutes: 0,
    });
    assert.equal(period.total, 2, 'filtro de período (dia local) retorna só 02–03');
    const beforePeriod = queryHistory(loadHistory(), { dateFrom: '2099-01-01' });
    assert.equal(beforePeriod.total, 0, 'período futuro não casa nenhum registro');

    // H1: apenas a sessão MANUAL explícita vira paper_session.
    const manual = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-07T10:00:00.000Z',
      snapshot: dailySnapshot('manual'),
    });
    assert.ok(manual.categories.includes('paper_session'));
    assert.equal(
      queryHistory(loadHistory(), { categories: ['paper_session'] }).total,
      1,
      'sessão manual explícita é encontrável pela categoria',
    );
    assert.ok(
      !queryHistory(loadHistory(), { categories: ['simulation'] })
        .items.some((r) => r.id === manual.id),
      'H1: manual nunca aparece como simulação gerada',
    );
  });

  // §7.7 — ordenação e paginação
  it('sorts by date/result and paginates deterministically', () => {
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-01T00:00:00.000Z',
      snapshot: mcSnapshot({ result: { expectedNetUsd: -50 } }),
    });
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-02T00:00:00.000Z',
      snapshot: mcSnapshot({ result: { expectedNetUsd: 200 } }),
    });
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-03T00:00:00.000Z',
      snapshot: mcSnapshot({ result: { expectedNetUsd: -10 } }),
    });
    const records = loadHistory();

    const desc = queryHistory(records, { sort: 'timestamp', direction: 'desc' });
    assert.deepEqual(
      desc.items.map((r) => r.timestamp),
      ['2026-12-03T00:00:00.000Z', '2026-12-02T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
    );

    const byResult = queryHistory(records, { sort: 'result', direction: 'asc' });
    assert.deepEqual(
      byResult.items.map((r) => recordResultUsd(r)),
      [-50, -10, 200],
      'ordenação por resultado crescente',
    );

    const page0 = queryHistory(records, { pageSize: 2, page: 0 });
    const page1 = queryHistory(records, { pageSize: 2, page: 1 });
    assert.equal(page0.items.length, 2);
    assert.equal(page1.items.length, 1);
    assert.equal(page0.pageCount, 2);
    assert.equal(page0.total, 3);
    const ids = new Set([...page0.items, ...page1.items].map((r) => r.id));
    assert.equal(ids.size, 3, 'sem sobreposição entre páginas');
  });

  // §7.8 — nunca sobrescrevem silenciosamente
  it('never silently overwrites an existing record (append is idempotent by ID)', () => {
    const id = 'hist-fixed-1';
    appendHistoryRecord({
      id,
      type: 'mc_run',
      status: 'completed',
      snapshot: mcSnapshot({ result: { expectedNetUsd: 100 } }),
    });
    appendHistoryRecord({
      id,
      type: 'mc_run',
      status: 'failed', // tentativa de "atualizar" para falha
      snapshot: { result: { expectedNetUsd: -999 } },
    });

    const records = loadHistory();
    assert.equal(records.length, 1, 'duplicata não cria nem substitui registro');
    const rec = records[0];
    assert.equal(rec.status, 'completed', 'status original preservado');
    assert.equal(
      (rec.snapshot as { result: { expectedNetUsd: number } }).result.expectedNetUsd,
      100,
      'snapshot original preservado',
    );
    assert.ok(Object.isFrozen(rec), 'registro congelado (imutável)');
    assert.throws(() => {
      (rec as { status: string }).status = 'failed';
    }, TypeError);
  });

  // §7.9 — reruns criam novos registros vinculados
  it('creates a NEW record for reruns, linked to the original via rerunOf', () => {
    const configHash = historyConfigHash({ numRuns: 500, seed: 7 });
    const first = appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      configHash,
      snapshot: mcSnapshot(),
    });
    const second = appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      configHash,
      snapshot: mcSnapshot({ result: { expectedNetUsd: 999 } }),
    });

    assert.notEqual(second.id, first.id, 'rerun é um registro NOVO');
    assert.equal(second.rerunOf, first.id, 'vinculado ao original');
    const third = appendHistoryRecord({ type: 'mc_run', status: 'completed', configHash, snapshot: {} });
    assert.equal(third.rerunOf, first.id, 'cadeia aponta sempre ao original');
    assert.equal(loadHistory().length, 3);
    // Config diferente → sem vínculo
    const other = appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      configHash: historyConfigHash({ numRuns: 1, seed: 1 }),
      snapshot: {},
    });
    assert.equal(other.rerunOf, undefined);
  });

  // §7.10 — registros legacy exibidos com marcação, sem invenção
  it('flags legacy/incomplete records instead of inventing missing metadata', () => {
    const legacyRaw = {
      version: 1,
      records: [
        {
          id: 'hist-legacy-1',
          type: 'mc_run',
          status: 'completed',
          // sem timestamp, sem version, sem snapshot
          snapshot: {},
        },
        {
          id: 'hist-incomplete-1',
          type: 'daily_run',
          timestamp: '2026-11-01T00:00:00.000Z',
          status: 'completed',
          // sem version
          snapshot: { firmName: 'Mesa' },
        },
      ],
    };
    memStorage.setItem(STORAGE_KEYS.history, JSON.stringify(legacyRaw));

    const records = loadHistory();
    assert.equal(records.length, 2, 'registros legacy são exibidos, não descartados');
    const legacy = records.find((r) => r.id === 'hist-legacy-1')!;
    assert.equal(legacy.metadataQuality, 'legacy');
    assert.equal(legacy.timestamp, undefined, 'timestamp NÃO é inventado');
    const incomplete = records.find((r) => r.id === 'hist-incomplete-1')!;
    assert.equal(incomplete.metadataQuality, 'incomplete');

    // Busca/ordenação continuam funcionando (legacy sem data ordena ao fim)
    const sorted = queryHistory(records, { sort: 'timestamp', direction: 'desc' });
    assert.equal(sorted.items[sorted.items.length - 1].id, 'hist-legacy-1');
    const searched = queryHistory(records, { text: 'mesa' });
    assert.equal(searched.total, 1);
  });

  // §7.11 — exports CSV/JSON preservam dados e neutralizam fórmulas
  it('exports CSV/JSON preserving data, neutralizing formulas and redacting secrets', () => {
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      id: 'hist-export-1',
      snapshot: mcSnapshot({
        firmName: '=SUM(A1:A9)',
        apiKey: 'chave-secreta-123',
        note: 'uso com ghp_abcdefgh12345678',
      }),
    });
    appendHistoryRecord({ type: 'daily_run', status: 'completed', snapshot: dailySnapshot() });
    const records = loadHistory();

    const csv = buildHistoryCsv(records);
    assert.ok(csv.includes('hist-export-1'), 'id preservado no CSV');
    assert.ok(csv.includes("'=SUM(A1:A9)"), 'fórmula CSV neutralizada com apóstrofo');
    assert.ok(!csv.includes('\n=SUM'), 'nenhuma linha começa com fórmula');
    assert.ok(csv.includes('daily_run'), 'tipos preservados');
    const csvLines = csv.trim().split('\n');
    assert.equal(csvLines.length, records.length + 1, 'cabeçalho + 1 linha por registro');

    const json = buildHistoryJson(records, '2026-12-10T00:00:00.000Z');
    const parsed = JSON.parse(json) as { format: string; records: HistoryRecord[] };
    assert.equal(parsed.format, 'propquant-history');
    assert.equal(parsed.records.length, records.length);
    assert.equal(parsed.records[0].id, 'hist-export-1');
    assert.ok(!json.includes('chave-secreta-123'), 'segredo redigido no export');
    assert.ok(!json.includes('ghp_abcdefgh12345678'), 'token redigido no export');
    assert.ok(json.includes('[REDACTED]'));
  });

  // §7.12 — dados inválidos não corrompem o histórico
  it('malformed history data never corrupts existing records', () => {
    // 1) JSON inválido → load vazio + backup preservado
    memStorage.setItem(STORAGE_KEYS.history, '{not-json!!');
    assert.deepEqual(loadHistory(), [], 'load de JSON inválido retorna vazio (sem crash)');
    const backup = memStorage.getItem(STORAGE_KEYS.historyCorruptBackup);
    assert.ok(backup, 'bruto preservado em backup (não descartado)');
    assert.ok(backup!.includes('not-json'));

    // 2) store volta a funcionar após o dados inválidos
    appendHistoryRecord({ type: 'mc_run', status: 'completed', snapshot: mcSnapshot() });
    assert.equal(loadHistory().length, 1, 'novo registro persistido após recuperação');

    // 3) registros inválidos (sem id) são retirados do ativo mas preservados
    memStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({
        version: 1,
        records: [
          { type: 'mc_run', status: 'completed', snapshot: {} }, // sem id → inválido
          {
            id: 'hist-ok-1',
            type: 'mc_run',
            status: 'completed',
            timestamp: '2026-12-01T00:00:00.000Z',
            version: { app: APP_VERSION, recordSchema: 1 },
            snapshot: { firmName: 'Íntegra' },
          },
        ],
      }),
    );
    const after = loadHistory();
    assert.equal(after.length, 1, 'registro íntegro permanece');
    assert.equal(after[0].id, 'hist-ok-1');
    const backup2 = memStorage.getItem(STORAGE_KEYS.historyCorruptBackup);
    assert.ok(backup2 && backup2.includes('invalid_records'), 'inválido preservado em quarentena');

    // 4) envelope com versão desconhecida não quebra (tratado como registro-base)
    memStorage.setItem(STORAGE_KEYS.history, JSON.stringify({ version: 999, records: [] }));
    assert.deepEqual(loadHistory(), []);
  });

  // Extras — indicadores, versão da app, retenção, maxDD, diff
  it('summarizes indicators (totals, profit vs loss, avg net, datasets)', () => {
    seedRecords();
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-06T15:00:00.000Z',
      snapshot: mcSnapshot({ result: { expectedNetUsd: -200 } }),
    });
    const summary = summarizeHistory(loadHistory());
    assert.equal(summary.totalRecords, 6);
    assert.equal(summary.totalSimulations, 3, '2 mc_run + 1 daily gerado (H1)');
    assert.equal(summary.totalSessions, 0, 'H1: seed não tem sessão manual — gerado não eleva paper');
    assert.equal(summary.profitableCount, 2, 'mc +1234.50 e daily +450.25');
    assert.equal(summary.unprofitableCount, 1, 'mc −200');
    assert.equal(summary.datasetsImported, 1);
    assert.ok(summary.avgNetUsd !== null);
    const expectedAvg = (1234.5 + 450.25 - 200) / 3;
    assert.ok(Math.abs(summary.avgNetUsd! - expectedAvg) < 0.01);

    // H1: a manual eleva a sessão certa e NÃO eleva simulações geradas.
    appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-07T10:00:00.000Z',
      snapshot: dailySnapshot('manual'),
    });
    const afterManual = summarizeHistory(loadHistory());
    assert.equal(afterManual.totalSimulations, 3, 'H1: manual não soma em simulações geradas');
    assert.equal(afterManual.totalSessions, 1, 'H1: manual soma em sessões (paper)');
  });

  it('keeps APP_VERSION in parity with package.json and enforces the retention cap', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    assert.equal(APP_VERSION, pkg.version, 'APP_VERSION espelha package.json');

    // Retenção: cap documentado — os mais antigos saem, os novos entram.
    for (let i = 0; i < MAX_HISTORY_RECORDS + 5; i += 1) {
      appendHistoryRecord({
        id: `hist-cap-${i}`,
        type: 'config_change',
        status: 'completed',
        timestamp: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}.000Z`,
        snapshot: { i },
      });
    }
    const records = loadHistory();
    assert.equal(records.length, MAX_HISTORY_RECORDS);
    assert.equal(records.some((r) => r.id === 'hist-cap-0'), false, 'mais antigo evictado');
    assert.equal(records[records.length - 1].id, `hist-cap-${MAX_HISTORY_RECORDS + 4}`);
  });

  it('computes max drawdown from the recorded series and diffs scenario versions', () => {
    const steps = compactDailySteps(makeSteps(3));
    // série: +80, +80, -200 → pico 160, trough -40 → dd = 200
    steps[0] = { ...steps[0], mesa: 100, bday: -20 };
    steps[1] = { ...steps[1], mesa: 100, bday: -20 };
    steps[2] = { ...steps[2], mesa: -160, bday: -40 };
    assert.equal(computeMaxDrawdownUsd(steps), 200);

    const diffs = diffHistorySnapshots(
      { params: { lots: 2 }, outputs: { scenarioANet: 10 } },
      { params: { lots: 5 }, outputs: { scenarioANet: 10 } },
    );
    assert.equal(diffs.length, 1);
    assert.equal(diffs[0].path, 'params.lots');
    assert.equal(diffs[0].a, '2');
    assert.equal(diffs[0].b, '5');
  });

  it('redacts credential-shaped strings anywhere in exported structures', () => {
    const redacted = redactSecretsDeep({
      nested: { token: 'abc' },
      message: 'connect with AKIA1234567890ABCD now',
      safe: 'funded dataset v1',
    }) as unknown as { nested: Record<string, unknown>; message: string; safe: string };
    assert.equal(redacted.nested.token, '[REDACTED]');
    assert.equal(redacted.message, '[REDACTED]');
    assert.equal(redacted.safe, 'funded dataset v1');
  });

  it('fails loudly when localStorage is unavailable (no silent in-memory success)', () => {
    const original = (globalThis as { localStorage?: Storage }).localStorage;
    delete (globalThis as { localStorage?: Storage }).localStorage;
    try {
      assert.throws(
        () => appendHistoryRecord({ type: 'mc_run', status: 'completed', snapshot: {} }),
        /localStorage indisponível/,
      );
    } finally {
      (globalThis as { localStorage?: Storage }).localStorage = original;
    }
  });
});
