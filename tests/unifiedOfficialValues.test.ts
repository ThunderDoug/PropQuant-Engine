import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

// Segunda passada: valores transcritos das páginas oficiais em 2026-12-22, sem
// passar pelos registros do código, comparados com o preset final. Fontes e
// trechos em docs/audit/unified-contractual-reconciliation.md.

const preset = (id: string): PropFirmPreset => {
  const found = BASE_CATALOG.find((p) => p.id === id);
  assert.ok(found, id);
  return found;
};

const row = (p: PropFirmPreset) => {
  const { evaluationRules: e, fundedRules: f } = p;
  return {
    target: [e.phase1TargetUsd.value, e.phase2TargetUsd.value ?? 0],
    minDays: e.minTradingDays.value,
    dd: [f.maxDrawdown.amountUsd.value, f.maxDrawdown.methodology, f.maxDrawdown.lockOffsetUsd],
    dll: [e.dailyLossLimit.amountUsd.value, f.dailyLossLimit.amountUsd.value],
    consistency: [e.consistency.pct.value, f.consistency.pct.value],
    buffer: f.profitBufferUsd.value,
    days: [f.minProfitableDays.value, f.minDailyProfitUsd.value],
    min: f.minWithdrawalUsd.value,
    cap: f.maxPayoutUsd.value,
    split: f.profitSplitPct.value,
  };
};
const eod = (amount: number, offset: number) => [amount, 'trailing_eod_locked', offset];

const K = [25, 50, 100, 150];
const TARGET = [1250, 3000, 6000, 9000];
const MLL = [1000, 2000, 3000, 4500];
const CAP = [1000, 2000, 2500, 3000];

test('LucidFlex (12945790, 12945815, 12945805, 12945796)', () => {
  K.forEach((k, i) =>
    assert.deepEqual(row(preset(`lucid-trading-lucidflex-${k}k`)), {
      target: [TARGET[i], 0],
      minDays: 3,
      dd: eod(MLL[i]!, 100),
      dll: [null, null],
      consistency: [40, null],
      buffer: 0,
      days: [5, [100, 150, 200, 250][i]],
      min: 500,
      cap: CAP[i],
      split: 90,
    }),
  );
});

test('LucidPro (12890136, 12890122, 12890092); 25K fora por conflito de DLL', () => {
  [1, 2, 3].forEach((i) =>
    assert.deepEqual(row(preset(`lucid-trading-lucidpro-${K[i]}k`)), {
      target: [TARGET[i], 0],
      minDays: 1,
      dd: eod(MLL[i]!, 100),
      dll: [[0, 1200, 1800, 2700][i], [0, 1200, 1800, 2700][i]],
      consistency: [null, 40],
      buffer: MLL[i]! + 100,
      days: [0, 0],
      min: 500,
      cap: CAP[i],
      split: 90,
    }),
  );
});

test('LucidDirect (12890148, 12890192, 12890164)', () => {
  K.forEach((k, i) =>
    assert.deepEqual(row(preset(`lucid-trading-luciddirect-${k}k`)), {
      target: [0, 0],
      minDays: 0,
      dd: eod([1000, 2000, 3500, 5000][i]!, 100),
      dll: Array(2).fill([null, 1200, 2100, 3000][i]),
      consistency: [null, 20],
      buffer: 0,
      days: [0, 0],
      min: 500,
      cap: CAP[i],
      split: 90,
    }),
  );
});

test('Funding Pips Standard e Pro (T&C §8, 2-step-standard, 2-step-pro)', () => {
  for (const [id, size, dd, dll, t1, t2, days] of [
    ['std-10k', 10_000, 0.1, 0.05, 0.08, 0.05, 3],
    ['std-25k', 25_000, 0.1, 0.05, 0.08, 0.05, 3],
    ['std-100k', 100_000, 0.1, 0.05, 0.08, 0.05, 3],
    ['pro-10k', 10_000, 0.06, 0.03, 0.06, 0.06, 0],
    ['pro-100k', 100_000, 0.06, 0.03, 0.06, 0.06, 0],
  ] as const) {
    const r = row(preset(`funding-pips-${id}`));
    assert.deepEqual(r.target, [size * t1, size * t2], id);
    assert.equal(r.minDays, days, id);
    assert.deepEqual(r.dd, [size * dd, 'static', null], id);
    assert.deepEqual(r.dll, [size * dll, size * dll], id);
  }
});

test('Topstep $50K (8284197, 8284204, 8284208, 8284233)', () => {
  const common = {
    target: [3000, 0],
    minDays: 2,
    dd: eod(2000, 0),
    dll: [null, null],
    buffer: 0,
    min: 125,
    split: 90,
  };
  assert.deepEqual(row(preset('topstep-50k')), {
    ...common,
    consistency: [55, null],
    days: [5, 150],
    cap: 2000,
  });
  assert.deepEqual(row(preset('topstep-combine-50k-xfa')), {
    ...common,
    consistency: [55, 40],
    days: [3, 0],
    cap: 3000,
  });
});
