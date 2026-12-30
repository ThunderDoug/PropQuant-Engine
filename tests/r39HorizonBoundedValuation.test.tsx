/**
 * R3.9 · Valuation limitado pelo horizonte.
 *
 * PROBLEMA (baseline, f88920a): o Monte Carlo encerra cada run no stop ou no
 * horizonte (`maxDays`) e devolve `expectedNetUsd` como se fosse o valor de um
 * run completo. Para um run que termina ABERTO sobram duas grandezas de
 * naturezas diferentes — o caixa já REALIZADO (saques líquidos, taxas,
 * espelho de hedge) e o equity de trading que continua DENTRO da conta. O
 * baseline somava as duas coisas sob o mesmo rótulo ("caixa/resultado") sem
 * dizer quantas contas terminaram abertas nem o que foi atribuído a elas.
 *
 * CONTRATO DA R3.9 (este arquivo):
 * - `expectedNetUsd` continua sendo caixa REALIZADO até o horizonte; o equity
 *   da conta aberta NUNCA é somado a ele;
 * - conta aberta recebe valor terminal **zero por construção**
 *   (`terminalAccountValueUsd === 0`, `terminalValueAssumption ===
 *   'none_zero_by_construction'`) — nenhum modelo de liquidação, venda de
 *   conta ou continuação é inventado e nenhum pode ser ligado por opção;
 * - a contagem/taxa de contas abertas (`openAtHorizonCount`,
 *   `openAtHorizonRatePct`, `openFundedAtHorizonCount`) e o equity informativo
 *   (`avgOpenAccountTradingEquityUsd`) são expostos, na UI e no resultado
 *   salvo, sem alterar nenhum número de trading, saque ou probabilidade;
 * - resultado salvo antes da R3.9 continua legível: o que não foi gravado é
 *   mostrado como "não registrado", nunca inventado.
 *
 * Todos os caminhos são sintéticos (PRNG com seed fixa); a fixture é o preset
 * `ftmo-1step-50k-cfd` com as regras de funded r9 e `evaluationType: 'Instant'`,
 * que permite os dois desfechos: parar no drawdown ou terminar o horizonte com
 * a conta aberta.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { buildMonteCarloKpiDisplay } from '../src/components/monteCarlo/displayModel.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, MonteCarloSummary, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import { calculateArbitrage, runMonteCarloSimulation } from '../src/utils/quantEngine.ts';
import { buildKeyOutputs } from '../src/utils/quant/savedScenarioEvidence.ts';
import { buildMonteCarloStatisticalReport } from '../src/utils/quant/statisticalReporting.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const firm: PropFirmPreset = {
  ...withR9FundedRules(BASE_CATALOG.find((f) => f.id === 'ftmo-1step-50k-cfd')!),
  evaluationType: 'Instant',
};

const arbitrage: ArbitrageInputs = {
  hedgeFactorMode: 'fee_only',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value!,
  refundOnFirstPayout: false,
};
const hedgeFactor = calculateArbitrage(arbitrage).hedgeFactor;

/** Fixture "horizonte": risco dimensionado pelo drawdown/dias — quase tudo para. */
const HORIZON = { winRatePct: 70, rewardToRisk: 1.5 } as const;
/** Fixture "payout": risco fixo moderado — parte recebe saque e continua aberta. */
const PAYOUT = { winRatePct: 60, rewardToRisk: 1.5, sizingMode: 'fixed_risk' as const, baseRiskUsd: 400 };

const run = (options: Record<string, unknown>) =>
  runMonteCarloSimulation(firm, arbitrage, hedgeFactor, {
    numRuns: 200,
    seed: 7,
    funded101Enabled: false,
    ...options,
  });

const stubs = { noop: () => {} };
const stub = stubs.noop;

/** Um resumo como os gravados ANTES da R3.9: sem nenhum campo novo. */
const asLegacy = (summary: MonteCarloSummary): MonteCarloSummary => {
  const clone: Record<string, unknown> = { ...summary };
  for (const key of [
    'openAtHorizonCount',
    'openFundedAtHorizonCount',
    'openAtHorizonRatePct',
    'avgOpenAccountTradingEquityUsd',
    'terminalAccountValueUsd',
    'terminalValueAssumption',
    'realizedCashIsHorizonBounded',
    'horizonValuationDisclosure',
  ]) {
    delete clone[key];
  }
  return clone as unknown as MonteCarloSummary;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
/** Linhas do relatório estatístico (R3.8) para um resumo. */
const rowsOf = (summary: MonteCarloSummary) => buildMonteCarloStatisticalReport(summary).rows;

// ---------------------------------------------------------------------------
// T1 · invariantes das contagens
// ---------------------------------------------------------------------------

test('R3.9/T1 · aberta no horizonte = Jornada Concluída + Em Andamento, e a taxa é a razão declarada', () => {
  for (const [fixture, extra] of [['horizonte', HORIZON], ['payout', PAYOUT]] as const) {
    for (const journeyMode of ['lifecycle', 'first_payout'] as const) {
      for (const maxDays of [5, 10, 20, 30]) {
        const s = run({ ...extra, journeyMode, maxDays });
        const tag = `${fixture}/${journeyMode}/${maxDays}d`;
        assert.equal(
          s.openAtHorizonCount,
          s.completedAtHorizonCount + s.incompleteCount,
          `${tag}: conta aberta é a que não parou no drawdown`
        );
        assert.equal(
          s.openAtHorizonRatePct,
          round2((s.openAtHorizonCount! / s.numRuns) * 100),
          `${tag}: taxa = contagem / runs`
        );
        assert.ok(s.openFundedAtHorizonCount! <= s.openAtHorizonCount!, `${tag}: funded ⊆ abertas`);
        assert.equal(s.terminalAccountValueUsd, 0, `${tag}: valor terminal zero`);
        assert.equal(s.terminalValueAssumption, 'none_zero_by_construction', tag);
        assert.equal(s.realizedCashIsHorizonBounded, true, tag);
        assert.ok((s.horizonValuationDisclosure ?? '').includes('valor terminal'), tag);
        // O equity informativo existe se e só se existe conta aberta.
        assert.equal(
          s.avgOpenAccountTradingEquityUsd! > 0,
          s.openAtHorizonCount! > 0,
          `${tag}: equity médio só faz sentido com conta aberta (zero também é o valor de "sem contas")`
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// T2 · pins do fixture de horizonte
// ---------------------------------------------------------------------------

test('R3.9/T2 · fixture de horizonte: 29 (14,5 %) em 5d, 2 (1 %) em 10d, 0 em 20d — igual nos dois modos', () => {
  const expected = [
    [5, 29, 14.5],
    [10, 2, 1],
    [20, 0, 0],
  ] as const;
  for (const [maxDays, count, rate] of expected) {
    const lifecycle = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays });
    const firstPayout = run({ ...HORIZON, journeyMode: 'first_payout', maxDays });
    for (const s of [lifecycle, firstPayout]) {
      assert.equal(s.openAtHorizonCount, count, `${maxDays}d`);
      assert.equal(s.openAtHorizonRatePct, rate, `${maxDays}d`);
      assert.equal(s.openFundedAtHorizonCount, count, `${maxDays}d: todas já na funded`);
    }
    // Em 5d as 29 contas abertas têm ~$50.500 de equity de trading, e o caixa é zero.
    if (maxDays === 5) {
      assert.equal(lifecycle.avgOpenAccountTradingEquityUsd, 50_500);
      assert.equal(lifecycle.expectedNetUsd, 0);
      assert.equal(lifecycle.payoutSuccessRatePct, 0);
    }
    // Em 20d a única saída é o drawdown; a zero contagem, o equity médio é 0 (e não "desconhecido").
    if (maxDays === 20) {
      assert.equal(lifecycle.avgOpenAccountTradingEquityUsd, 0);
      assert.equal(lifecycle.stopOutRatePct, 100);
    }
  }
});

// ---------------------------------------------------------------------------
// T3 · caixa realizado × equity da conta aberta
// ---------------------------------------------------------------------------

test('R3.9/T3 · conta aberta com $50,5k de equity não vira caixa: realizado fica em $0', () => {
  const s = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays: 5 });
  assert.equal(s.openAtHorizonCount, 29);
  assert.equal(s.avgOpenAccountTradingEquityUsd, 50_500);
  // Se o equity fosse somado (mesmo com desconto), o caixa deixaria de ser zero.
  assert.equal(s.expectedNetUsd, 0);
  assert.equal(s.avgAssumedPaidNetPayoutUsd, 0);
  assert.equal(s.avgGrossAccountDebitUsd, 0);
  // A grandeza "equity de trading" existe, é informativa e está fora do caixa.
  assert.ok(s.avgEndingTradingEquityUsd > 48_000, 'equity médio final segue publicado à parte');
  assert.notEqual(s.avgEndingTradingEquityUsd, s.expectedNetUsd);
});

test('R3.9/T4 · com saque e conta aberta ao mesmo tempo, o caixa é só o recebido', () => {
  const s = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays: 20 });
  assert.equal(s.openAtHorizonCount, 146);
  assert.equal(s.openAtHorizonRatePct, 73);
  assert.equal(s.payoutSuccessRatePct, 27);
  assert.equal(s.avgOpenAccountTradingEquityUsd, 53_170.68);
  // Taxa de avaliação e custo de execução são zero nesta fixture: caixa = líquido recebido.
  assert.equal(s.expectedNetUsd, s.avgAssumedPaidNetPayoutUsd);
  assert.equal(s.expectedNetUsd, 1_666.67);
  // 146 contas × $53,17k de equity NÃO entram nos $1.666,67.
  assert.ok((s.openAtHorizonCount! * s.avgOpenAccountTradingEquityUsd!) / s.numRuns > 30_000);
});

// ---------------------------------------------------------------------------
// T5 · paridade com o baseline pré-R3.9
// ---------------------------------------------------------------------------

test('R3.9/T5 · nenhum número de trading/saque mudou (tabela pinada contra f88920a)', () => {
  // [fixture, modo, maxDays, expected, mediana, payout%, stop%, evalPass%, avgEnding, avgPaid, incomplete, completed]
  const baseline: Array<[string, string, number, number, number, number, number, number, number, number, number, number]> = [
    ['horizonte', 'lifecycle', 5, 0, 0, 0, 85.5, 100, 48895.5, 0, 0, 29],
    ['horizonte', 'lifecycle', 10, 0, 0, 0, 99, 100, 48717, 0, 0, 2],
    ['horizonte', 'lifecycle', 20, 6.3, 0, 0.5, 100, 100, 48696.5, 6.3, 0, 0],
    ['horizonte', 'lifecycle', 30, 6.3, 0, 0.5, 100, 100, 48696.5, 6.3, 0, 0],
    ['horizonte', 'first_payout', 5, 0, 0, 0, 85.5, 100, 48895.5, 0, 29, 0],
    ['horizonte', 'first_payout', 10, 0, 0, 0, 99, 100, 48717, 0, 2, 0],
    ['horizonte', 'first_payout', 20, 6.3, 0, 0.5, 99.5, 100, 48702.5, 6.3, 0, 0],
    ['horizonte', 'first_payout', 30, 6.3, 0, 0.5, 99.5, 100, 48702.5, 6.3, 0, 0],
    ['payout', 'lifecycle', 5, 0, 0, 0, 0, 100, 51049, 0, 0, 200],
    ['payout', 'lifecycle', 10, 0, 0, 0, 0, 100, 52151.15, 0, 0, 200],
    ['payout', 'lifecycle', 20, 1666.67, 0, 27, 27, 100, 52314.6, 1666.67, 0, 146],
    ['payout', 'lifecycle', 30, 4385.16, 4626, 94.5, 64, 100, 50351.45, 4385.16, 0, 72],
    ['payout', 'first_payout', 5, 0, 0, 0, 0, 100, 51049, 0, 200, 0],
    ['payout', 'first_payout', 10, 0, 0, 0, 0, 100, 52151.15, 0, 200, 0],
    ['payout', 'first_payout', 20, 1666.67, 0, 27, 0, 100, 52314.6, 1666.67, 146, 0],
    ['payout', 'first_payout', 30, 4387.82, 4554, 93, 0, 100, 50007.1, 4387.82, 14, 0],
  ];
  for (const row of baseline) {
    const [fixture, journeyMode, maxDays, ...values] = row;
    const s = run({ ...(fixture === 'horizonte' ? HORIZON : PAYOUT), journeyMode, maxDays });
    assert.deepEqual(
      [
        s.expectedNetUsd,
        s.medianNetUsd,
        s.payoutSuccessRatePct,
        s.stopOutRatePct,
        s.evalPassRatePct,
        s.avgEndingTradingEquityUsd,
        s.avgAssumedPaidNetPayoutUsd,
        s.incompleteCount,
        s.completedAtHorizonCount,
      ],
      values,
      `${fixture}/${journeyMode}/${maxDays}d`
    );
  }
});

// ---------------------------------------------------------------------------
// T6 · valor terminal permanece zero e não pode ser ligado
// ---------------------------------------------------------------------------

test('R3.9/T6 · valor terminal zero por construção, sem modelo opcional ativo', () => {
  const reference = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays: 20 });
  // Uma opção inventada de valuation não é reconhecida por ninguém: o resultado é idêntico.
  const withUnknownOption = run({
    ...PAYOUT,
    journeyMode: 'lifecycle',
    maxDays: 20,
    terminalValuationModel: 'liquidation_at_last_equity',
    liquidationDiscountPct: 0,
  } as unknown as Record<string, unknown>);
  assert.deepEqual(withUnknownOption, reference);
  assert.equal(withUnknownOption.terminalAccountValueUsd, 0);

  // Nenhuma outra fórmula plausível aparece: zero é literalmente zero, não 1 centavo.
  for (const maxDays of [5, 10, 20, 30]) {
    const s = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays });
    assert.equal(s.terminalAccountValueUsd, 0, `${maxDays}d`);
    assert.equal(s.terminalValueAssumption, 'none_zero_by_construction', `${maxDays}d`);
  }
  const kpi = buildMonteCarloKpiDisplay(reference);
  assert.match(kpi.horizonValuationDisclosure, /nenhum modelo de liquidação, venda ou continuação é inventado/);
});

// ---------------------------------------------------------------------------
// T7 · reprodutibilidade
// ---------------------------------------------------------------------------

test('R3.9/T7 · mesma seed, mesmos contadores; outra seed, outra contagem', () => {
  const a = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays: 5 });
  const b = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays: 5 });
  assert.deepEqual(b, a);
  assert.equal(a.openAtHorizonCount, 29);
  const other = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays: 5, seed: 8 });
  assert.equal(other.openAtHorizonCount, 30);
  assert.equal(other.openAtHorizonRatePct, 15);
  assert.notEqual(other.avgOpenAccountTradingEquityUsd, undefined);
});

// ---------------------------------------------------------------------------
// T8 · rótulos: caixa REALIZADO e "não registrado" no legado
// ---------------------------------------------------------------------------

test('R3.9/T8 · UI diz "caixa REALIZADO até o horizonte" e nunca omite a conta aberta', () => {
  const s = run({ ...HORIZON, journeyMode: 'lifecycle', maxDays: 5 });
  const kpi = buildMonteCarloKpiDisplay(s);
  assert.match(kpi.horizonValuationDisclosure, /Caixa REALIZADO até o horizonte \(5d\)/);
  assert.match(kpi.horizonValuationDisclosure, /29 de 200 runs \(14\.5%\)/);
  assert.match(kpi.horizonValuationDisclosure, /terminaram com a CONTA ABERTA/);
  assert.match(kpi.horizonValuationDisclosure, /informativo, NÃO é caixa/);
  assert.match(kpi.horizonValuationDisclosure, /Valor terminal atribuído a cada conta aberta/);

  const legacy = buildMonteCarloKpiDisplay(asLegacy(s));
  assert.match(legacy.horizonValuationDisclosure, /não registrado/);
  assert.doesNotMatch(legacy.horizonValuationDisclosure, /de 200 runs/);
});

test('R3.9/T9 · relatório estatístico: linha própria com IC exato e média renomeada', () => {
  const s = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays: 20 });
  const report = rowsOf(s);
  const row = report.find((r) => r.id === 'open_at_horizon');
  assert.ok(row, 'linha de contas abertas ausente');
  assert.equal(row.successes, 146);
  assert.equal(row.n, 200);
  assert.equal(row.interval?.method, 'clopper_pearson');
  assert.match(row.label, /ABERTAS no horizonte \(valor terminal zero\)/);
  assert.match(row.estimand, /P\(run termina com a conta aberta\)/);
  const mean = report.find((r) => r.id === 'mean_net_cash');
  assert.equal(mean?.label, 'Caixa líquido REALIZADO até o horizonte (média)');

  // Legado: sem contagem não se inventa linha nem se renomeia a média.
  const legacyReport = rowsOf(asLegacy(s));
  assert.equal(legacyReport.find((r) => r.id === 'open_at_horizon'), undefined);
  assert.equal(legacyReport.find((r) => r.id === 'mean_net_cash')?.label, 'Caixa líquido consolidado por jornada (média)');
});

test('R3.9/T10 · tela Monte Carlo mostra a fronteira do horizonte ao lado do headline', () => {
  const html = renderToStaticMarkup(
    <MonteCarloModule
      firm={firm}
      arbitrageInputs={arbitrage}
      hedgeFactor={hedgeFactor}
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
  const start = html.indexOf('data-testid="mc-horizon-valuation"');
  assert.ok(start >= 0, 'bloco de valuation do horizonte ausente');
  const block = html.slice(start, html.indexOf('data-testid="mc-uncertainty"', start));
  assert.match(block, /Caixa REALIZADO até o horizonte/);
  assert.match(block, /Valor terminal atribuído a cada conta aberta/);
  assert.match(block, /NÃO é caixa/);
});

// ---------------------------------------------------------------------------
// T11 · resultado salvo: campos novos gravados, antigos sem invenção
// ---------------------------------------------------------------------------

test('R3.9/T11 · keyOutputs: novos campos gravados só quando existem; legado não ganha valor', () => {
  const s = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays: 20 });
  const keyOutputs = buildKeyOutputs(s);
  assert.equal(keyOutputs.openAtHorizonCount, 146);
  assert.equal(keyOutputs.openAtHorizonRatePct, 73);
  assert.equal(keyOutputs.avgOpenAccountTradingEquityUsd, 53_170.68);
  assert.equal(keyOutputs.terminalAccountValueUsd, 0);
  // O caixa salvo continua sendo o realizado, sem o equity das contas abertas.
  assert.equal(keyOutputs.expectedNetUsd, 1_666.67);

  const legacy = buildKeyOutputs(asLegacy(s));
  for (const key of ['openAtHorizonCount', 'openAtHorizonRatePct', 'avgOpenAccountTradingEquityUsd', 'terminalAccountValueUsd']) {
    assert.equal(Object.prototype.hasOwnProperty.call(legacy, key), false, `${key} inventado no legado`);
  }
  assert.equal(legacy.expectedNetUsd, 1_666.67);
});

test('R3.9/T12 · PropFirms: "abertas no horizonte … valor terminal $0" e "não registrado" no antigo', () => {
  const s = run({ ...PAYOUT, journeyMode: 'lifecycle', maxDays: 20 });
  const base: SavedSimulation = {
    id: 'sim-r39',
    createdAt: '2026-12-27T00:00:00.000Z',
    firmName: firm.name,
    firmModel: firm.model,
    arbitrageInputs: arbitrage,
    hedgeFactor,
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
        firms={[firm]}
        selectedFirmId={firm.id}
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
  const savedNow = screen([
    { ...base, keyOutputs: buildKeyOutputs(s) as unknown as Record<string, number> },
  ]);
  assert.match(savedNow, /abertas no horizonte: 146 \(73\.0%\) · valor terminal \$0,00/);
  const savedOld = screen([base]);
  assert.match(savedOld, /abertas no horizonte: não registrado/);
});
