/**
 * R3.10/A · Pico intradiário: premissa SINTÉTICA × dado OBSERVADO.
 *
 * O Monte Carlo gerava, em cada dia de conta com drawdown `trailing_intraday`,
 * um pico intradiário `round(TP × U(0,25; 0,85))` e o usava para subir o
 * high-water mark — isto é, para subir o piso de drawdown e alterar a
 * probabilidade de stop e de saque. Esse número entrava em todo resultado
 * daquelas mesas sem que o resultado, a tela ou o cenário salvo dissessem que é
 * **premissa**, e não observação.
 *
 * O que estes testes travam:
 * - a distribuição é a declarada (limites 0,25–0,85 do TP, média 0,55) e o
 *   gerador consome exatamente um número do PRNG (reprodutibilidade por seed);
 * - o piso trailing sobe com o pico: um dia com pico de $600 sobre TP/P&L zero
 *   leva o piso de $48.000 para $48.600, e a MESMA perda de $1.800 passa a
 *   violar a conta (caminho observado da simulação diária);
 * - o resultado do MC carrega a premissa (`intradayPeakSource`,
 *   `syntheticIntradayPeakDays`, `avgSyntheticIntradayPeakOffsetUsd`,
 *   `intradayPeakModelDisclosure`) e a UI/salvamento a repetem;
 * - o caminho observado (diária, `intradayPeakOffsetUsd` do dataset) é declarado
 *   como observado e **não** afirma pico sintético;
 * - nenhum número de trading/saque mudou: paridade pinada contra `994ed50`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailySimulationModule } from '../src/components/DailySimulationModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { buildMonteCarloKpiDisplay } from '../src/components/monteCarlo/displayModel.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, DailyTradeEntry, MonteCarloSummary, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import {
  INTRADAY_PEAK_OBSERVED_NOTE,
  SYNTHETIC_INTRADAY_PEAK,
  SYNTHETIC_INTRADAY_PEAK_DISCLOSURE,
  describeIntradayPeakSource,
  isIntradayDrawdownMethodology,
  syntheticIntradayPeakOffsetUsd,
} from '../src/utils/quant/intradayPeak.ts';
import { createSeededPrng } from '../src/utils/quant/prng.ts';
import { buildKeyOutputs } from '../src/utils/quant/savedScenarioEvidence.ts';
import { buildMonteCarloStatisticalReport } from '../src/utils/quant/statisticalReporting.ts';
import {
  calculateArbitrage,
  calculateFundedMethod101,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

const preset = (id: string): PropFirmPreset => {
  const found = BASE_CATALOG.find((f) => f.id === id);
  assert.ok(found, id);
  return found;
};
const arbitrage = (firm: PropFirmPreset): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80,
  refundOnFirstPayout: false,
});

/** `apex-50k` e `elite-trader-1step-50k`: drawdown trailing intradiário na avaliação. */
const APEX = preset('apex-50k');
const ELITE = preset('elite-trader-1step-50k');
/** `ftmo-1step-50k-cfd`: trailing EOD — o pico não entra no piso. */
const FTMO = preset('ftmo-1step-50k-cfd');

const stub = () => {};

const run = (firm: PropFirmPreset, options: Record<string, unknown>) => {
  const arb = arbitrage(firm);
  return runMonteCarloSimulation(firm, arb, calculateArbitrage(arb).hedgeFactor, {
    numRuns: 500,
    seed: 7,
    journeyMode: 'lifecycle',
    funded101Enabled: false,
    winRatePct: 60,
    rewardToRisk: 1.5,
    sizingMode: 'meta_dias_rr',
    ...options,
  });
};

const asLegacy = (summary: MonteCarloSummary): MonteCarloSummary => {
  const clone: Record<string, unknown> = { ...summary };
  for (const key of [
    'syntheticIntradayPeakDays',
    'avgSyntheticIntradayPeakOffsetUsd',
    'intradayPeakSource',
    'intradayPeakModelDisclosure',
  ]) {
    delete clone[key];
  }
  return clone as unknown as MonteCarloSummary;
};

// ---------------------------------------------------------------------------
// T1 · a distribuição declarada
// ---------------------------------------------------------------------------

test('R3.10A/T1 · pico sintético = round(TP × U(0,25; 0,85)), um sorteio por dia', () => {
  assert.deepEqual(
    { low: SYNTHETIC_INTRADAY_PEAK.lowFraction, high: SYNTHETIC_INTRADAY_PEAK.highFraction },
    { low: 0.25, high: 0.85 }
  );
  // Bordas do uniforme.
  assert.equal(syntheticIntradayPeakOffsetUsd(1000, () => 0), 250);
  assert.equal(syntheticIntradayPeakOffsetUsd(1000, () => 0.5), 550);
  assert.equal(syntheticIntradayPeakOffsetUsd(1000, () => 0.999999), 850);
  // Um único consumo do PRNG por chamada (é o que a reprodutibilidade promete).
  let calls = 0;
  syntheticIntradayPeakOffsetUsd(1000, () => {
    calls += 1;
    return 0.3;
  });
  assert.equal(calls, 1);
  // Sobre 20 000 sorteios semeados: dentro dos limites e com média ~0,55 × TP.
  const { next } = createSeededPrng(20261227);
  const offsets = Array.from({ length: 20_000 }, () => syntheticIntradayPeakOffsetUsd(1000, next));
  assert.ok(offsets.every((offset) => offset >= 250 && offset <= 850));
  const mean = offsets.reduce((sum, value) => sum + value, 0) / offsets.length;
  assert.ok(Math.abs(mean - 550) < 10, `média ${mean.toFixed(1)} fora de 0,55×TP ± 10`);
  // Não é distribuição "melhorada": continua uniforme (nenhum valor concentrado).
  const below = offsets.filter((offset) => offset < 550).length / offsets.length;
  assert.ok(below > 0.48 && below < 0.52, `massa abaixo da média ${below.toFixed(3)}`);
});

test('R3.10A/T2 · só trailing intradiário move o piso; o sorteio do ramo EOD é resíduo de PRNG', () => {
  assert.equal(isIntradayDrawdownMethodology('trailing_intraday'), true);
  assert.equal(isIntradayDrawdownMethodology('trailing_intraday_locked'), true);
  assert.equal(isIntradayDrawdownMethodology('trailing_eod'), false);
  assert.equal(isIntradayDrawdownMethodology('trailing_eod_locked'), false);
  assert.equal(isIntradayDrawdownMethodology('static'), false);

  // trailing EOD: nenhum dia é contado como pico sintético, e a premissa é declarada como N/A.
  const eod = run(FTMO, { maxDays: 60 });
  assert.equal(eod.syntheticIntradayPeakDays, 0);
  assert.equal(eod.avgSyntheticIntradayPeakOffsetUsd, 0);
  assert.equal(eod.intradayPeakSource, 'not_applicable');
  assert.match(eod.intradayPeakModelDisclosure!, /não se aplica/);
  assert.doesNotMatch(eod.intradayPeakModelDisclosure!, /SINTÉTICO \(não é dado observado\)/);
});

// ---------------------------------------------------------------------------
// T3 · piso trailing sobe com o pico (caminho observado, TP/SL fixos)
// ---------------------------------------------------------------------------

test('R3.10A/T3 · pico informado sobe o piso e a mesma perda passa a violar a conta', () => {
  const firm = ELITE;
  const arb = arbitrage(firm);
  const hedge = calculateArbitrage(arb).hedgeFactor;
  const entries = (peaks: number[], pnls: number[]): DailyTradeEntry[] =>
    pnls.map((pnl, i) => ({ id: `d${i}`, mesaPnlUsd: pnl, intradayPeakOffsetUsd: peaks[i] ?? 0 }));
  const runPath = (peaks: number[], pnls: number[]) =>
    runDailySimulation(entries(peaks, pnls), firm, arb, hedge, false);

  assert.equal(firm.evaluationRules.maxDrawdown.methodology, 'trailing_intraday');
  const flat = runPath([0, 0], [0, -1800]);
  const withPeak = runPath([600, 0], [0, -1800]);

  // Piso = HWM − DD: sem pico, 50 000 − 2 000; com pico de 600, 50 600 − 2 000.
  assert.equal(flat.steps[0]!.drawdownFloorUsd, 48_000);
  assert.equal(withPeak.steps[0]!.drawdownFloorUsd, 48_600);
  assert.equal(withPeak.steps[0]!.drawdownFloorUsd - flat.steps[0]!.drawdownFloorUsd, 600);
  // A mesma perda: sobrevive sem o pico, viola com o pico.
  assert.equal(flat.steps[1]!.violationReason, undefined);
  assert.match(withPeak.steps[1]!.violationReason!, /piso \$48\.600,00/);
});

// ---------------------------------------------------------------------------
// T4 · no Monte Carlo o pico é sorteado — e o resultado declara isso
// ---------------------------------------------------------------------------

test('R3.10A/T4 · MC em mesa trailing intradiário publica a premissa sintética', () => {
  for (const firm of [APEX, ELITE]) {
    const s = run(firm, { maxDays: 20 });
    assert.equal(s.intradayPeakSource, 'synthetic_uniform_of_tp', firm.id);
    assert.ok((s.syntheticIntradayPeakDays ?? 0) > 0, firm.id);
    assert.ok((s.avgSyntheticIntradayPeakOffsetUsd ?? 0) > 0, firm.id);
    assert.equal(s.intradayPeakModelDisclosure, SYNTHETIC_INTRADAY_PEAK_DISCLOSURE);
    // Os dias-runs contados não passam do total de dias-runs simulados.
    assert.ok(s.syntheticIntradayPeakDays! <= s.numRuns * 20, firm.id);
    // O texto diz que é premissa e que é limitação, não medição.
    assert.match(s.intradayPeakModelDisclosure!, /SINTÉTICO \(não é dado observado\)/);
    assert.match(s.intradayPeakModelDisclosure!, /limitação do resultado/);
  }
  assert.equal(describeIntradayPeakSource('not_applicable'), describeIntradayPeakSource(undefined));
});

// ---------------------------------------------------------------------------
// T5 · paridade contra 994ed50 (pré-R3.10)
// ---------------------------------------------------------------------------

test('R3.10A/T5 · extrair a fórmula não moveu nenhum número (pins de 994ed50)', () => {
  // [preset, dias, evalPass, stop, payout, expected, avgEnding]
  const pins: Array<[PropFirmPreset, number, number, number, number, number, number]> = [
    [APEX, 20, 55.4, 0.4, 0, 0, 50738.46],
    [APEX, 60, 97.6, 2, 0, 0, 50159.55],
    [ELITE, 20, 78, 14.2, 0, 0, 50068.2],
    [ELITE, 60, 87, 13, 0, 0, 50253.19],
    [preset('tpt-test-pro-50k'), 20, 79.8, 8.4, 0, 0, 50142.47],
    [preset('tpt-test-pro-50k'), 60, 91.2, 8.8, 0, 0, 50216.6],
  ];
  for (const [firm, maxDays, evalPass, stop, payout, expected, avgEnding] of pins) {
    const s = run(firm, { maxDays });
    assert.deepEqual(
      [s.evalPassRatePct, s.stopOutRatePct, s.payoutSuccessRatePct, s.expectedNetUsd, s.avgEndingTradingEquityUsd],
      [evalPass, stop, payout, expected, avgEnding],
      `${firm.id}/${maxDays}d`
    );
  }
});

// ---------------------------------------------------------------------------
// T6 · reprodutibilidade por seed
// ---------------------------------------------------------------------------

test('R3.10A/T6 · mesma seed, mesmos picos; outra seed, outra amostra', () => {
  const a = run(APEX, { maxDays: 20 });
  const b = run(APEX, { maxDays: 20 });
  assert.deepEqual(b, a);
  const c = run(APEX, { maxDays: 20, seed: 8 });
  assert.equal(c.intradayPeakSource, 'synthetic_uniform_of_tp');
  assert.notEqual(c.syntheticIntradayPeakDays, a.syntheticIntradayPeakDays);
  // A média dos picos converge para a mesma premissa (0,55 × TP médio do run).
  assert.ok(Math.abs((c.avgSyntheticIntradayPeakOffsetUsd ?? 0) - (a.avgSyntheticIntradayPeakOffsetUsd ?? 0)) < 60);
});

// ---------------------------------------------------------------------------
// T7 · observado × sintético
// ---------------------------------------------------------------------------

test('R3.10A/T7 · diária = observado; Monte Carlo = sintético; nenhum dos dois finge ser o outro', () => {
  assert.match(INTRADAY_PEAK_OBSERVED_NOTE, /INFORMADO no dataset \(observado\)/);
  assert.match(SYNTHETIC_INTRADAY_PEAK_DISCLOSURE, /SINTÉTICO \(não é dado observado\)/);
  // A simulação diária não publica fonte sintética: ela lê o pico do dataset.
  const firm = ELITE;
  const arb = arbitrage(firm);
  const daily = runDailySimulation(
    [{ id: 'd0', mesaPnlUsd: 0, intradayPeakOffsetUsd: 600 }],
    firm,
    arb,
    calculateArbitrage(arb).hedgeFactor,
    false
  );
  assert.equal((daily as unknown as Record<string, unknown>).intradayPeakSource, undefined);
  assert.equal(daily.steps[0]!.intradayPeakOffsetUsd, 600, 'pico lido como veio');

  // A tela da diária diz, ao lado do campo, que ali nada é sorteado.
  const funded101Inputs = {
    shortTargetUsd: 150,
    remainingDrawdownUsd: 1500,
    stopLossPoints: 100,
    activeDaysTarget: 5,
    statisticalWinRatePct: 92,
  };
  const hedge = calculateArbitrage(arb).hedgeFactor;
  const html = renderToStaticMarkup(
    <DailySimulationModule
      firm={firm}
      arbitrageInputs={arb}
      hedgeFactor={hedge}
      entries={[{ id: 'd0', mesaPnlUsd: 0, intradayPeakOffsetUsd: 600 }]}
      summary={daily}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={funded101Inputs}
      funded101Outputs={calculateFundedMethod101(funded101Inputs, 'US100', 1, arb, hedge, true)}
      drawdownUsd={firm.maxDrawdownUsd}
      desiredRiskUsd={100}
      instrumentId="US100"
      customPointValueUsd={1}
      onChangeInstrument={stub}
      onChangeFunded101={stub}
      onAddEntry={stub}
      onUpdateEntry={stub}
      onRemoveEntry={stub}
      onClearEntries={stub}
      onLoadApprovalPreset={stub}
      onLoadStopOutPreset={stub}
      onRunRandomSimulation={stub}
      onConsultIntent={stub}
    />
  );
  assert.match(html, /Informado por você \(dado observado\)/);
  assert.match(html, /pico sintético U\(0,25; 0,85\)×TP como premissa/);
});

// ---------------------------------------------------------------------------
// T8 · UI do Monte Carlo e do cenário salvo
// ---------------------------------------------------------------------------

test('R3.10A/T8 · KPI, tela do MC e card salvo mostram a premissa (e "não registrado" no legado)', () => {
  const s = run(APEX, { maxDays: 20 });
  const kpi = buildMonteCarloKpiDisplay(s);
  assert.match(kpi.intradayPeakDisclosure, /Pico intradiário: SINTÉTICO \(não observado\)/);
  assert.match(kpi.intradayPeakDisclosure, /U\(0,25; 0,85\)×TP/);
  assert.match(kpi.intradayPeakDisclosure, /limitação do resultado/);
  assert.equal(kpi.intradayPeakNotRegistered, false);

  const legacyKpi = buildMonteCarloKpiDisplay(asLegacy(s));
  assert.equal(legacyKpi.intradayPeakNotRegistered, true);
  assert.match(legacyKpi.intradayPeakDisclosure, /não registrado \(resultado anterior a R3\.10\)/);

  const notApplicable = buildMonteCarloKpiDisplay(run(FTMO, { maxDays: 20 }));
  assert.match(notApplicable.intradayPeakDisclosure, /não se aplica/);

  const html = renderToStaticMarkup(
    <MonteCarloModule
      firm={APEX}
      arbitrageInputs={arbitrage(APEX)}
      hedgeFactor={calculateArbitrage(arbitrage(APEX)).hedgeFactor}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={{
        shortTargetUsd: 150,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      }}
      onChangeFunded101={stub}
      onConsultIntent={stub}
    />
  );
  const start = html.indexOf('data-testid="mc-intraday-peak"');
  assert.ok(start >= 0, 'bloco do pico intradiário ausente');
  const block = html.slice(start, html.indexOf('data-testid="mc-uncertainty"', start));
  assert.match(block, /SINTÉTICO/);
  assert.match(block, /limitação do resultado/);
});

test('R3.10A/T9 · keyOutputs salvam a premissa; registro antigo não ganha campo', () => {
  const s = run(APEX, { maxDays: 20 });
  const saved = buildKeyOutputs(s);
  assert.equal(saved.intradayPeakSource, 'synthetic_uniform_of_tp');
  assert.equal(saved.syntheticIntradayPeakDays, s.syntheticIntradayPeakDays);
  assert.equal(saved.avgSyntheticIntradayPeakOffsetUsd, s.avgSyntheticIntradayPeakOffsetUsd);
  assert.match(saved.intradayPeakModelDisclosure!, /SINTÉTICO/);

  const legacy = buildKeyOutputs(asLegacy(s));
  for (const key of ['intradayPeakSource', 'syntheticIntradayPeakDays', 'avgSyntheticIntradayPeakOffsetUsd']) {
    assert.equal(Object.prototype.hasOwnProperty.call(legacy, key), false, `${key} inventado no legado`);
  }

  // Cenário salvo: card mostra a premissa, e o texto do KPI aparece no card.
  const base: SavedSimulation = {
    id: 'sim-r310',
    createdAt: '2026-12-27T00:00:00.000Z',
    firmName: APEX.name,
    firmModel: APEX.model,
    arbitrageInputs: arbitrage(APEX),
    hedgeFactor: 0,
    scenarioANet: 0,
    scenarioBFirstNet: 0,
    instrumentId: 'US100',
    propFirmLot: 1,
    brokerHedgeLot: 0,
    requiredEquityUsd: 1000,
    realDepositUsd: 0,
    bonusPct: 0,
  };
  const screen = (simulations: SavedSimulation[]) =>
    renderToStaticMarkup(
      <PropFirmsModule
        firms={[APEX]}
        selectedFirmId={APEX.id}
        onApplyFirm={stub}
        onSaveFirm={stub}
        onDeleteFirm={stub}
        onResetFirms={stub}
        simulations={simulations}
        onLoadSimulation={stub}
        onDeleteSimulation={stub}
        onClearSimulations={stub}
        onConsultIntent={stub}
      />
    );
  assert.match(screen([{ ...base, keyOutputs: saved as unknown as Record<string, number | string> }]), /pico intradiário: SINTÉTICO/);
  assert.match(screen([base]), /pico intradiário: não registrado/);
  // Mesa sem drawdown intradiário: card diz que não se aplica (não finge premissa).
  const ftmoSaved = buildKeyOutputs(run(FTMO, { maxDays: 20 }));
  assert.equal(ftmoSaved.intradayPeakSource, 'not_applicable');
  assert.match(
    screen([{ ...base, keyOutputs: ftmoSaved as unknown as Record<string, number | string> }]),
    /pico intradiário: não se aplica/
  );
});

test('R3.10A/T10 · relatório estatístico carrega a ressalva do pico sintético', () => {
  const report = buildMonteCarloStatisticalReport(run(APEX, { maxDays: 20 }));
  const caveat = report.caveats.find((text) => text.includes('pico intradiário SINTÉTICO'));
  assert.ok(caveat, 'ressalva do pico sintético ausente');
  assert.match(caveat!, /não é dado observado/);
  assert.match(caveat!, /sobe o piso trailing/);
  // Legado não ganha ressalva inventada; mesa EOD também não.
  const legacy = buildMonteCarloStatisticalReport(asLegacy(run(APEX, { maxDays: 20 })));
  assert.equal(legacy.caveats.some((text) => text.includes('pico intradiário SINTÉTICO')), false);
  const eod = buildMonteCarloStatisticalReport(run(FTMO, { maxDays: 20 }));
  assert.equal(eod.caveats.some((text) => text.includes('pico intradiário SINTÉTICO')), false);
});
