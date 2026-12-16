/**
 * R6 · Workstream B — estatísticas de calibração e gate.
 * Categorias: intervalos estatísticos, dependência entre contas (cluster),
 * rejeição do gate, constante de amostra R5, estabilidade temporal.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AccountDayRecord, DatasetMeta } from '../src/types/dataset';
import { validateRecords } from '../src/utils/dataset/validate';
import { buildQualityReport } from '../src/utils/dataset/quality';
import {
  calibrationGate,
  clusteredBootstrapPositiveRate,
  computeFrequencies,
  R5_SAMPLE_TARGETS,
  stratumEstimates,
  temporalStability,
} from '../src/utils/dataset/calibrationStats';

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

function isoDays(startIso: string, count: number): string[] {
  const out: string[] = [];
  const start = Date.parse(startIso);
  for (let i = 0; i < count; i++) {
    out.push(new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

/** Fixture qualificável: 6 contas × 400 dias (13 meses), 3 falhas, sem issues. */
function qualifiedFixture(): AccountDayRecord[] {
  const days = isoDays('2025-01-01', 400);
  const records: AccountDayRecord[] = [];
  for (let a = 0; a < 6; a++) {
    const failed = a >= 3;
    let balance = 10_000;
    days.forEach((date, i) => {
      const net = (i + a) % 2 === 0 ? 100 : -100; // alternado → sem outlier (MAD constante)
      const start = balance;
      const end = start + net;
      balance = end;
      records.push(
        rec({
          accountId: `acct-q${a}`,
          date,
          dailyNetPnlUsd: net,
          startBalanceUsd: start,
          endBalanceUsd: end,
          tradeCount: 1,
          accountStatus: failed && i === days.length - 1 ? 'failed' : 'active',
        }),
      );
    });
  }
  return records;
}

const META_OK: DatasetMeta = {
  name: 'qualified-fixture',
  version: 'v1',
  sourceClass: 'official',
  methodologyNotes: 'exportação oficial diária do firmante, 2025-01 a 2026-02',
  sourceUrl: 'https://example-firm.test/stats',
};

describe('R6 · Calibration readiness (Workstream B)', () => {
  it('T7 · constantes de amostra R5 preservadas (114/315/707/325/12m/DEFF)', () => {
    assert.equal(R5_SAMPLE_TARGETS.plusMinus5pp, 114);
    assert.equal(R5_SAMPLE_TARGETS.plusMinus3pp, 315);
    assert.equal(R5_SAMPLE_TARGETS.plusMinus2pp, 707);
    assert.equal(R5_SAMPLE_TARGETS.plan92vs85, 325);
    assert.equal(R5_SAMPLE_TARGETS.minMonths, 12);
    assert.equal(R5_SAMPLE_TARGETS.deffLow, 1.5);
    assert.equal(R5_SAMPLE_TARGETS.deffHigh, 2.0);
  });

  it('T8 · correção de intervalo: Wilson bate com valor de referência publicado', () => {
    // n=100, x=80 → Wilson 95% clássico = [0.7113, 0.8668] (referência estándar)
    const records: AccountDayRecord[] = [];
    for (let i = 0; i < 100; i++) {
      records.push(rec({ accountId: `w${i % 10}`, date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, dailyNetPnlUsd: i < 80 ? 1 : -1 }));
    }
    const f = computeFrequencies(records);
    assert.equal(f.n, 100);
    assert.equal(f.positive, 80);
    assert.ok(Math.abs(f.wilsonCi95[0] - 0.7113) < 0.001, `lo=${f.wilsonCi95[0]}`);
    assert.ok(Math.abs(f.wilsonCi95[1] - 0.8668) < 0.001, `hi=${f.wilsonCi95[1]}`);
    // contagem de zeros preservada (não vira nem positivo nem negativo)
    const withZero = [...records, rec({ accountId: 'w0', date: '2026-02-01', dailyNetPnlUsd: 0 })];
    const f2 = computeFrequencies(withZero);
    assert.equal(f2.zero, 1);
    assert.equal(f2.n, 101);
  });

  it('T9 · dependência entre contas: bootstrap por cluster amplia incerteza (DEFF>1, n efetivo < bruto)', () => {
    // 8 contas × 50 dias; dentro da conta todos os dias IGUAIS (ICC máximo)
    const records: AccountDayRecord[] = [];
    for (let a = 0; a < 8; a++) {
      const outcome = a < 4 ? 100 : -100; // 4 contas "boas", 4 "ruins"
      for (let d = 0; d < 50; d++) {
        records.push(rec({ accountId: `c${a}`, date: isoDays('2026-01-01', 50)[d]!, dailyNetPnlUsd: outcome }));
      }
    }
    const cb = clusteredBootstrapPositiveRate(records, { iterations: 500, seed: 7 });
    assert.ok(cb, 'bootstrap disponível (≥2 contas)');
    assert.ok(cb!.rawN === 400);
    assert.ok(cb!.nAccounts === 8);
    assert.ok(cb!.deff > 1.5, `DEFF deve refletir cluster: ${cb!.deff}`);
    assert.ok(cb!.effectiveN < cb!.rawN, 'n efetivo < n bruto');
    const naiveWidth = 2 * 1.96 * Math.sqrt(0.5 * 0.5 / 400);
    const bootWidth = cb!.ci95[1] - cb!.ci95[0];
    assert.ok(bootWidth > naiveWidth, 'IC cluster mais largo que iid ingênuo');
    // reprodutível com a mesma seed
    const cb2 = clusteredBootstrapPositiveRate(records, { iterations: 500, seed: 7 });
    assert.deepEqual(cb!.ci95, cb2!.ci95);
  });

  it('T10 · gate de calibração: rejeita synthetic/user sem método; aprova fixture qualificada', () => {
    const records = qualifiedFixture();
    const validation = validateRecords(records);
    assert.equal(validation.status, 'valid', `issues: ${JSON.stringify(validation.issues.slice(0, 3))}`);
    const report = buildQualityReport({ meta: META_OK, records }, validation);
    assert.equal(report.survivorship.suspect, false);
    assert.equal(report.statusCounts.failed, 3);
    const freq = computeFrequencies(records);
    const cb = clusteredBootstrapPositiveRate(records, { iterations: 300, seed: 424242 });
    const stability = temporalStability(records);
    assert.ok(stability?.meetsMinPeriod, `span=${stability?.spanMonths}`);

    // 1) synthetic bloqueado mesmo com todos os outros checks ok
    const syntheticGate = calibrationGate({
      meta: { ...META_OK, sourceClass: 'synthetic_test' },
      report,
      freq,
      clustered: cb,
      stability,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    });
    assert.equal(syntheticGate.readyForCalibration, false);
    assert.ok(syntheticGate.blockedReasons.some((r) => r.includes('sintético') || r.includes('Fonte')));

    // 2) user_provided SEM methodologyDocumented → bloqueado
    const noMethod = calibrationGate({
      meta: { ...META_OK, sourceClass: 'user_provided', methodologyNotes: null },
      report,
      freq,
      clustered: cb,
      stability,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: false,
    });
    assert.equal(noMethod.readyForCalibration, false);

    // 3) sem aprovação explícita → bloqueado (nunca automático)
    const noApproval = calibrationGate({
      meta: META_OK,
      report,
      freq,
      clustered: cb,
      stability,
      populationMatchesEstimand: true,
      evidenceApproved: false,
      methodologyDocumented: true,
    });
    assert.equal(noApproval.readyForCalibration, false);
    assert.ok(noApproval.blockedReasons.some((r) => r.includes('aprovado')));

    // 4) fixture qualificada completa → PRONTO (sem alterar produção)
    const full = calibrationGate({
      meta: META_OK,
      report,
      freq,
      clustered: cb,
      stability,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    });
    assert.equal(full.readyForCalibration, true, full.blockedReasons.join(' | '));
    assert.equal(full.checks.length, 9);
  });

  it('T11 · gate rejeita amostra pequena e período curto', () => {
    const small = [
      rec({ accountId: 's1', date: '2026-01-01' }),
      rec({ accountId: 's2', date: '2026-01-01', accountStatus: 'failed' }),
      rec({ accountId: 's3', date: '2026-01-02' }),
    ];
    const validation = validateRecords(small);
    const report = buildQualityReport({ meta: META_OK, records: small }, validation);
    const freq = computeFrequencies(small);
    const cb = clusteredBootstrapPositiveRate(small, { iterations: 100, seed: 1 });
    const gate = calibrationGate({
      meta: META_OK,
      report,
      freq,
      clustered: cb,
      stability: temporalStability(small),
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    });
    assert.equal(gate.readyForCalibration, false);
    assert.ok(gate.blockedReasons.some((r) => r.includes('Tamanho amostral')));
    assert.ok(gate.blockedReasons.some((r) => r.includes('meses')));
  });

  it('T12 · estratos por firmante/plano e estabilidade temporal', () => {
    const records = [
      ...isoDays('2025-06-01', 60).map((d, i) =>
        rec({ accountId: 'p1', date: d, firmId: 'firmA', planId: 'std', dailyNetPnlUsd: i < 30 ? 10 : -10 }),
      ),
      ...isoDays('2025-06-01', 60).map((d, i) =>
        rec({ accountId: 'p2', date: d, firmId: 'firmB', planId: 'pro', dailyNetPnlUsd: i < 45 ? 10 : -10 }),
      ),
    ];
    const strata = stratumEstimates(records);
    assert.equal(strata.length, 2);
    const firmA = strata.find((s) => s.firmId === 'firmA')!;
    const firmB = strata.find((s) => s.firmId === 'firmB')!;
    assert.ok(Math.abs(firmA.freq.posRate - 0.5) < 1e-9);
    assert.ok(Math.abs(firmB.freq.posRate - 0.75) < 1e-9);
    assert.ok(firmA.freq.n === 60 && firmB.freq.n === 60);
    const st = temporalStability(records.filter((r) => r.firmId === 'firmA'));
    assert.ok(st, 'estabilidade calculável');
    assert.ok(Math.abs(st!.earlyRate - 1) < 1e-9 && Math.abs(st!.lateRate) < 1e-9);
    assert.ok(st!.unstable, 'queda de 100%→0% sinaliza instabilidade');
    assert.equal(st!.meetsMinPeriod, false, '60 dias < 12 meses');
  });
});
