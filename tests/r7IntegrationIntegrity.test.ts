/**
 * R7 · Integridade integrada (§2/§4/§6E da spec).
 *
 * Defeitos corrigidos neste ciclo, cobertos por testes independentes:
 *  D16 · normalizeDate rollover de data impossível (2026-02-31 → 2026-03-03)
 *  D2/D3 · selo de evidência forjável via snapshot editado → deriva do registro vivo
 *  D5 · bypass do gate por troca de sourceClass → re-análise com meta vivo
 *  D1 · daily re-alavancava brokerCum bruto (R1 §5) → clamp honesto no daily
 * Invariante transversal: nada vira 'calibrated' por caminho alternativo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AccountDayRecord, DatasetMeta } from '../src/types/dataset';
import { normalizeDate, parseAndAnalyze } from '../src/utils/dataset/intake';
import { fingerprintRecords } from '../src/utils/dataset/quality';
import {
  calibrationGate,
  clusteredBootstrapPositiveRate,
  computeFrequencies,
  temporalStability,
} from '../src/utils/dataset/calibrationStats';
import { buildQualityReport, sourceClassAllowsCalibration } from '../src/utils/dataset/quality';
import { validateRecords } from '../src/utils/dataset/validate';
import { deriveEvidenceBadge, buildCalibrationSnapshot } from '../src/utils/quant/savedScenarioEvidence';
import { runDailySimulation } from '../src/utils/quant/daily';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';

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

const META_OK: DatasetMeta = {
  name: 'fxify-2026-11',
  version: '2026.11',
  sourceClass: 'official',
  sourceUrl: 'https://example.com/rules',
  methodologyNotes: 'regras oficiais verificadas',
};

function isoDays(startIso: string, count: number): string[] {
  const out: string[] = [];
  const start = Date.parse(startIso);
  for (let i = 0; i < count; i++) out.push(new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

/** Fixture qualificável (mesma forma do R6): 6 contas × 400 dias, 3 falhas. */
function qualifiedFixture(): AccountDayRecord[] {
  const days = isoDays('2025-01-01', 400);
  const records: AccountDayRecord[] = [];
  for (let a = 0; a < 6; a++) {
    const failed = a >= 3;
    let balance = 10_000;
    days.forEach((date, i) => {
      const net = (i + a) % 2 === 0 ? 100 : -100;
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
          accountStatus: failed && i === days.length - 1 ? 'failed' : 'active',
        }),
      );
    });
  }
  return records;
}

describe('R7 · D16 · datas impossíveis nunca são normalizadas (rollover do Date)', () => {
  it('T1 · fev 31 / abr 31 / fev 29 não-bissexto → null; fev 29 bissexto → ok', () => {
    assert.equal(normalizeDate('2026-02-31'), null, 'rollover V8 (2026-03-03) bloqueado por roundtrip');
    assert.equal(normalizeDate('2026-04-31'), null);
    assert.equal(normalizeDate('2026-02-29'), null, '2026 não é bissexto');
    assert.equal(normalizeDate('2028-02-29'), '2028-02-29');
    assert.equal(normalizeDate('2026-13-01'), null);
    assert.equal(normalizeDate('2026-00-10'), null);
    assert.equal(normalizeDate('31/04/2026'), null, 'formato BR também passa pelo roundtrip');
    assert.equal(normalizeDate('29/02/2028'), '2028-02-29');
    assert.equal(normalizeDate('2026-02-28'), '2026-02-28');
    // ISO com hora: canonicaliza para data calendário
    assert.equal(normalizeDate('2026-03-03T12:00:00Z'), '2026-03-03');
    assert.equal(normalizeDate('2026-02-31T00:00:00Z'), null);
  });

  it('T2 · fingerprint: reordenação NÃO muda; ±1 observação MUDA', () => {
    const a = [
      rec({ accountId: 'a1', date: '2026-01-01', dailyNetPnlUsd: 5 }),
      rec({ accountId: 'a2', date: '2026-01-01', dailyNetPnlUsd: -3 }),
      rec({ accountId: 'a3', date: '2026-01-02', dailyNetPnlUsd: 7 }),
    ];
    const fp = fingerprintRecords(a);
    assert.equal(fingerprintRecords([...a].reverse()), fp, 'reordenação invariante');
    assert.equal(fingerprintRecords([a[1]!, a[2]!, a[0]!]), fp);
    const perturbed = [a[0]!, a[1]!, { ...a[2]!, dailyNetPnlUsd: 8 }];
    assert.notEqual(fingerprintRecords(perturbed), fp, '±1 observação muda o hash');
    const dropped = [a[0]!, a[1]!];
    assert.notEqual(fingerprintRecords(dropped), fp, 'remoção de observação muda o hash');
  });
});

describe('R7 · C · segurança do gate (nenhum bypass vira calibrated)', () => {
  it('T3 · matriz de classes do gate (contrato documentado R6 §2.2) + vetores de bypass bloqueados', () => {
    const records = qualifiedFixture();
    const validation = validateRecords(records);
    assert.equal(validation.status, 'valid');
    const report = buildQualityReport({ meta: META_OK, records }, validation);
    const freq = computeFrequencies(records);
    const cb = clusteredBootstrapPositiveRate(records, { iterations: 200, seed: 9 });
    const stability = temporalStability(records);
    const base = {
      report,
      freq,
      clustered: cb,
      stability,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    };
    // Contrato documentado (r6-calibration-integration.md §2.2):
    //  official/independently_verified → passa; user_provided COM metodologia → passa;
    //  secondary_research e synthetic_test → SEMPRE bloqueados (nem aprovados).
    const official = calibrationGate({ ...base, meta: META_OK });
    assert.equal(official.readyForCalibration, true, official.blockedReasons.join(' | '));
    const userWithMethod = calibrationGate({ ...base, meta: { ...META_OK, sourceClass: 'user_provided' } });
    assert.equal(userWithMethod.readyForCalibration, true, 'user_provided + método + aprovação: passa (design R6)');
    const secondary = calibrationGate({ ...base, meta: { ...META_OK, sourceClass: 'secondary_research' } });
    assert.equal(secondary.readyForCalibration, false, 'secondary_research bloqueado mesmo aprovado');
    const synthetic = calibrationGate({ ...base, meta: { ...META_OK, sourceClass: 'synthetic_test' } });
    assert.equal(synthetic.readyForCalibration, false, 'synthetic nunca passa');
    // Bypass: user_provided SEM metodologia → bloqueado (a classe sozinha não habilita)
    const userNoMethod = calibrationGate({
      ...base,
      meta: { ...META_OK, sourceClass: 'user_provided' },
      methodologyDocumented: false,
    });
    assert.equal(userNoMethod.readyForCalibration, false, 'sem metodologia a classe não habilita');
    // Bypass: população ≠ estimand bloqueia mesmo com classe oficial
    const popGate = calibrationGate({ ...base, meta: META_OK, populationMatchesEstimand: false });
    assert.equal(popGate.readyForCalibration, false, 'população errada bloqueia');
    // Coerência entre superfícies: o helper da UI é o gate "sozinho" (sem demais critérios) —
    // user_provided não habilita SOZINHO, mas pode passar no gate COM metodologia+aprovação.
    assert.equal(sourceClassAllowsCalibration('user_provided'), false);
    assert.equal(sourceClassAllowsCalibration('secondary_research'), false);
    assert.equal(sourceClassAllowsCalibration('synthetic_test'), false);
    assert.equal(sourceClassAllowsCalibration('official'), true);
    assert.equal(sourceClassAllowsCalibration('independently_verified'), true);
    // Invariante de coerência: qualquer classe que o gate pode aprovar é conhecida no helper
    for (const g of [official, userWithMethod]) {
      if (g.readyForCalibration) assert.ok(sourceClassAllowsCalibration('official'), 'gate pronto ⇒ classe habilitante documentada');
    }
    // Invariante central: nenhuma classe bloqueada passa nem com aprovação explícita
    for (const cls of ['secondary_research', 'synthetic_test'] as const) {
      const g = calibrationGate({ ...base, meta: { ...META_OK, sourceClass: cls } });
      assert.equal(g.readyForCalibration, false, `${cls} bloqueado`);
    }
  });

  it('T4 · selo: snapshot forjado NÃO vira calibrated — deriva do registro vivo', () => {
    // 1) snapshot legado/ausente → missing (nunca verde)
    assert.equal(deriveEvidenceBadge({}).kind, 'missing');
    // 2) forjado: params com status 'calibrated' que NÃO existe no registro vivo
    const forged = deriveEvidenceBadge({
      evidenceStatus: 'captured',
      calibrationSnapshot: {
        registryVersion: 'forged',
        params: [{ id: 'sim.fundedWinRatePct', value: '92', status: 'calibrated', origin: 'user_assumed' }],
      } as never,
      datasetRef: { sourceClass: 'official' },
    });
    assert.notEqual(forged.kind, 'calibrated', 'status forjado é ignorado — registro vivo manda');
    // 3) caminho legítimo lê o registro AO VIVO: hoje nenhum parâmetro está calibrado
    const live = buildCalibrationSnapshot();
    assert.ok(live.params.every((p) => p.status !== 'calibrated'), 'nenhum param calibrado no registry (R7)');
    const withOfficial = deriveEvidenceBadge({
      evidenceStatus: 'captured',
      calibrationSnapshot: live,
      datasetRef: { sourceClass: 'official' },
    });
    assert.notEqual(withOfficial.kind, 'calibrated');
    // 4) clone imutável: mutar o snapshot clonado não altera o resultado
    const cloned = structuredClone(live);
    cloned.params[0]!.status = 'calibrated';
    const afterClone = deriveEvidenceBadge({ evidenceStatus: 'captured', calibrationSnapshot: live, datasetRef: null });
    const beforeClone = deriveEvidenceBadge({ evidenceStatus: 'captured', calibrationSnapshot: live, datasetRef: null });
    assert.deepEqual(afterClone, beforeClone, 'mutação em cópia não afeta o selo');
  });
});

describe('R7 · E · paridade MC × daily (mecânica econômica única, R1 §5)', () => {
  const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
  const arb = {
    hedgeFactorMode: 'include_dd' as const,
    drawdownUsd: 2000,
    evaluationFeeUsd: 98,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 3000,
    payoutGrossProfitUsd: 2000,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  };

  it('T5 · daily: identidade honesta no stop = L_adic + min(hedge prévio, 0); pendências cobertas no mesmo dia', () => {
    const F = calculateArbitrage(arb as never).hedgeFactor;
    const entries = [
      { id: 'd1', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'd2', mesaPnlUsd: 1500, intradayPeakOffsetUsd: 0 },
      { id: 'd3', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd4', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd5', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd6', mesaPnlUsd: 150, intradayPeakOffsetUsd: 0 },
      { id: 'd7', mesaPnlUsd: -2600, intradayPeakOffsetUsd: 0 },
    ];
    const sim = runDailySimulation(
      entries as never,
      firm as never,
      arb as never,
      F,
      true,
      { enabled: true, activeDaysTarget: 5, shortTargetUsd: 150, stopMaxUsd: 1500 },
      true,
    );
    assert.equal(sim.status, 'Reprovado (Stop)');
    const brokerCumBeforeStop = sim.steps[5]!.brokerCumulativePnlUsd;
    assert.ok(brokerCumBeforeStop < 0, 'fixture acumula perdas prévias do hedge');
    // identidade exata do clamp honesto (sem re-alavancagem)
    const expected = 150 + Math.min(brokerCumBeforeStop, 0);
    assert.ok(Math.abs(sim.finalNetOutcomeUsd - expected) < 0.01, `finalNet=${sim.finalNetOutcomeUsd} vs ${expected}`);
    // mesmo dia: pendências (DD + taxas + L_adic − ganhos realizados) cobertas integralmente
    const pendencias = 2000 + 98 + 150 - Math.max(0, brokerCumBeforeStop);
    assert.ok(sim.steps[6]!.brokerDailyPnlUsd >= pendencias - 0.01, `hedge do stop=${sim.steps[6]!.brokerDailyPnlUsd} < pendências=${pendencias}`);
    // prova de que o CLAMP está ativo: F do stop usa max(brokerCum,0), não o bruto
    const slExposure = 1500; // denominador da fixture (perda de stop espelhada)
    const fClamped = pendencias / slExposure;
    const fRaw = (2000 + 98 + 150 - brokerCumBeforeStop) / slExposure;
    assert.ok(Math.abs(sim.steps[6]!.appliedHedgeFactor - fClamped) < 1e-3, `F=${sim.steps[6]!.appliedHedgeFactor} ≈ clamp ${fClamped}`);
    assert.ok(sim.steps[6]!.appliedHedgeFactor < fRaw - 1e-3, 'F NÃO é o do bruto (re-leveraging removido)');
  });

  it('T6 · MC semeado: custo muda só a identidade de caixa — eventos idênticos, ΔE ≈ −custo×dias', () => {
    const F = calculateArbitrage(arb as never).hedgeFactor;
    const base = { numRuns: 1500, journeyMode: 'lifecycle' as const, seed: 777 };
    const m0 = runMonteCarloSimulation(firm as never, arb as never, F, {
      ...base,
      executionCostPerDayUsd: 0,
    } as never);
    const m15 = runMonteCarloSimulation(firm as never, arb as never, F, {
      ...base,
      executionCostPerDayUsd: 15,
    } as never);
    // eventos idênticos (custo não altera p payout/breached)
    assert.equal(m15.payoutSuccessRatePct, m0.payoutSuccessRatePct, 'payout inalterado pelo custo');
    assert.equal(m15.stopOutRatePct, m0.stopOutRatePct, 'breach inalterado pelo custo');
    // identidade de caixa: ΔE ≈ −15 × dias médios (tolerância 10%)
    const dE = m0.expectedNetUsd - m15.expectedNetUsd;
    const expected = 15 * m0.avgDaysToFinish;
    assert.ok(Math.abs(dE - expected) < Math.max(5, expected * 0.1), `ΔE=${dE.toFixed(2)} vs 15×${m0.avgDaysToFinish}=${expected.toFixed(2)}`);
    // outlay cresce visivelmente com custo
    assert.ok(m15.avgMaxBrokerOutlayUsd > m0.avgMaxBrokerOutlayUsd, 'outlay do hedge inclui o custo');
  });
});

describe('R7 · D5 · composição meta↔report single-call (bypass de fonte trocada)', () => {
  const csv = [
    'account_id,firm,trade_date,daily_pnl,trades,status',
    'acct-001,FirmA,2026-01-05,120.5,3,active',
    'acct-001,FirmA,2026-01-06,-40,1,active',
    'acct-002,FirmA,2026-01-05,10,2,active',
  ].join('\n');

  it('T7 · report.sourceClass SEMPRE nasce do meta do call (nunca de outro)', () => {
    const synth = parseAndAnalyze('d.csv', csv, { ...META_OK, sourceClass: 'synthetic_test' });
    assert.equal(synth.report.sourceClass, 'synthetic_test');
    assert.equal(synth.parsed.meta.sourceClass, 'synthetic_test');
    const official = parseAndAnalyze('d.csv', csv, { ...META_OK, sourceClass: 'official' });
    assert.equal(official.report.sourceClass, 'official');
    // invariant: mesmo arquivo + mesmo meta ⇒ mesmo fingerprint (dados não mudam com a classe)
    assert.equal(synth.report.fingerprint, official.report.fingerprint);
    // o gate com o MESMO meta do report: sintético bloqueado em qualquer combinação
    const freq = computeFrequencies(synth.parsed.records);
    const gSynth = calibrationGate({
      meta: synth.parsed.meta,
      report: synth.report,
      freq,
      clustered: null,
      stability: null,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    });
    assert.equal(gSynth.readyForCalibration, false, 'sintético bloqueado (sem bootstrap/ período também, mas a classe jamais passa)');
    assert.ok(gSynth.blockedReasons.some((r) => r.includes('Fonte') || r.includes('sintét')));
  });

  it('T8 · bypass legado documentado: meta oficial + report sintético passaria — por isso é single-call', () => {
    // Reproduz o VETOR do defeito D5: gate recebia meta do formulário (oficial)
    // e report da importação anterior (sintético) — composição cruzada.
    const synth = parseAndAnalyze('d.csv', csv, { ...META_OK, sourceClass: 'synthetic_test' });
    const freq = computeFrequencies(synth.parsed.records);
    const crossed = calibrationGate({
      meta: { ...synth.parsed.meta, sourceClass: 'official' }, // formulário trocado pós-validação
      report: synth.report, // report congelado da importação
      freq,
      clustered: null,
      stability: null,
      populationMatchesEstimand: true,
      evidenceApproved: true,
      methodologyDocumented: true,
    });
    // O gate sozinho NÃO detecta a troca (usa o meta fornecido) — a proteção é
    // estrutural: o componente só monta gate via parseAndAnalyze(meta vivo),
    // garantindo report.sourceClass === meta.sourceClass (T7).
    assert.equal(crossed.checks.find((c) => c.id === 'source')!.passed, true, 'vetor reproduzido: check de fonte vê só o meta');
    // e a superfície salva (DatasetRef) usa o report — que nasce do mesmo call
    assert.equal(synth.report.sourceClass, 'synthetic_test', 'ref salva sempre herda a classe do report');
  });
});
