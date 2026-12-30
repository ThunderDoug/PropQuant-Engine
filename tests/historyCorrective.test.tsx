/**
 * Corretivo final do Histórico (revisão independente) — H1..H4.
 *
 * H1: classificação por FONTE explícita (gerado vs. manual), indicadores
 *     exclusivos, nenhum status de broker-verificação inferido, fonte
 *     preservada no snapshot, legacy sem fonte permanece unknown.
 * H2: filtro de data pelo dia de calendário LOCAL (ISO UTC no storage,
 *     offsets explícitos nos testes — determinístico, sem depender do fuso
 *     da máquina), pontas dateFrom/dateTo inclusivas, inválidos/ausentes
 *     tratados com segurança, sem migrar timestamps.
 * H3: validação de schema version (suportado = 1): v999 não é interpretado
 *     como v1, não appenda, não sobrescreve, não downgrade; bruto intacto;
 *     aviso de compatibilidade visível na UI; storage incompatível → escrita
 *     falha explícita; recovery explícito; v1 com campos desconhecidos ok.
 * H4: limitações de integridade documentadas (constante testável + UI),
 *     sem alegação de auditoria regulatória/imutabilidade criptográfica.
 *
 * `npm test` = node:test via tsx (NUNCA vitest/pytest).
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { HistoryModule } from '../src/components/HistoryModule.tsx';
import type { DailyRunSource, HistoryCategory } from '../src/types/history.ts';
import { STORAGE_KEYS } from '../src/utils/catalogStorage.ts';
import {
  appendHistoryRecord,
  dailyRunDisclaimer,
  dailyRunSourceFromKind,
  HISTORY_INTEGRITY_NOTICE,
  HISTORY_SCHEMA_VERSION,
  localCalendarDay,
  loadHistory,
  loadHistoryStatus,
  LOCAL_PAPER_EXECUTION,
  PAPER_SESSION_NOTICE,
  queryHistory,
  summarizeHistory,
} from '../src/utils/history.ts';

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

describe('Corretivo H1–H4 (classificação por fonte, data local, versão, integridade)', () => {
  // ------------------------------- H1 ------------------------------------

  it('classifica cada fonte de daily_run explicitamente (H1)', () => {
    const cases: Array<[DailyRunSource, HistoryCategory[]]> = [
      ['random_simulation', ['simulation']],
      ['approval_preset', ['simulation']],
      ['stopout_preset', ['simulation']],
      ['manual_paper_session', ['paper_session']],
    ];
    for (const [source, expected] of cases) {
      const kind =
        source === 'manual_paper_session'
          ? 'manual'
          : source === 'approval_preset'
            ? 'approval'
            : source === 'stopout_preset'
              ? 'stopout'
              : 'random';
      assert.equal(dailyRunSourceFromKind(kind), source, `kind legado → fonte ${source}`);
      const rec = appendHistoryRecord({
        type: 'daily_run',
        status: 'completed',
        timestamp: '2026-12-01T10:00:00.000Z',
        snapshot: { kind, source, firmName: 'Lucid', plan: '50K Two-Step' },
      });
      assert.deepEqual(rec.categories, expected, `classificação da fonte ${source}`);
    }

    // Vocabulário legado: apenas `kind` (sem `source`) → mapeado, nunca dupla.
    const legacyManual = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-02T10:00:00.000Z',
      snapshot: { kind: 'manual' },
    });
    assert.deepEqual(legacyManual.categories, ['paper_session']);
    const legacyRandom = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-03T10:00:00.000Z',
      snapshot: { kind: 'random' },
    });
    assert.deepEqual(legacyRandom.categories, ['simulation']);

    // Sem fonte suficiente → UNKNOWN: sem categoria e legacy, NUNCA
    // reclassificado silenciosamente (nem para simulation nem para paper).
    const unknown = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-11-20T12:00:00.000Z',
      snapshot: { firmName: 'Legado' },
    });
    assert.deepEqual(unknown.categories, [], 'sem fonte → sem categoria no append');
    const loadedUnknown = loadHistory().find((r) => r.id === unknown.id)!;
    assert.deepEqual(loadedUnknown.categories, [], 'load preserva unknown');
    assert.equal(
      loadedUnknown.metadataQuality,
      'legacy',
      'metadata de fonte insuficiente → legacy no load',
    );
  });

  it('separa simulações geradas de sessões manuais nos indicadores (H1)', () => {
    appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-01T09:00:00.000Z',
      snapshot: { firmName: 'Apex', result: { expectedNetUsd: 100 } },
    });
    for (const source of ['random_simulation', 'approval_preset', 'stopout_preset'] as const) {
      appendHistoryRecord({
        type: 'daily_run',
        status: 'completed',
        timestamp: '2026-12-01T10:00:00.000Z',
        snapshot: { kind: 'x', source, firmName: 'Lucid', result: { finalNetOutcomeUsd: 10 } },
      });
    }
    let summary = summarizeHistory(loadHistory());
    assert.equal(summary.totalSimulations, 4, '1 mc + 3 gerados');
    assert.equal(summary.totalSessions, 0, 'gerado NÃO eleva o indicador de sessão');

    appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-02T10:00:00.000Z',
      snapshot: {
        kind: 'manual',
        source: 'manual_paper_session',
        firmName: 'Lucid',
        result: { finalNetOutcomeUsd: 10 },
      },
    });
    summary = summarizeHistory(loadHistory());
    assert.equal(summary.totalSimulations, 4, 'manual NÃO eleva simulações geradas');
    assert.equal(summary.totalSessions, 1, 'manual eleva o indicador certo');

    // Legacy sem fonte não conta em nenhum indicador.
    appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-03T10:00:00.000Z',
      snapshot: { firmName: 'Legado' },
    });
    summary = summarizeHistory(loadHistory());
    assert.equal(summary.totalSimulations, 4, 'unknown não vira simulação');
    assert.equal(summary.totalSessions, 1, 'unknown não vira sessão');
    assert.equal(summary.totalRecords, 6, 'todos os registros seguem contabilizados');
  });

  it('nunca infere execução/verificação por corretora em paper (H1 req.7)', () => {
    assert.equal(LOCAL_PAPER_EXECUTION.brokerExecuted, false, 'execução por corretora = false');
    assert.equal(LOCAL_PAPER_EXECUTION.brokerVerified, false, 'verificação por corretora = false');
    assert.equal(LOCAL_PAPER_EXECUTION.mode, 'local_paper');

    const rec = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-01T12:00:00.000Z',
      snapshot: {
        kind: 'manual',
        source: 'manual_paper_session',
        execution: { ...LOCAL_PAPER_EXECUTION },
        firmName: 'Lucid',
        result: { finalNetOutcomeUsd: 450.25 },
      },
    });
    const raw = JSON.stringify(rec);
    assert.ok(raw.includes('"brokerExecuted":false'), 'flag gravada explícita false');
    assert.ok(raw.includes('"brokerVerified":false'), 'flag gravada explícita false');
    assert.ok(!/"brokerExecuted":true/.test(raw), 'nunca true');
    assert.ok(!/"brokerVerified":true/.test(raw), 'nunca true');
    assert.ok(!/"executed":true|"verified":true/.test(raw), 'nenhuma verificação positiva implícita');

    // Disclaimer de UI para sessões de paper.
    assert.equal(dailyRunDisclaimer(rec), PAPER_SESSION_NOTICE);
    assert.match(PAPER_SESSION_NOTICE, /corretora/i);
    assert.match(PAPER_SESSION_NOTICE, /nenhum trade foi executado ou verificado/i);

    const generated = appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-01T13:00:00.000Z',
      snapshot: { kind: 'random', source: 'random_simulation' },
    });
    assert.equal(dailyRunDisclaimer(generated), null, 'gerado não recebe disclaimer de paper');
    const mc = appendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      timestamp: '2026-12-01T14:00:00.000Z',
      snapshot: { result: { expectedNetUsd: 1 } },
    });
    assert.equal(dailyRunDisclaimer(mc), null, 'mc_run não recebe disclaimer de paper');
  });

  // ------------------------------- H2 ------------------------------------

  it('mapeia timestamps UTC para o dia de calendário local (H2)', () => {
    // UTC-3 (offset negativo a leste): 01:30Z ainda é o dia ANTERIOR local.
    assert.equal(localCalendarDay('2026-12-11T01:30:00.000Z', -180), '2026-12-10');
    assert.equal(localCalendarDay('2026-12-11T03:00:00.000Z', -180), '2026-12-11', '00:00 local');
    // Meia-noite UTC cai no dia local anterior (UTC-3) ou permanece (UTC+10).
    assert.equal(localCalendarDay('2026-01-01T00:00:00.000Z', -180), '2025-12-31');
    assert.equal(localCalendarDay('2026-01-01T00:00:00.000Z', 600), '2026-01-01');
    // Fronteira oposta: 23:30Z com UTC+10 já é o dia seguinte.
    assert.equal(localCalendarDay('2026-03-09T23:30:00.000Z', 600), '2026-03-10');
    // Inválido → null (tratado com segurança).
    assert.equal(localCalendarDay('not-a-date', -180), null);
    assert.equal(localCalendarDay('', -180), null);
    // Default = fuso do runtime, auto-consistente com a data exibida
    // (mesmo cálculo local do JS — determinístico dentro do processo).
    const iso = '2026-06-15T13:45:00.000Z';
    const d = new Date(iso);
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
    assert.equal(localCalendarDay(iso), expected, 'default usa o fuso local do runtime');
  });

  it('filtra ranges de data por dia local com pontas inclusivas (H2)', () => {
    // 01:30Z = dia 10 em UTC-3; 12:00Z = dia 11.
    appendHistoryRecord({
      id: 'tz-1',
      type: 'config_change',
      status: 'completed',
      timestamp: '2026-12-11T01:30:00.000Z',
      snapshot: { setting: 'a' },
    });
    appendHistoryRecord({
      id: 'tz-2',
      type: 'config_change',
      status: 'completed',
      timestamp: '2026-12-11T12:00:00.000Z',
      snapshot: { setting: 'b' },
    });
    const records = loadHistory();
    const ids = (from?: string, to?: string, tz = -180): string[] =>
      queryHistory(records, { dateFrom: from, dateTo: to, tzOffsetMinutes: tz, direction: 'asc' })
        .items.map((r) => r.id);

    assert.deepEqual(ids('2026-12-10', '2026-12-10'), ['tz-1'], 'dateFrom = dateTo = dia local 10');
    assert.deepEqual(ids('2026-12-11', '2026-12-11'), ['tz-2']);
    assert.deepEqual(
      ids('2026-12-10', '2026-12-11'),
      ['tz-1', 'tz-2'],
      'range com as duas pontas inclusivas',
    );
    assert.deepEqual(ids('2026-12-10'), ['tz-1', 'tz-2'], 'dateFrom inclusivo (dia 10 ≥ 10)');
    assert.deepEqual(ids(undefined, '2026-12-10'), ['tz-1'], 'dateTo inclusivo (dia 10 ≤ 10)');
    // Sem o bug do slice UTC: 01:30Z NÃO pertence ao dia 11 local em UTC-3.
    assert.deepEqual(ids('2026-12-11'), ['tz-2'], 'dia UTC ≠ dia local perto da meia-noite');
    // Offset oposto (UTC+10): 01:30Z e 12:00Z são ambos dia 11 local.
    assert.deepEqual(
      ids('2026-12-11', '2026-12-11', 600),
      ['tz-1', 'tz-2'],
      'offset positivo converte ambos p/ dia 11',
    );
    assert.deepEqual(
      ids('2026-12-10', '2026-12-10', 600),
      [],
      'nenhum pertence ao dia 10 em UTC+10',
    );
    // Sem filtro de data os dois aparecem (nenhum timestamp migrado).
    assert.equal(queryHistory(records, {}).total, 2);
  });

  it('trata timestamps inválidos/ausentes com segurança no filtro (H2)', () => {
    memStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({
        version: HISTORY_SCHEMA_VERSION,
        records: [
          {
            id: 'bad-ts',
            type: 'config_change',
            status: 'completed',
            timestamp: 'not-a-date',
            snapshot: {},
          },
          { id: 'no-ts', type: 'config_change', status: 'completed', snapshot: {} },
          {
            id: 'ok-ts',
            type: 'config_change',
            status: 'completed',
            timestamp: '2026-12-11T12:00:00.000Z',
            snapshot: {},
          },
        ],
      }),
    );
    const records = loadHistory();
    const filtered = queryHistory(records, {
      dateFrom: '2026-01-01',
      dateTo: '2026-12-31',
      tzOffsetMinutes: 0,
    });
    assert.deepEqual(
      filtered.items.map((r) => r.id),
      ['ok-ts'],
      'inválido/ausente fora do range, sem crash',
    );
    assert.equal(queryHistory(records, {}).total, 3, 'sem filtro de data todos aparecem');
    assert.equal(localCalendarDay('not-a-date'), null, 'conversão de inválido = null');
  });

  // ------------------------------- H3 ------------------------------------

  it('v999: não interpreta, não appenda, não sobrescreve, não downgrade (H3)', () => {
    const future = {
      version: 999,
      envelopeMeta: { producer: 'future-app', checksum: 'sha256:cafe' },
      records: [
        {
          id: 'future-1',
          type: 'mc_run',
          status: 'completed',
          timestamp: '2027-01-05T09:00:00.000Z',
          version: { app: '2.0.0', recordSchema: 999 },
          futureField: 'preservado',
          snapshot: { firmName: 'Apex', futureMeta: { nested: true } },
        },
        {
          id: 'future-2',
          type: 'daily_run',
          status: 'completed',
          timestamp: '2027-01-06T09:00:00.000Z',
          version: { app: '2.0.0', recordSchema: 999 },
          snapshot: { kind: 'random', source: 'random_simulation' },
        },
        {
          id: 'future-3',
          type: 'scenario_save',
          status: 'completed',
          timestamp: '2027-01-07T09:00:00.000Z',
          version: { app: '2.0.0', recordSchema: 999 },
          snapshot: { scenarioId: 'sim-9' },
        },
      ],
    };
    const raw = JSON.stringify(future);
    memStorage.setItem(STORAGE_KEYS.history, raw);

    // 1) Não interpreta como v1 — nenhum registro é exposto.
    assert.deepEqual(loadHistory(), [], 'v999 não carrega como v1');
    const status = loadHistoryStatus();
    assert.equal(status.issue?.kind, 'unsupported_version');
    assert.equal(
      status.issue?.kind === 'unsupported_version' ? status.issue.version : null,
      999,
      'versão original reportada',
    );
    assert.match(status.issue!.message, /não suportada/i);
    assert.deepEqual(status.records, []);

    // 2) Bruto byte-idêntico após o load (sem escrita, sem quarantine).
    assert.equal(memStorage.getItem(STORAGE_KEYS.history), raw, 'raw intacto após load');

    // 3) Append falha explicitamente e nada é persistido.
    assert.throws(
      () => appendHistoryRecord({ type: 'config_change', status: 'completed', snapshot: { s: 1 } }),
      /não suportada/i,
      'escrita em versão desconhecida falha explicitamente',
    );
    assert.equal(
      memStorage.getItem(STORAGE_KEYS.history),
      raw,
      'raw byte-idêntico após append rejeitado',
    );
    const after = JSON.parse(memStorage.getItem(STORAGE_KEYS.history)!) as {
      version: number;
      records: Array<{ id: string }>;
    };
    assert.equal(after.version, 999, 'sem downgrade');
    assert.equal(after.records.length, 3, 'nenhum registro perdido');
    assert.ok(raw.includes('future-1') && raw.includes('future-2') && raw.includes('future-3'));

    // 4) Recovery EXPLÍCITO (nada automático): só após ação do usuário.
    memStorage.removeItem(STORAGE_KEYS.history); // ex.: limpeza manual no browser
    appendHistoryRecord({ type: 'config_change', status: 'completed', snapshot: { s: 1 } });
    const recovered = JSON.parse(memStorage.getItem(STORAGE_KEYS.history)!) as {
      version: number;
      records: unknown[];
    };
    assert.equal(recovered.version, HISTORY_SCHEMA_VERSION, 'v1 operacional após recovery explícito');
    assert.equal(recovered.records.length, 1);
    assert.equal(loadHistoryStatus().issue, null, 'sem issue após recovery');
  });

  it('v1 com campos desconhecidos carrega e preserva no append (H3)', () => {
    memStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({
        version: 1,
        futureEnvelopeField: { keep: true },
        records: [
          {
            id: 'v1-x',
            type: 'mc_run',
            status: 'completed',
            timestamp: '2026-12-01T00:00:00.000Z',
            version: { app: '1.0.0', recordSchema: 1 },
            snapshot: { firmName: 'Apex' },
            futureRecordField: 'preservado',
          },
          {
            id: 'v1-y',
            type: 'daily_run',
            status: 'completed',
            timestamp: '2026-12-02T00:00:00.000Z',
            version: { app: '1.0.0', recordSchema: 1 },
            snapshot: { kind: 'manual' },
            futureMeta: { a: 1 },
          },
        ],
      }),
    );
    const records = loadHistory();
    assert.equal(records.length, 2, 'v1 carrega normalmente');
    assert.equal(
      (records[0] as typeof records[0] & { futureRecordField?: string }).futureRecordField,
      'preservado',
      'campo desconhecido do registro preservado no load',
    );
    assert.deepEqual(records[1].categories, ['paper_session'], 'v1 + kind legado classifica normal');
    assert.equal(loadHistoryStatus().issue, null, 'v1 não gera issue');

    appendHistoryRecord({
      type: 'config_change',
      status: 'completed',
      timestamp: '2026-12-03T00:00:00.000Z',
      snapshot: { setting: 'selectedFirm' },
    });
    const env = JSON.parse(memStorage.getItem(STORAGE_KEYS.history)!) as {
      version: number;
      futureEnvelopeField?: { keep: boolean };
      records: Array<Record<string, unknown>>;
    };
    assert.equal(env.version, 1);
    assert.deepEqual(env.futureEnvelopeField, { keep: true }, 'campo desconhecido do envelope preservado');
    const x = env.records.find((r) => r.id === 'v1-x')!;
    assert.equal(x.futureRecordField, 'preservado', 'campo desconhecido do registro preservado');
    const y = env.records.find((r) => r.id === 'v1-y')!;
    assert.deepEqual(y.futureMeta, { a: 1 });
    assert.equal(env.records.length, 3, 'nenhum registro perdido no append');
  });

  it('envelope malformado: reporta issue e preserva o bruto (H3)', () => {
    memStorage.setItem(STORAGE_KEYS.history, '{not-json!!');
    const status = loadHistoryStatus();
    assert.deepEqual(status.records, []);
    assert.equal(status.issue?.kind, 'malformed');
    assert.match(status.issue!.message, /preservado/i, 'erro reportado com clareza');
    const backup = memStorage.getItem(STORAGE_KEYS.historyCorruptBackup);
    assert.ok(backup && backup.includes('not-json'), 'bruto preservado em backup');
  });

  it('UI do Histórico expõe aviso de versão não suportada (H3)', () => {
    memStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({ version: 999, records: [{ id: 'x', type: 'mc_run' }] }),
    );
    const html = renderToStaticMarkup(<HistoryModule simulations={[]} />);
    assert.ok(html.includes('data-testid="history-storage-issue"'), 'banner de issue renderizado');
    assert.ok(html.includes('não suportada'), 'mensagem de compatibilidade exposta');
    assert.ok(html.includes('v999'), 'versão incompatível exibida');
    assert.ok(html.includes('preservados'), 'usuário informa que os dados estão preservados');
    assert.ok(html.includes('Gravações estão bloqueadas'), 'escrita bloqueada é comunicada');
  });

  // ------------------------------- H4 ------------------------------------

  it('documenta limitações de integridade sem overclaim (H4)', () => {
    const notice = HISTORY_INTEGRITY_NOTICE;
    assert.match(notice, /localStorage/, 'storage = localStorage do navegador');
    assert.match(notice, /append-only pela interface/, 'append-only via interface normal');
    assert.match(notice, /não é criptograficamente à prova de adulteração/i, 'não criptográfico');
    assert.match(notice, /modificar ou excluir/i, 'acesso ao browser pode alterar/excluir');
    assert.match(notice, /não sincroniza entre dispositivos/i, 'sem sync entre dispositivos');
    assert.match(notice, /500 registros/, 'limite ativo de 500 documentado');
    assert.match(notice, /evicted|evicção|removidos pela política de retenção/, 'evicção documentada');
    assert.match(notice, /exporte CSV\/JSON/i, 'exportação periódica recomendada');
    assert.match(notice, /Não constitui auditoria de nível regulatório/, 'sem claim regulatório');
    assert.ok(
      !/regulatory-grade|blockchain|criptograficamente seguro|imutabilidade criptográfica/i.test(notice),
      'sem overclaim de imutabilidade/auditabilidade',
    );
  });

  it('UI exibe o notice de integridade e rótulos gerado vs. manual (H4/H1)', () => {
    appendHistoryRecord({
      type: 'daily_run',
      status: 'completed',
      timestamp: '2026-12-01T10:00:00.000Z',
      snapshot: {
        kind: 'manual',
        source: 'manual_paper_session',
        execution: { ...LOCAL_PAPER_EXECUTION },
        firmName: 'Lucid',
        result: { finalNetOutcomeUsd: 450 },
      },
    });
    const html = renderToStaticMarkup(<HistoryModule simulations={[]} />);
    assert.ok(html.includes('data-testid="history-integrity-notice"'), 'notice H4 visível');
    assert.ok(html.includes('localStorage'), 'limitação de storage declarada na UI');
    assert.ok(html.includes('500'), 'limite de 500 declarado na UI');
    assert.ok(html.includes('exporte CSV/JSON'), 'recomendação de export declarada na UI');
    assert.ok(html.includes('Paper Testing (manual)'), 'chip distingue a sessão manual');
    assert.ok(html.includes('Sessões manuais (paper)'), 'indicador rotulado como manual');
    assert.ok(html.includes('Append-only pela interface'), 'subtítulo sem claim de imutabilidade');
  });
});
