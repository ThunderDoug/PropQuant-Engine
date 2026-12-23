/**
 * Reconciliação FP × Stage H · 3A — metodologia `max_balance_equity` no motor
 * compartilhado de daily loss.
 *
 * Base contratual (Funding Pips T&C §8b, EV-03): a perda diária é medida a
 * partir de MAIOR(saldo, equity) na abertura da sessão (00:00 CEST).
 *
 * Matriz exigida (missão §7): saldo>equity, equity>saldo, saldo=equity,
 * floating +/−, perda realizada, perda flutuante, fronteira de reset,
 * timezone/DST, igualdade do threshold, ±1 unidade de breach, regressões
 * balance_based e equity_based. Todos os números são hand-checked.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import {
  computeWorstDailyLossUsd,
  evaluateDailyBreach,
  runDailySimulation,
} from '../src/utils/quant/daily.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import { calculateArbitrage } from '../src/utils/quant/arbitrage.ts';
import { buildSessionId } from '../src/utils/sessionCalendar.ts';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant.ts';

function fp(id: string): PropFirmPreset {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente`);
  return preset;
}
const std100k = fp('funding-pips-std-100k');

/** Clone do preset com APENAS a metodologia de DLL trocada (comparação em teste). */
function withDllMethodology(preset: PropFirmPreset, methodology: 'balance_based' | 'equity_based' | 'max_balance_equity'): PropFirmPreset {
  return {
    ...preset,
    evaluationRules: {
      ...preset.evaluationRules,
      dailyLossLimit: { ...preset.evaluationRules.dailyLossLimit, methodology },
    },
    fundedRules: {
      ...preset.fundedRules,
      dailyLossLimit: { ...preset.fundedRules.dailyLossLimit, methodology },
    },
  };
}

// ---------------------------------------------------------------------------
// Fórmula — casos positivo/negativo/igualdade (hand-checked)
// ---------------------------------------------------------------------------

test('saldo = equity (floating 0/ausente): max_balance_equity idêntico a equity_based', () => {
  const base = { netMesaPnlUsd: -100, intradayAdverseOffsetUsd: 0 };
  assert.equal(
    computeWorstDailyLossUsd({ methodology: 'max_balance_equity', ...base, openingFloatingPnlUsd: 0 }),
    -100
  );
  assert.equal(
    computeWorstDailyLossUsd({ methodology: 'max_balance_equity', ...base }), // floating ausente
    computeWorstDailyLossUsd({ methodology: 'equity_based', ...base })
  );
});

test('floating POSITIVO (equity > saldo): referência = equity ⇒ idêntico a equity_based', () => {
  // floating +300: saldo = equity − 300 < equity ⇒ max() = equity ⇒ shift 0
  const r = computeWorstDailyLossUsd({
    methodology: 'max_balance_equity',
    netMesaPnlUsd: -100,
    intradayAdverseOffsetUsd: 0,
    openingFloatingPnlUsd: 300,
  });
  assert.equal(r, -100);
});

test('floating NEGATIVO (saldo > equity): referência sobe |floating| — mais conservador', () => {
  // floating −300: saldo = equity + 300 ⇒ max() = saldo ⇒ shift 300
  // perda medida a partir do saldo: −100 (equity) − 300 (shift) = −400
  const r = computeWorstDailyLossUsd({
    methodology: 'max_balance_equity',
    netMesaPnlUsd: -100,
    intradayAdverseOffsetUsd: 0,
    openingFloatingPnlUsd: -300,
  });
  assert.equal(r, -400);
});

test('perda flutuante (excursão adversa) + floating de abertura: componentes somam', () => {
  // realizada −50, excursão −200, floating abertura −100 → equity worst −200 − 100 = −300
  const r = computeWorstDailyLossUsd({
    methodology: 'max_balance_equity',
    netMesaPnlUsd: -50,
    intradayAdverseOffsetUsd: 200,
    openingFloatingPnlUsd: -100,
  });
  assert.equal(r, -300);
});

test('regressão balance_based: só perda realizada, floating ignorado (G3 preservado)', () => {
  assert.equal(
    computeWorstDailyLossUsd({
      methodology: 'balance_based',
      netMesaPnlUsd: -50,
      intradayAdverseOffsetUsd: 200,
      openingFloatingPnlUsd: -100,
    }),
    -50
  );
});

test('regressão equity_based: inclui excursão, floating ignorado (G3 preservado)', () => {
  assert.equal(
    computeWorstDailyLossUsd({
      methodology: 'equity_based',
      netMesaPnlUsd: -50,
      intradayAdverseOffsetUsd: 200,
      openingFloatingPnlUsd: -100,
    }),
    -200
  );
});

// ---------------------------------------------------------------------------
// Fronteiras — ±$0,01 e igualdade do threshold (limite $5.000 do std-100k)
// ---------------------------------------------------------------------------

function hardRule(preset: PropFirmPreset) {
  const rule = preset.evaluationRules.dailyLossLimit;
  return {
    dailyLossLimitUsd: rule.amountUsd.value ?? 0,
    breachMode: rule.breachMode ?? ('hard' as const),
    maxOccurrences: rule.softBreach?.maxOccurrences ?? 1,
    windowDays: rule.softBreach?.windowDays ?? null,
  };
}

test('fronteira exata: −5.000 reprova, −4.999,99 sobrevive, shift de floating cruza o limite', () => {
  const rule = hardRule(std100k); // 5.000
  const breach = (worst: number) =>
    evaluateDailyBreach({ dayIndex: 1, worstDailyLossUsd: worst, rule, phase: 'Fase 1', softBreachEvents: [] })
      .isTerminalDailyBreach;
  assert.equal(breach(-5000), true, 'igualdade do threshold = breach');
  assert.equal(breach(-4999.99), false, '−$0,01 do limite = sobrevive');
  assert.equal(breach(-5000.01), true);
  // com floating −0,01 na abertura, a MESMA perda −4.999,99 vira −5.000 → breach
  const worst = computeWorstDailyLossUsd({
    methodology: 'max_balance_equity',
    netMesaPnlUsd: -4999.99,
    intradayAdverseOffsetUsd: 0,
    openingFloatingPnlUsd: -0.01,
  });
  assert.equal(worst, -5000, 'referência max(saldo,equity) desloca a fronteira');
  assert.equal(breach(worst), true);
});

// ---------------------------------------------------------------------------
// Reset/timezone/DST — sessões 00:00 Europe/Berlin (regressão intacta)
// ---------------------------------------------------------------------------

test('reset 00:00 Europe/Berlin: sessão vira à meia-noite local nos dois lados do DST', () => {
  const clock = { resetTime: '00:00', timezone: 'Europe/Berlin' };
  // Inverno (UTC+1): 22:30Z = 23:30 local → ainda na sessão do dia; 23:30Z = 00:30 → nova sessão
  assert.equal(buildSessionId(new Date('2026-01-15T22:30:00Z'), clock.resetTime, clock.timezone), '2026-01-15T00:00@Europe/Berlin');
  assert.equal(buildSessionId(new Date('2026-01-15T23:30:00Z'), clock.resetTime, clock.timezone), '2026-01-16T00:00@Europe/Berlin');
  // Verão (UTC+2, pós 29/Mar/2026): 21:30Z = 23:30 local; 22:30Z = 00:30 → nova sessão
  assert.equal(buildSessionId(new Date('2026-07-15T21:30:00Z'), clock.resetTime, clock.timezone), '2026-07-15T00:00@Europe/Berlin');
  assert.equal(buildSessionId(new Date('2026-07-15T22:30:00Z'), clock.resetTime, clock.timezone), '2026-07-16T00:00@Europe/Berlin');
  // fronteira exata do DST 2026-03-29 (02:00→03:00 local): sessões contíguas
  assert.equal(buildSessionId(new Date('2026-03-28T23:30:00Z'), clock.resetTime, clock.timezone), '2026-03-29T00:00@Europe/Berlin');
  assert.equal(buildSessionId(new Date('2026-03-29T22:30:00Z'), clock.resetTime, clock.timezone), '2026-03-30T00:00@Europe/Berlin');
});

// ---------------------------------------------------------------------------
// Integração runDailySimulation — floating de abertura muda o desfecho
// ---------------------------------------------------------------------------

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'fee_only',
  drawdownUsd: 10000,
  evaluationFeeUsd: 399,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 13000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 80,
  refundOnFirstPayout: false,
  refundOnPayoutNumber: 4,
};
const F = calculateArbitrage(arb).hedgeFactor;

test('integração: floating negativo na abertura reprova onde equity_based sobrevive', () => {
  // Dia 1: realizada −3.000; floating de abertura −2.000 ⇒ perda medida −5.000 = limite
  const entries: DailyTradeEntry[] = [
    {
      id: 'd1',
      mesaPnlUsd: -3000,
      intradayPeakOffsetUsd: 0,
      intradayAdverseOffsetUsd: 0,
      openingFloatingPnlUsd: -2000,
    },
    { id: 'd2', mesaPnlUsd: 100, intradayPeakOffsetUsd: 50, intradayAdverseOffsetUsd: 0 },
  ];
  const maxEq = runDailySimulation(entries, std100k, arb, F);
  assert.equal(maxEq.status, 'Reprovado (Stop)', 'max_balance_equity: −3.000 − 2.000 = −5.000 toca o limite');
  assert.match(maxEq.failureReason ?? '', /Perda diária/);

  const eqClone = withDllMethodology(std100k, 'equity_based');
  const eq = runDailySimulation(entries, eqClone, arb, F);
  assert.notEqual(eq.status, 'Reprovado (Stop)', 'equity_based: −3.000 < 5.000 sobrevive');
});

test('integração: sem floating informado, max_balance_equity ≡ equity_based (bit-idêntico)', () => {
  const entries: DailyTradeEntry[] = [
    { id: 'd1', mesaPnlUsd: -3000, intradayPeakOffsetUsd: 100, intradayAdverseOffsetUsd: 800 },
    { id: 'd2', mesaPnlUsd: 500, intradayPeakOffsetUsd: 200, intradayAdverseOffsetUsd: 0 },
    { id: 'd3', mesaPnlUsd: -100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 50 },
  ];
  const eqClone = withDllMethodology(std100k, 'equity_based');
  const a = runDailySimulation(entries, std100k, arb, F);
  const b = runDailySimulation(entries, eqClone, arb, F);
  assert.equal(JSON.stringify(a.steps), JSON.stringify(b.steps), 'passos idênticos');
  assert.equal(a.status, b.status);
});

test('integração MC: floating não modelado ⇒ max_balance_equity ≡ equity_based (CRN byte-idêntico)', () => {
  const opts = { numRuns: 100, maxDays: 30, seed: 5150, journeyMode: 'lifecycle' as const };
  const eqClone = withDllMethodology(std100k, 'equity_based');
  const a = runMonteCarloSimulation(std100k, arb, F, opts);
  const b = runMonteCarloSimulation(eqClone, arb, F, opts);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'paridade MC documentada');
});

test('configuração: presets FP usam max_balance_equity; demais firmantes inalterados', () => {
  const fpIds = new Set([
    'funding-pips-std-100k', 'funding-pips-pro-100k', 'funding-pips-std-10k',
    'funding-pips-std-25k', 'funding-pips-pro-10k',
  ]);
  for (const p of DEFAULT_PROP_FIRMS_2026) {
    const evalMethod = p.evaluationRules.dailyLossLimit.methodology;
    if (fpIds.has(p.id)) {
      assert.equal(evalMethod, 'max_balance_equity', p.id);
    } else {
      // nenhum firmante alheio foi migrado para a nova metodologia
      assert.notEqual(evalMethod, 'max_balance_equity', `${p.id}: migração não autorizada`);
    }
  }
});

// antes/depois: valores numéricos de balance_based e equity_based NÃO mudaram
test('matriz antes/depois: fórmulas G3 de balance_based/equity_based intactas', () => {
  const cases: Array<[('balance_based' | 'equity_based'), number, number, number | undefined, number]> = [
    // [methodology, netMesa, adverse, floating, esperado]
    ['balance_based', -700, 300, undefined, -700],
    ['balance_based', -700, 300, -900, -700],
    ['equity_based', -700, 300, undefined, -700],
    ['equity_based', -100, 300, -900, -300],
    ['equity_based', 100, 300, -900, -300],
  ];
  for (const [m, net, adverse, floating, expected] of cases) {
    assert.equal(
      computeWorstDailyLossUsd({ methodology: m, netMesaPnlUsd: net, intradayAdverseOffsetUsd: adverse, openingFloatingPnlUsd: floating }),
      expected,
      `${m} net=${net} adverse=${adverse} floating=${floating}`
    );
  }
});
