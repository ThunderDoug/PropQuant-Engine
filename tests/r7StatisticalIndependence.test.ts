/**
 * R7 · Workstream B — validação estatística INDEPENDENTE (§3 da spec).
 *
 * Estes testes NÃO confiam na implementação: o Wilson é recomputado por uma
 * forma algébrica alternativa (forma "success/failure add-z²/2") com constantes
 * pré-computadas à mão; o bootstrap é verificado por propriedades estruturais
 * (reprodutibilidade, DEFF, n efetivo, bordas) e não por valores internos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AccountDayRecord } from '../src/types/dataset';
import {
  R5_SAMPLE_TARGETS,
  clusteredBootstrapPositiveRate,
  computeFrequencies,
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

/** Wilson pela forma alternativa (x + z²/2 ± z√(x(n−x)/n + z²/4)) / (n + z²) — independente da implementação. */
function wilsonHandComputed(successes: number, n: number): [number, number] {
  const z = 1.959963984540054;
  const z2 = z * z;
  const disc = z * Math.sqrt((successes * (n - successes)) / n + z2 / 4);
  const den = n + z2;
  return [(successes + z2 / 2 - disc) / den, (successes + z2 / 2 + disc) / den];
}

describe('R7 · Estatística independente (não confiar no teste do próprio impl)', () => {
  it('T1 · Wilson: forma alternativa bate com a implementação em 4 casos (±1e-6)', () => {
    const cases: Array<[number, number]> = [
      [15, 20],
      [80, 100], // referência publicada no R6: [0.7112, 0.8666] ± 1e-3
      [1, 1], // borda: todos os sucessos → limite superior = 1
      [0, 1], // borda: nenhum sucesso → limite inferior = 0
    ];
    for (const [x, n] of cases) {
      const records = Array.from({ length: n }, (_, i) =>
        rec({
          accountId: 'a',
          date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
          dailyNetPnlUsd: i < x ? 1 : -1,
        }),
      );
      const impl = computeFrequencies(records).wilsonCi95;
      const hand = wilsonHandComputed(x, n);
      assert.ok(
        Math.abs(impl[0] - hand[0]) < 1e-6 && Math.abs(impl[1] - hand[1]) < 1e-6,
        `${x}/${n}: impl=[${impl[0]}, ${impl[1]}] vs hand=[${hand[0]}, ${hand[1]}]`,
      );
    }
  });

  it('T2 · Wilson: pin da referência 80/100 = [0.711171, 0.866633] (constante pré-computada)', () => {
    const records = Array.from({ length: 100 }, (_, i) =>
      rec({
        accountId: 'a',
        date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        dailyNetPnlUsd: i < 80 ? 1 : -1,
      }),
    );
    const [lo, hi] = computeFrequencies(records).wilsonCi95;
    assert.ok(Math.abs(lo - 0.711171) < 1e-3, `lo=${lo}`);
    assert.ok(Math.abs(hi - 0.866633) < 1e-3, `hi=${hi}`);
    // propriedades: contém p̂, largo o suficiente para n pequeno, dentro de [0,1]
    const f = computeFrequencies(records);
    assert.ok(lo <= f.posRate && f.posRate <= hi);
    assert.ok(lo >= 0 && hi <= 1);
  });

  it('T3 · frequências: positivo/negativo/zero contados; null nunca vira zero', () => {
    const records = [
      rec({ accountId: 'a', date: '2026-01-01', dailyNetPnlUsd: 5 }),
      rec({ accountId: 'a', date: '2026-01-02', dailyNetPnlUsd: -3 }),
      rec({ accountId: 'a', date: '2026-01-03', dailyNetPnlUsd: 0 }),
      rec({ accountId: 'a', date: '2026-01-04', dailyNetPnlUsd: null }),
    ];
    const f = computeFrequencies(records);
    assert.equal(f.n, 3, 'null excluído do denominador');
    assert.equal(f.positive, 1);
    assert.equal(f.negative, 1);
    assert.equal(f.zero, 1);
    assert.ok(Math.abs(f.posRate - 1 / 3) < 1e-12);
  });

  it('T4 · bootstrap cluster: mesmo seed ⇒ resultado idêntico; estrutura saneada', () => {
    const records: AccountDayRecord[] = [];
    for (let a = 0; a < 4; a++) {
      for (let d = 0; d < 50; d++) {
        records.push(
          rec({
            accountId: `c${a}`,
            date: new Date(Date.parse('2026-01-01') + d * 86_400_000).toISOString().slice(0, 10),
            dailyNetPnlUsd: a < 2 ? 100 : -100, // heterogeneidade forte entre clusters
          }),
        );
      }
    }
    const b1 = clusteredBootstrapPositiveRate(records, { iterations: 400, seed: 777 });
    const b2 = clusteredBootstrapPositiveRate(records, { iterations: 400, seed: 777 });
    assert.ok(b1 && b2);
    assert.deepEqual(b1, b2, 'reprodutível com seed fixo');
    assert.equal(b1.rawN, 200, 'rawN = todos os dias com pnl');
    assert.equal(b1.nAccounts, 4);
    assert.ok(b1.deff > 1, `DEFF=${b1.deff} deve refletir a dependência entre dias da mesma conta`);
    assert.ok(b1.effectiveN < b1.rawN, `n efetivo (${b1.effectiveN}) < bruto (${b1.rawN})`);
    assert.ok(b1.point > 0 && b1.point < 1, 'point = taxa positiva da população');
    assert.ok(b1.ci95[0] <= b1.point && b1.point <= b1.ci95[1], 'CI contém o ponto');
  });

  it('T5 · bootstrap bordas: 1 conta ⇒ null; todas lucrativas ⇒ [1,1]; todas perdedoras ⇒ [0,0]', () => {
    const oneAccount = Array.from({ length: 30 }, (_, i) =>
      rec({ accountId: 'only', date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, dailyNetPnlUsd: 10 }),
    );
    assert.equal(clusteredBootstrapPositiveRate(oneAccount, { iterations: 100, seed: 1 }), null, '1 cluster não estima incerteza');

    const allWin = ['a', 'b'].flatMap((id) =>
      Array.from({ length: 40 }, (_, i) =>
        rec({ accountId: id, date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, dailyNetPnlUsd: 5 }),
      ),
    );
    const w = clusteredBootstrapPositiveRate(allWin, { iterations: 200, seed: 3 });
    assert.ok(w);
    assert.equal(w.point, 1);
    assert.deepEqual(w.ci95, [1, 1], 'sem variância ⇒ CI degenerado em 1');

    const allLoss = ['a', 'b'].flatMap((id) =>
      Array.from({ length: 40 }, (_, i) =>
        rec({ accountId: id, date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, dailyNetPnlUsd: -5 }),
      ),
    );
    const l = clusteredBootstrapPositiveRate(allLoss, { iterations: 200, seed: 3 });
    assert.ok(l);
    assert.equal(l.point, 0);
    assert.deepEqual(l.ci95, [0, 0]);
  });

  it('T6 · constantes R5 de amostra preservadas (não recalibrar por ciclo)', () => {
    assert.equal(R5_SAMPLE_TARGETS.plusMinus5pp, 114);
    assert.equal(R5_SAMPLE_TARGETS.plusMinus3pp, 315);
    assert.equal(R5_SAMPLE_TARGETS.plusMinus2pp, 707);
    assert.equal(R5_SAMPLE_TARGETS.plan92vs85, 325);
    assert.equal(R5_SAMPLE_TARGETS.minMonths, 12);
    assert.equal(R5_SAMPLE_TARGETS.deffLow, 1.5);
    assert.equal(R5_SAMPLE_TARGETS.deffHigh, 2);
  });

  it('T7 · estabilidade temporal: série estável não é sinalizada; Δ mensurado', () => {
    const stable: AccountDayRecord[] = [];
    for (let i = 0; i < 800; i++) {
      stable.push(
        rec({
          accountId: `s${i % 6}`,
          date: new Date(Date.parse('2025-01-01') + i * 86_400_000).toISOString().slice(0, 10),
          dailyNetPnlUsd: i % 2 === 0 ? 10 : -10,
        }),
      );
    }
    const st = temporalStability(stable);
    assert.ok(st);
    assert.ok(st.meetsMinPeriod, `span=${st.spanMonths}m`);
    assert.ok(!st.unstable, `|Δ|=${Math.abs(st.delta).toFixed(3)} ≤ 5pp`);
    // transição real de regime é detectada como instável
    const regime = stable.map((r, i) => ({ ...r, dailyNetPnlUsd: i < 400 ? 10 : -10 }));
    const st2 = temporalStability(regime);
    assert.ok(st2?.unstable, 'regime change → unstable');
  });
});
