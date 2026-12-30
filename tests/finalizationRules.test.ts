import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContextToolbar } from '../src/components/ContextToolbar.tsx';
import { PropFirmsModule, formToPreset, presetToForm } from '../src/components/PropFirmsModule.tsx';
import { BASE_CATALOG, DEFAULT_PRESET_ID, getDefaultPreset } from '../src/data/catalogBase.ts';
import { HEDGING_POLICIES, getHedgingAssessment } from '../src/data/firmPolicies.ts';
import { rateEconomicViability, rateFirm } from '../src/data/firmRatings.ts';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { buildTransparencyExportPayload, classifySimulations } from '../src/utils/contractualExports.ts';
import { buildHistoryCsv, buildHistoryJson } from '../src/utils/history.ts';
import { runContractualLifecycleSimulation } from '../src/utils/contractualLifecycleEngine.ts';
import { resolveDailyLossLimitUsd } from '../src/utils/quant/daily.ts';
import {
  calculateArbitrage,
  evaluatePayoutEligibility,
  getPayoutCapUsd,
  getPayoutCycleTradingDays,
  getScalingLimit,
  hasReachedPayoutLimit,
  runDailySimulation,
  runMonteCarloSimulation,
  toFuturesMinis,
} from '../src/utils/quantEngine.ts';

// Finalização Lucid × Topstep × Funding Pips: um teste por achado corrigido.

const preset = (id: string): PropFirmPreset => {
  const found = BASE_CATALOG.find((f) => f.id === id);
  assert.ok(found, id);
  return found;
};
const pro = preset('lucid-trading-lucidpro-50k');
const flex = preset('lucid-trading-lucidflex-50k');
const direct = preset('lucid-trading-luciddirect-50k');
const topstep = preset('topstep-50k');
const consistency = preset('topstep-combine-50k-xfa');
const fpPro = preset('funding-pips-pro-100k');
const fpStd = preset('funding-pips-std-100k');

const inputs = (f: PropFirmPreset): ArbitrageInputs => ({
  hedgeFactorMode: 'include_dd',
  drawdownUsd: f.maxDrawdownUsd,
  evaluationFeeUsd: f.evaluationFeeUsd,
  activationFeeUsd: f.activationFeeUsd,
  additionalProfitUsd: 150,
  totalTargetUsd: f.phase1TargetUsd + f.phase2TargetUsd,
  payoutGrossProfitUsd: 4000,
  profitSplitPct: f.profitSplitPct,
  refundOnFirstPayout: f.refundOnFirstPayout,
});

/** Elegibilidade com lucro alto e ciclo cumprido; muda só o nº de saques. */
const payout = (f: PropFirmPreset, profit: number, payoutsCompletedCount: number, days = 10) =>
  evaluatePayoutEligibility(
    f.accountSize + profit,
    Array.from({ length: days }, () => ({ netMesaPnlUsd: profit / days })),
    f,
    undefined,
    undefined,
    {
      brokerCumulativePnlUsd: 0,
      feesPaidCumulativeUsd: 0,
      feeRefundUsd: 0,
      payoutsReceivedCumulativeUsd: payoutsCompletedCount * 1000,
      payoutsCompletedCount,
    }
  );

// --- Preset padrão ---------------------------------------------------------

test('o app abre no LucidFlex oficial, nunca no registro legado', () => {
  assert.equal(DEFAULT_PRESET_ID, 'lucid-trading-lucidflex-50k');
  const opened = getDefaultPreset();
  assert.equal(opened.id, DEFAULT_PRESET_ID);
  assert.equal(validateFirmContract(opened).isCompleteForSimulation, true);
  const legacy = preset('lucid-50k-flex');
  // Por que o legado não serve: piso estático e sem consistência na avaliação.
  assert.equal(legacy.evaluationRules.maxDrawdown.methodology, 'static');
  assert.equal(opened.evaluationRules.maxDrawdown.methodology, 'trailing_eod_locked');
  assert.equal(opened.evaluationRules.consistency.pct.value, 40);
  assert.equal(opened.evaluationRules.minTradingDays.value, 3);
  // Catálogo salvo sem o padrão: usa outro, mas não o legado.
  const without = BASE_CATALOG.filter((f) => f.id !== DEFAULT_PRESET_ID);
  assert.notEqual(getDefaultPreset(without).id, 'lucid-50k-flex');
  assert.equal(getDefaultPreset([legacy]).id, 'lucid-50k-flex');
});

// --- Avaliações separadas --------------------------------------------------

test('ContextToolbar sem seleção válida também recai no preset seguro', () => {
  const html = renderToStaticMarkup(
    createElement(ContextToolbar, {
      firms: [...BASE_CATALOG],
      selectedFirmId: 'removed-preset',
      onSelectFirm: () => {},
      theme: 'dark',
      onToggleTheme: () => {},
      onSaveSimulation: () => {},
      hedgeFactor: 1,
      propFirmLot: 1,
      brokerHedgeLot: 1,
      realDepositUsd: 0,
    })
  );
  assert.match(html, new RegExp(`<option value="${DEFAULT_PRESET_ID}" selected`));
});

test('avaliação econômica ignora a regra de hedge', () => {
  for (const f of BASE_CATALOG) {
    const as = (firmId: string) => rateFirm({ ...f, firmId });
    const [lucid, tops, other] = [as('lucid-trading'), as('topstep'), as('mesa-qualquer')];
    assert.equal(lucid.economic, other.economic, f.id);
    assert.equal(tops.economic, other.economic, f.id);
    assert.deepEqual(
      [lucid.contractual, tops.contractual, other.contractual],
      ['Incompatível', 'Não autorizada', 'Não verificada']
    );
    // Nenhuma mesa do catálogo tem autorização escrita.
    assert.equal(rateFirm(f).execution, 'Somente simulação', f.id);
  }
  assert.equal(rateFirm(fpStd).economic, 'Favorável');
  assert.equal(rateFirm(direct).economic, 'Desfavorável'); // $515 / $2.000
  assert.equal(rateEconomicViability(150, 2000).economic, 'Favorável'); // 7,5% exatos
  assert.equal(rateEconomicViability(300, 2000).economic, 'Moderada'); // 15% exatos
  assert.equal(rateEconomicViability(100, 0).economic, 'Não calculada');
});

test('o rótulo curado "Ideal" não aparece mais como avaliação', () => {
  const noop = () => {};
  const table = renderToStaticMarkup(
    createElement(PropFirmsModule, {
      firms: [flex, fpStd, topstep],
      selectedFirmId: flex.id,
      onApplyFirm: noop,
      onSaveFirm: noop,
      onDeleteFirm: noop,
      onResetFirms: noop,
      simulations: [],
      onLoadSimulation: noop,
      onDeleteSimulation: noop,
      onClearSimulations: noop,
      onConsultIntent: noop,
    })
  );
  assert.equal(table.split('data-testid="firm-ratings"').length - 1, 3);
  assert.doesNotMatch(table, />Ideal</);
  for (const label of ['Econômica:', 'Contratual:', 'Execução:']) assert.ok(table.includes(label), label);
  assert.ok(table.includes('Hedge proibido') && table.includes('Hedge não autorizado'));
});

test('hedge proibido mantém a mesma simulação fora do gate FP de cap desconhecido', () => {
  for (const f of [flex, topstep]) {
    const run = (firm: PropFirmPreset) => {
      const arb = inputs(firm);
      return runMonteCarloSimulation(firm, arb, calculateArbitrage(arb).hedgeFactor, { numRuns: 200, seed: 7 });
    };
    assert.notEqual(getHedgingAssessment(f.firmId).status, 'PERMITTED');
    const own = run(f);
    assert.deepEqual(run({ ...f, firmId: 'mesa-sem-regra' }), own, f.id);
    assert.ok(own.avgMaxBrokerOutlayUsd > 0, f.id);
  }
  assert.notEqual(getHedgingAssessment(fpStd.firmId).status, 'PERMITTED');
  const arb = inputs(fpStd);
  const fpResult = runMonteCarloSimulation(fpStd, arb, calculateArbitrage(arb).hedgeFactor, { numRuns: 200, seed: 7 });
  assert.equal(fpResult.avgAssumedPaidNetPayoutUsd, 0, 'unknown FP cap is not treated as permission to model uncapped payouts');
});

test('JSON de simulação e histórico exportam as três avaliações sem autorização implícita', () => {
  const sim = {
    id: 's', createdAt: '2026-12-22T00:00:00.000Z', firmName: 'Topstep', firmModel: 'XFA',
    arbitrageInputs: inputs(topstep), hedgeFactor: 1, scenarioANet: 0, scenarioBFirstNet: 0,
    instrumentId: 'US100' as const, propFirmLot: 1, brokerHedgeLot: 1,
    requiredEquityUsd: 0, realDepositUsd: 0, bonusPct: 100,
  };
  const classified = classifySimulations([sim])[0]!;
  assert.deepEqual(
    [classified.ratings.economic, classified.ratings.contractual, classified.ratings.execution],
    ['Moderada', 'Não autorizada', 'Somente simulação'],
  );
  const record = {
    id: 'h', type: 'daily_run', categories: [], status: 'completed',
    snapshot: {
      firmName: 'Topstep', plan: 'XFA', evaluationFeeUsd: 49, activationFeeUsd: 149,
      drawdownUsd: 2000, ratings: rateFirm(topstep),
    },
    version: { app: 'test', recordSchema: 1 },
  } as never;
  const csv = buildHistoryCsv([record]).split('\n');
  assert.ok(csv[0]!.includes('\"hedgeStatus\",\"economicViability\",\"contractualCompatibility\",\"executionEligibility\"'));
  assert.ok(csv[1]!.includes('\"NOT_AUTHORIZED\",\"Moderada\",\"Não autorizada\",\"Somente simulação\"'));
  const json = JSON.parse(buildHistoryJson([record])) as { records: Record<string, unknown>[] };
  assert.equal(json.records[0]!.economic, 'Moderada');
  assert.equal(json.records[0]!.contractual, 'Não autorizada');
  assert.equal(json.records[0]!.execution, 'Somente simulação');
});

test('o relatório de transparência leva as regras de hedge com o escopo', () => {
  const payload = buildTransparencyExportPayload('2026-12-22T00:00:00.000Z');
  assert.equal(payload.hedgingPolicies, HEDGING_POLICIES);
  assert.equal(payload.presetRatings.length, 60);
  assert.deepEqual(
    payload.presetRatings.find((row) => row.presetId === 'funding-pips-std-100k')!.ratings,
    rateFirm(fpStd),
  );
  assert.deepEqual(HEDGING_POLICIES.map((p) => [p.firmId, p.status, p.scopes.ownAccounts]), [
    ['topstep', 'NOT_AUTHORIZED', 'PROHIBITED'],
    ['lucid-trading', 'PROHIBITED', 'PROHIBITED'],
    ['funding-pips', 'PROHIBITED', 'PROHIBITED'],
  ]);
});

// --- Saques ----------------------------------------------------------------

test('teto por número do saque: Pro muda no 2º, Direct no 4º, Flex nunca', () => {
  const caps = (f: PropFirmPreset) => [0, 1, 2, 3, 4].map((n) => getPayoutCapUsd(f, n));
  assert.deepEqual(caps(pro), [2000, 2500, 2500, 2500, 2500]);
  assert.deepEqual(caps(direct), [2000, 2000, 2000, 2500, 2500]);
  assert.deepEqual(caps(flex), [2000, 2000, 2000, 2000, 2000]);
  assert.deepEqual(caps(preset('lucid-trading-lucidpro-150k')), [3000, 3500, 3500, 3500, 3500]);
  assert.deepEqual(caps(preset('lucid-trading-luciddirect-25k')), [1000, 1000, 1000, 1000, 1000]);
  assert.equal(payout(pro, 20_000, 0).netTraderPayoutUsd, 1800);
  assert.equal(payout(pro, 20_000, 1).netTraderPayoutUsd, 2250);
});

test('teto editado pelo usuário vale para todos os saques', () => {
  const edited = formToPreset({ ...presetToForm(pro), maxPayoutUsd: '1000' }, pro);
  assert.deepEqual([0, 1, 4].map((n) => getPayoutCapUsd(edited, n)), [1000, 1000, 1000]);
  assert.equal(edited.fundedRules.maxPayoutCount?.value, 5);
  // Editar outra coisa preserva a tabela.
  const fee = formToPreset({ ...presetToForm(pro), evaluationFeeUsd: 200 }, pro);
  assert.equal(getPayoutCapUsd(fee, 1), 2500);
});

test('5 saques na Lucid e 6 na Apex: a conta simulada acaba no último', () => {
  const limited = BASE_CATALOG.filter(
    (f) => f.firmId === 'lucid-trading' && f.fundedRules.maxPayoutCount && f.id !== 'lucid-50k-flex',
  );
  assert.equal(limited.length, 13); // toda a Lucid, menos o registro legado
  for (const f of [flex, pro, direct]) {
    assert.equal(hasReachedPayoutLimit(f, 4), false, f.id);
    assert.equal(payout(f, 20_000, 4).isContractuallyEligible, true, f.id);
    const sixth = payout(f, 20_000, 5);
    assert.equal(sixth.isContractuallyEligible, false, f.id);
    assert.match(sixth.blockedReasons.join(), /Limite de 5 saques/);
  }
  assert.equal(payout(topstep, 20_000, 50).isContractuallyEligible, true, topstep.id);
  const fpUnknownCap = payout(fpStd, 20_000, 50);
  assert.equal(fpUnknownCap.isContractuallyEligible, false, 'unknown FundingPips reward cap is not an uncapped authorization');
  assert.match(fpUnknownCap.blockedReasons.join(' '), /reward cap is unpublished\/unknown/);

  const apex25 = preset('apex-25k-eod');
  assert.equal(apex25.fundedRules.maxPayoutCount?.value, 6);
  assert.equal(payout(apex25, 20_000, 5).isContractuallyEligible, true);
  const sixthApex = payout(apex25, 20_000, 6);
  assert.equal(sixthApex.isContractuallyEligible, false);
  assert.match(sixthApex.blockedReasons.join(' '), /Limite de 6 saques/);

  // Monte Carlo: sem perdas, toda jornada para no 5º saque.
  const arb = inputs(flex);
  const mc = runMonteCarloSimulation(flex, arb, 1, {
    numRuns: 20, maxDays: 400, seed: 7, winRatePct: 95, fundedWinRatePct: 99,
    fundedShortTargetUsd: 400, hedgeDuringFunded: false, fundedStopMaxUsd: 50,
  });
  assert.ok(mc.avgPayoutsPerRun <= 5 && mc.avgPayoutsPerRun > 3, String(mc.avgPayoutsPerRun));
});

test('Topstep: $500 brutos viram $420, como no exemplo oficial', () => {
  for (const f of [topstep, consistency]) {
    const r = payout(f, 1000, 0, 5);
    assert.equal(r.grossEligibleWithdrawalUsd, 500, f.id);
    assert.equal(r.netTraderPayoutUsd, 420, f.id);
    assert.equal(r.retainedBalanceUsd, f.accountSize + 500, f.id);
  }
  // Nenhuma outra mesa herda a taxa.
  const charged = BASE_CATALOG.filter((f) => f.fundedRules.payoutTransferFeeUsd);
  assert.deepEqual(charged.map((f) => f.id), [topstep.id, consistency.id]);
  const arb = { ...inputs(topstep), payoutGrossProfitUsd: 500 };
  const gross = calculateArbitrage(arb).scenarioB;
  const net = calculateArbitrage({ ...arb, payoutTransferFeeUsd: 30 }).scenarioB;
  assert.equal(net.subsequentPayoutNet, 420);
  assert.equal(gross.firstPayoutNet - net.firstPayoutNet, 30);
  assert.ok(net.breakEvenProfitNeeded > gross.breakEvenProfitNeeded);
});

test('Funding Pips: selected cycle timing converts calendar days to sessions; cap remains fail-closed', () => {
  assert.equal(getPayoutCycleTradingDays(fpPro), 5);
  assert.equal(getPayoutCycleTradingDays(fpStd), 10);
  const withExplicitTestCap = (firm: PropFirmPreset): PropFirmPreset => ({
    ...firm,
    fundedRules: {
      ...firm.fundedRules,
      maxPayoutUsd: { ...firm.fundedRules.maxPayoutUsd, value: 20_000, status: 'verified' },
    },
  });
  const cappedPro = withExplicitTestCap(fpPro);
  const cappedStd = withExplicitTestCap(fpStd);
  assert.equal(payout(cappedPro, 5000, 0, 4).isContractuallyEligible, false);
  assert.equal(payout(cappedPro, 5000, 0, 5).isContractuallyEligible, true);
  assert.equal(payout(cappedStd, 5000, 0, 9).isContractuallyEligible, false);
  assert.equal(payout(cappedStd, 5000, 0, 10).isContractuallyEligible, true);
  assert.equal(payout(fpPro, 5000, 0, 5).isContractuallyEligible, false, 'uncapped unknown is blocked');
  const others = BASE_CATALOG.filter((f) => f.fundedRules.payoutCycleUnit && f.firmId !== 'funding-pips');
  assert.deepEqual(others.map((f) => f.id), []);
});

// --- Daily loss e contratos ------------------------------------------------

test('LucidScale: 60% do maior lucro de fechamento acima do Initial Trail Balance', () => {
  const rule = pro.fundedRules.dailyLossLimit;
  const at = (peak: number) => resolveDailyLossLimitUsd(rule, 1200, peak);
  assert.deepEqual([at(0), at(2100), at(2101), at(4000)], [1200, 1200, 1260.6, 2400]);
  // Avaliação, contas sem DLL e outros programas não escalam.
  assert.equal(pro.evaluationRules.dailyLossLimit.scaling, undefined);
  for (const id of ['lucid-trading-luciddirect-25k', flex.id, topstep.id, fpStd.id]) {
    assert.equal(preset(id).fundedRules.dailyLossLimit.scaling, undefined, id);
  }
  assert.equal(preset('lucid-trading-luciddirect-100k').fundedRules.dailyLossLimit.scaling!.activationProfitUsd, 3600);

  // −$1.500 estoura o fixo, mas não o limite escalado por um pico de $3.000.
  const entry = (id: string, mesaPnlUsd: number): DailyTradeEntry => ({ id, mesaPnlUsd, intradayPeakOffsetUsd: 0 });
  const soft = (...pnl: number[]) =>
    runDailySimulation([entry('eval', 3000), ...pnl.map((v, i) => entry(`f${i}`, v))], pro, inputs(pro), 1)
      .steps.at(-1)!.softDailyBreach;
  assert.equal(soft(-1500), true);
  assert.equal(soft(1500, 1500, -1500), false);
});

test('Scaling Plan: limites por lucro, verificados só onde há texto oficial', () => {
  const minis = (id: string, ...profits: number[]) =>
    profits.map((p) => getScalingLimit(preset(id), p)!.maxMiniLots);
  for (const id of ['lucid-trading-lucidflex-25k', 'lucid-lucidflex-25k']) assert.deepEqual(minis(id, 0, 999, 1000), [1, 1, 2]);
  for (const id of [flex.id, 'lucid-lucidflex-50k']) assert.deepEqual(minis(id, -500, 999, 1000, 2000), [2, 2, 3, 4]);
  assert.deepEqual(minis('lucid-trading-lucidflex-100k', 0, 1000, 2000, 3000), [3, 4, 5, 6]);
  assert.deepEqual(minis('lucid-trading-lucidflex-150k', 0, 1000, 2000, 3000, 4500), [4, 5, 6, 8, 10]);
  assert.deepEqual(minis(topstep.id, 0, 1499, 1500, 2000), [2, 2, 3, 5]);
  assert.equal(flex.fundedRules.scalingPlan!.status, 'verified');
  assert.equal(topstep.fundedRules.scalingPlan!.status, 'unverified');
  // O topo da tabela é o limite funded publicado da conta; a avaliação Apex
  // tem um teto fixo separado. Pro e Direct não têm plano.
  for (const f of BASE_CATALOG.filter((p) => p.fundedRules.scalingPlan)) {
    const fundedTop = f.fundedRules.scalingPlan!.tiers.at(-1)!.maxMiniLots;
    if (f.id === 'apex-50k-eod-pa') {
      assert.equal(fundedTop, 4, f.id);
      assert.equal(f.positionLimits!.maxMiniLots, 6, 'a avaliação 50K continua em 6 standard');
    } else {
      assert.equal(fundedTop, f.positionLimits!.maxMiniLots, f.id);
    }
  }
  assert.equal(pro.fundedRules.scalingPlan, undefined);
  assert.equal(direct.fundedRules.scalingPlan, undefined);
});

test('o lote é comparado ao limite em minis, não em lotes de CFD', () => {
  assert.equal(toFuturesMinis('US100', 20), 1); // $20/ponto = 1 NQ
  assert.equal(toFuturesMinis('US500', 5), 1);
  assert.equal(toFuturesMinis('US30', 5), 1);
  assert.equal(toFuturesMinis('XAUUSD', 1), 1);
  assert.equal(toFuturesMinis('FX_MAJOR', 1), null);
  const bar = (propFirmLot: number) =>
    renderToStaticMarkup(
      createElement(ContextToolbar, {
        firms: [flex],
        selectedFirmId: flex.id,
        onSelectFirm: () => {},
        theme: 'dark',
        onToggleTheme: () => {},
        onSaveSimulation: () => {},
        hedgeFactor: 1,
        propFirmLot,
        propFirmMinis: toFuturesMinis('US100', propFirmLot),
        brokerHedgeLot: 1,
        realDepositUsd: 0,
      })
    );
  assert.doesNotMatch(bar(20), /excede/); // 1 mini
  assert.match(bar(60), /excede início da funded de 2/); // 3 minis
  assert.doesNotMatch(bar(60), /excede limite da mesa/);
  assert.match(bar(100), /excede limite da mesa de 4/); // 5 minis
});

// --- Ciclo de vida ---------------------------------------------------------

test('lifecycle: o saque debita o bruto e o lucro da avaliação não é sacável por padrão', () => {
  const day = (i: number, dailyPnlUsd: number, realizedPayoutUsd?: number) => ({
    scenarioId: `d${i}`,
    accounts: {
      A: {
        outcome: { grossPnlUsd: dailyPnlUsd, outcomeType: 'win' as const, accountStatus: 'active' as const, payoutStatus: 'approved' as const },
        path: { dailyPnlUsd, sessionId: `s${i}`, realizedPayoutUsd },
      },
    },
  });
  const paid = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm: topstep, initialPhase: 'funded' }],
    scenarios: [...[1, 2, 3, 4].map((i) => day(i, 200)), day(5, 200, 420)],
  });
  assert.equal(paid.terminalAccounts.A!.realizedPayoutTotalUsd, 420);
  assert.equal(paid.terminalAccounts.A!.balanceUsd, 50_500);

  const passed = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm: topstep, initialPhase: 'evaluation_phase_1' }],
    scenarios: [day(1, 1500), day(2, 1500), day(3, 200)],
  });
  assert.equal(passed.terminalAccounts.A!.phase, 'funded');
  assert.equal(passed.terminalAccounts.A!.balanceUsd, 50_200);
});

test('perda diária para no menor limite entre DLL e drawdown, nos três motores', async () => {
  const bounded = (base: PropFirmPreset): PropFirmPreset => ({
    ...base,
    evaluationRules: {
      ...base.evaluationRules,
      phase1TargetUsd: { ...base.evaluationRules.phase1TargetUsd, value: 10000 },
      minTradingDays: { ...base.evaluationRules.minTradingDays, value: 100 },
      dailyLossLimit: {
        ...base.evaluationRules.dailyLossLimit,
        methodology: 'balance_based',
        amountUsd: { ...base.evaluationRules.dailyLossLimit.amountUsd, value: 100, status: 'verified' },
      },
      maxDrawdown: {
        ...base.evaluationRules.maxDrawdown,
        methodology: 'static',
        amountUsd: { ...base.evaluationRules.maxDrawdown.amountUsd, value: 1000, status: 'verified' },
        lockOffsetUsd: null,
        realTimeBreach: false,
      },
    },
  });
  const f = bounded(topstep);
  const arb = inputs(f);
  const daily = runDailySimulation(
    [{ id: 'overshoot', mesaPnlUsd: -500, intradayPeakOffsetUsd: 0 }], f, arb, 0, false, undefined, false
  );
  assert.equal(daily.steps[0]!.netMesaPnlUsd, -100);
  assert.equal(daily.steps[0]!.mesaPhaseEquityUsd, f.accountSize - 100);
  assert.equal(daily.status, 'Reprovado (Stop)');

  const mc = runMonteCarloSimulation(f, arb, 0, {
    // Keep the original multi-day stop-out scenario explicit. The engine no
    // longer silently raises a caller-supplied maxDays of 1 to its old floor.
    numRuns: 20, maxDays: 15, seed: 4, funded101Enabled: false,
    sizingMode: 'fixed_risk', baseRiskUsd: 500, hedgeDuringFunded: false, protectDoubleLoss: false,
  });
  assert.equal(mc.stopOutRatePct, 100);

  const cycleFirm = {
    ...f,
    fundedRules: {
      ...f.fundedRules,
      dailyLossLimit: f.evaluationRules.dailyLossLimit,
      maxDrawdown: f.evaluationRules.maxDrawdown,
      payoutCycleDays: { ...f.fundedRules.payoutCycleDays, value: 30, status: 'verified' as const },
    },
  };
  const lifecycle = runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm: cycleFirm, initialPhase: 'funded' }],
    scenarios: [{
      scenarioId: 'loss',
      accounts: { A: {
        outcome: { grossPnlUsd: -500, outcomeType: 'loss', accountStatus: 'active', payoutStatus: 'pending' },
        path: { dailyPnlUsd: -500, sessionId: 'session' },
      } },
    }],
  });
  assert.equal(lifecycle.terminalAccounts.A!.balanceUsd, cycleFirm.accountSize - 100);
});
