/**
 * R6 · Workstream A — importação/validação de datasets account-day.
 * Categorias: schema, duplicatas/ausências, inclusão de falhas, sobrevivência,
 * fingerprint reprodutível, ausente≠zero, privacidade.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { maskAccountId, type AccountDayRecord, type DatasetMeta } from '../src/types/dataset';
import { parseCsvDataset, parseJsonDataset, normalizeDate } from '../src/utils/dataset/intake';
import { validateRecords } from '../src/utils/dataset/validate';
import {
  analyzeDataset,
  buildQualityReport,
  fingerprintRecords,
} from '../src/utils/dataset/quality';

const META: DatasetMeta = {
  name: 'fixture-r6',
  version: 'v1',
  sourceClass: 'user_provided',
  methodologyNotes: 'coleta manual de exportações',
  sourceUrl: null,
};

function rec(partial: Partial<AccountDayRecord> & { accountId: string; date: string }): AccountDayRecord {
  return {
    firmId: 'firm-x',
    planId: 'plan-50k',
    stage: 'funded',
    startBalanceUsd: null,
    endBalanceUsd: null,
    dailyNetPnlUsd: 10,
    dailyFloatingPnlUsd: null,
    feesUsd: null,
    commissionsUsd: null,
    executionCostsUsd: null,
    tradeCount: 1,
    breach: false,
    accountStatus: 'active',
    payoutEvent: false,
    payoutAmountUsd: null,
    resetEvent: false,
    resetCostUsd: null,
    source: null,
    ...partial,
  };
}

describe('R6 · Dataset intake & validação', () => {
  it('T1 · schema: CSV com aliases é normalizado; linha inválida gera issue (nunca silêncio)', () => {
    const csv = [
      'account_id,firm,trade_date,daily_pnl,trades,status',
      'acct-001,FirmA,2026-01-05,120.5,3,active',
      'acct-001,FirmA,05/06/2026,-40,1,active', // data BR normalizada
      ',FirmA,2026-01-07,10,1,active', // sem identificador → build issue
      'acct-003,FirmA,not-a-date,10,1,active', // data inválida → build issue
      'acct-004,FirmA,2026-01-09,abc,1,active', // tipo inválido → issue + net null
    ].join('\n');
    const parsed = parseCsvDataset(csv, META);
    assert.equal(parsed.records.length, 3, 'linhas construídas (as ruins viram issues explícitas)');
    assert.equal(parsed.buildIssues.length, 3, 'accountId/data/tipo inválido → issues explícitas (nunca silenciosas)');
    assert.equal(parsed.records[1]?.date, '2026-06-05', 'DD/MM/YYYY normalizado para ISO');
    const { validation } = analyzeDataset(parsed, parsed.buildIssues);
    assert.ok(validation.issues.some((i) => i.code === 'ROW_BUILD_ERROR'));
    assert.ok(validation.issues.some((i) => i.code === 'MISSING_DAILY_NET'), 'tipo inválido ≠ zero');
    assert.equal(validation.status, 'invalid');
  });

  it('T2 · duplicatas conta-dia detectadas e MANTIDAS (contagem preservada)', () => {
    const records = [
      rec({ accountId: 'a1', date: '2026-01-01', dailyNetPnlUsd: 10 }),
      rec({ accountId: 'a1', date: '2026-01-01', dailyNetPnlUsd: 10 }), // duplicata
      rec({ accountId: 'a1', date: '2026-01-02', dailyNetPnlUsd: -5 }),
    ];
    const v = validateRecords(records);
    assert.equal(records.length, 3, 'nada é descartado');
    assert.equal(v.counts.errors, 1);
    assert.ok(v.issues.some((i) => i.code === 'DUPLICATE_ACCOUNT_DAY'));
    assert.equal(v.rowStatuses[1], 'invalid');
    // lacunas >14 dias → MISSING_DATES
    const gap = validateRecords([
      rec({ accountId: 'a2', date: '2026-01-01' }),
      rec({ accountId: 'a2', date: '2026-03-01' }),
    ]);
    assert.ok(gap.issues.some((i) => i.code === 'MISSING_DATES'));
    // ausente ≠ zero: net null → manual_review, net 0 → válido
    const missing = validateRecords([rec({ accountId: 'a3', date: '2026-01-01', dailyNetPnlUsd: null })]);
    assert.equal(missing.rowStatuses[0], 'manual_review');
    const zero = validateRecords([rec({ accountId: 'a3', date: '2026-01-01', dailyNetPnlUsd: 0 })]);
    assert.equal(zero.rowStatuses[0], 'valid');
  });

  it('T3 · contas falhas incluídas na coorte; ausência de falhas gera alerta de sobrevivência', () => {
    const records = [
      rec({ accountId: 'ok1', date: '2026-01-01', accountStatus: 'active' }),
      rec({ accountId: 'ok2', date: '2026-01-01', accountStatus: 'active' }),
      rec({ accountId: 'bad1', date: '2026-01-01', accountStatus: 'failed' }),
      rec({ accountId: 'bad1', date: '2026-01-02', accountStatus: 'failed' }),
    ];
    const report = buildQualityReport({ meta: META, records }, validateRecords(records));
    assert.equal(report.accounts, 3, '3 contas distintas (ok1, ok2, bad1) — 4 linhas');
    assert.equal(report.statusCounts.failed, 1, 'falhas são contadas, não excluídas');
    assert.equal(report.survivorship.suspect, false);

    const noFail = [
      rec({ accountId: 'x1', date: '2026-01-01' }),
      rec({ accountId: 'x2', date: '2026-01-01' }),
      rec({ accountId: 'x3', date: '2026-01-01' }),
    ];
    const report2 = buildQualityReport({ meta: META, records: noFail }, validateRecords(noFail));
    assert.equal(report2.survivorship.suspect, true, 'sem conta falha → possível viés de sobrevivência');
    assert.ok(report2.survivorship.reason);
  });

  it('T4 · fingerprint SHA-256 reprodutível e sensível a conteúdo', () => {
    const a = [
      rec({ accountId: 'a1', date: '2026-01-01', dailyNetPnlUsd: 5 }),
      rec({ accountId: 'a2', date: '2026-01-01', dailyNetPnlUsd: -3 }),
    ];
    const shuffled = [a[1]!, a[0]!];
    const fp1 = fingerprintRecords(a);
    const fp2 = fingerprintRecords(shuffled);
    assert.equal(fp1, fp2, 'ordem de linhas não muda o fingerprint (ordem canônica)');
    assert.match(fp1, /^[0-9a-f]{64}$/);
    const changed = [rec({ accountId: 'a1', date: '2026-01-01', dailyNetPnlUsd: 6 }), a[1]!];
    assert.notEqual(fingerprintRecords(changed), fp1, 'conteúdo alterado → fingerprint diferente');
    // reprodutível entre "execuções"
    assert.equal(fingerprintRecords(a), fingerprintRecords(a));
  });

  it('T5 · ausente ≠ zero preservado na normalização JSON', () => {
    const json = JSON.stringify([
      { accountId: 'j1', date: '2026-01-01', dailyNetPnlUsd: 0, tradeCount: null },
      { accountId: 'j1', date: '2026-01-02', dailyNetPnlUsd: null },
    ]);
    const parsed = parseJsonDataset(json, META);
    assert.equal(parsed.records[0]?.dailyNetPnlUsd, 0, 'zero é zero');
    assert.equal(parsed.records[0]?.tradeCount, null, 'null é ausência');
    assert.equal(parsed.records[1]?.dailyNetPnlUsd, null);
  });

  it('T6 · privacidade: relatório agregado sem IDs crus + máscara de exibição', () => {
    const records = [
      rec({ accountId: 'SECRET-COUNT-12345', date: '2026-01-01' }),
      rec({ accountId: 'SECRET-COUNT-12345', date: '2026-01-02' }),
      rec({ accountId: 'OTHER-SECRET-999', date: '2026-01-01', accountStatus: 'failed' }),
    ];
    const report = buildQualityReport({ meta: META, records }, validateRecords(records));
    const json = JSON.stringify(report);
    assert.ok(!json.includes('SECRET-COUNT-12345'), 'relatório nunca expõe identificadores crus');
    assert.ok(!json.includes('OTHER-SECRET-999'));
    // issues carregam accountId p/ triagem, mas a UI deve mascarar — função disponível
    assert.equal(maskAccountId('SECRET-COUNT-12345').includes('SECRET-COUNT-12345'), false);
    assert.ok(maskAccountId('SECRET-COUNT-12345').startsWith('SECR'));
    // fingerprint é hash — não reverte o ID
    assert.ok(!report.fingerprint.includes('SECRET'));
    assert.equal(normalizeDate('2026-13-45'), null, 'data impossível rejeitada');
  });
});
