/**
 * R3.6 · Contabilidade do encerramento causado pelo saque.
 *
 * DEFEITO (baseline b33960b5): quando o débito do próprio saque levava a conta
 * ao piso, o run era encerrado como `post_payout_drawdown_breached` e o líquido
 * final cobrava o drawdown **como se fosse um stop de trading**. No caminho
 * reproduzido (+4.510,80 recebidos, −5.012,00 de hedge espelho, −5.000,00 de
 * "drawdown") o run fechava em **−5.501,20**, enquanto os MESMOS eventos em
 * `first_payout` davam **−501,20**. A perda de trading não existiu: o buffer da
 * conta foi RETIRADO pelo saque, não perdido no mercado.
 *
 * IDENTIDADE ÚNICA (`src/utils/quant/cashIdentity.ts`):
 *   caixa = recebimentos líquidos + reembolso de taxa − taxas pagas
 *           + P&L do hedge espelho − perda de trading cobrada no encerramento
 * e a perda de trading só é cobrada quando o MERCADO consumiu o buffer
 * (stop de trading em modo `include_dd`). Encerrar não tem P&L próprio:
 *   caixa(saque que encerra) = caixa(saque que não encerra) = caixa do 1º payout.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';
import { runMonteCarloSimulation, type MonteCarloOptions } from '../src/utils/quant/monteCarlo.ts';
import { runDailySimulation } from '../src/utils/quant/daily.ts';
import {
  chargedTradingLossUsd,
  consolidatedNetCashUsd,
  PAYOUT_INDUCED_CLOSURE_REASON,
} from '../src/utils/quant/cashIdentity.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const FTMO = 'ftmo-1step-50k-cfd';
const cents = (value: number) => Math.round(value * 100) / 100;

/** O preset da r9 já na conta funded (o mesmo fixture do fechamento pós-saque). */
function funded(id: string, drawdownUsd?: number): PropFirmPreset {
  const preset = withR9FundedRules(BASE_CATALOG.find((f) => f.id === id)!);
  preset.evaluationType = 'Instant';
  if (drawdownUsd !== undefined) preset.fundedRules.maxDrawdown.amountUsd.value = drawdownUsd;
  return preset;
}

const arbitrage = (firm: PropFirmPreset, over: Partial<ArbitrageInputs> = {}): ArbitrageInputs => ({
  hedgeFactorMode: 'include_dd',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value ?? 80,
  refundOnFirstPayout: false,
  ...over,
});

const MC: MonteCarloOptions = {
  numRuns: 100,
  seed: 7,
  runSeedStrategy: 'per_run',
  protectDoubleLoss: false,
  funded101Enabled: false,
  maxDays: 45,
  sizingMode: 'dd_max_meta_dias',
  minDaysDivisor: 14,
  winRatePct: 95,
  collectRunLedgers: true,
  collectRunNets: true,
};

/**
 * Runs cujos 14 primeiros dias são todos ganhos de `dailyWinUsd` — o saque cai
 * no 14º dia e leva a conta ao piso (ou fica US$ 2 acima dele).
 */
function fourteenWins(
  hedgeFactor: number,
  options: MonteCarloOptions = {},
  inputs: Partial<ArbitrageInputs> = {},
  dailyWinUsd = 358,
  drawdownUsd?: number,
) {
  const firm = funded(FTMO, drawdownUsd);
  const summary = runMonteCarloSimulation(
    firm,
    arbitrage(firm, { payoutGrossProfitUsd: dailyWinUsd * 14, ...inputs }),
    hedgeFactor,
    { ...MC, ...options },
  );
  const runs = summary.runLedgers!
    .map((ledger, index) => ({ ledger, netUsd: summary.runNets![index]! }))
    .filter(({ ledger }) =>
      ledger.dailyPnlUsd.length >= 14 && ledger.dailyPnlUsd.slice(0, 14).every((pnl) => pnl === dailyWinUsd),
    );
  assert.ok(runs.length > 30, `${runs.length} runs com 14 ganhos`);
  return { runs, summary, firm };
}

// ---------------------------------------------------------------------------
// 1. A identidade, isolada
// ---------------------------------------------------------------------------

test('R3.6-1 · identidade: o caminho reportado e a invariância do encerramento', () => {
  const path = {
    netPayoutReceiptsUsd: 4510.8,
    feeRefundUsd: 0,
    feesPaidUsd: 0,
    hedgeMirrorPnlUsd: -5012,
  };

  // Defeito do baseline: cobrar o drawdown no encerramento pelo saque.
  assert.equal(
    consolidatedNetCashUsd({ ...path, tradingLossChargeUsd: 5000 }),
    -5501.2,
    'o número reportado pela auditoria (−$5.501,20) é exatamente a cobrança indevida',
  );
  // Correção: o encerramento não tem P&L próprio.
  assert.equal(consolidatedNetCashUsd({ ...path, tradingLossChargeUsd: 0 }), -501.2);

  // Hedge com sinal positivo e reembolso de taxa entram cada um uma vez.
  assert.equal(
    consolidatedNetCashUsd({
      netPayoutReceiptsUsd: 4510.8,
      feeRefundUsd: 98,
      feesPaidUsd: 500,
      hedgeMirrorPnlUsd: 1200,
      tradingLossChargeUsd: 0,
    }),
    5308.8,
  );

  // A cobrança só existe em stop por perda de TRADING e fora do modo fee_only.
  const charge = (over: Partial<Parameters<typeof chargedTradingLossUsd>[0]>) =>
    chargedTradingLossUsd({ isStop: true, payoutInducedClosure: false, feeOnlyHedge: false, drawdownLimitUsd: 5000, ...over });
  assert.equal(charge({}), 5000, 'stop de trading paga o drawdown');
  assert.equal(charge({ isStop: false }), 0, 'run em andamento não paga');
  assert.equal(charge({ payoutInducedClosure: true }), 0, 'encerramento pelo saque não é perda de trading');
  assert.equal(charge({ feeOnlyHedge: true }), 0, 'hedge fee_only não segura a perda da mesa');
  assert.equal(PAYOUT_INDUCED_CLOSURE_REASON, 'post_payout_drawdown_breached');
});

// ---------------------------------------------------------------------------
// 2. Fixture determinística do caminho reportado
// ---------------------------------------------------------------------------

test('R3.6-2 · caminho reportado: −$5.501,20 → −$501,20, com reconciliação linha a linha', () => {
  const { runs, summary } = fourteenWins(1);

  for (const { ledger, netUsd } of runs) {
    // O ledger do caminho: um receipt de 5.012 bruto / 4.510,80 líquido no dia 14,
    // equity parada no piso e nenhum dia depois.
    assert.deepEqual(
      {
        status: ledger.status,
        terminalReason: ledger.terminalReason,
        days: ledger.dailyPnlUsd.length,
        payouts: ledger.payouts,
        endingTradingEquityUsd: cents(ledger.endingTradingEquityUsd),
      },
      {
        status: 'Reprovado (Stop)',
        terminalReason: PAYOUT_INDUCED_CLOSURE_REASON,
        days: 14,
        payouts: [{ day: 14, grossAccountDebitUsd: 5012, netReceiptUsd: 4510.8 }],
        endingTradingEquityUsd: 50_000,
      },
    );

    // Hedge espelho: −F × Σ P&L da mesa, F = 1 (14 × 358 = 5.012).
    const hedge = -ledger.dailyPnlUsd.reduce((acc, pnl) => acc + pnl, 0);
    assert.equal(hedge, -5012);

    // Reconciliação: recebimentos + hedge − taxas − perda de trading cobrada.
    assert.equal(
      consolidatedNetCashUsd({
        netPayoutReceiptsUsd: 4510.8,
        feeRefundUsd: 0,
        feesPaidUsd: 0,
        hedgeMirrorPnlUsd: hedge,
        tradingLossChargeUsd: 0,
      }),
      netUsd,
    );
    assert.equal(netUsd, -501.2);
    // O valor do baseline só reaparece se alguém cobrar 5.000 que não existiram.
    assert.equal(
      consolidatedNetCashUsd({
        netPayoutReceiptsUsd: 4510.8,
        feeRefundUsd: 0,
        feesPaidUsd: 0,
        hedgeMirrorPnlUsd: hedge,
        tradingLossChargeUsd: 5000,
      }),
      -5501.2,
    );
  }

  // Nada foi omitido nem duplicado: o líquido do 1º saque é o líquido final,
  // e o agregado reconcilia com os runs individuais.
  assert.equal(summary.avgNetAtFirstPayoutUsd, -501.2);
  assert.equal(summary.avgPayoutNetUsd, -501.2);
  const nets = summary.runNets!;
  assert.equal(summary.expectedNetUsd, cents(nets.reduce((a, b) => a + b, 0) / nets.length));
  assert.ok(summary.closedByPayoutCount > 0, 'o cenário precisa de encerramentos pelo saque');
  // Em lifecycle o receipt é um evento: os 55 encerrados pelo saque têm 1 payout cada.
  assert.equal(summary.payoutCount, runs.length);
});

test('R3.6-3 · o saque não aumenta o equity de trading e só o líquido entra no caixa', () => {
  const { runs } = fourteenWins(1);
  for (const { ledger } of runs) {
    // Equity: 50.000 + 14×358 = 55.012; o débito BRUTO de 5.012 a leva ao piso.
    const equityBeforePayout = 55_012;
    assert.equal(equityBeforePayout - ledger.payouts[0]!.grossAccountDebitUsd, ledger.endingTradingEquityUsd);
    // Se o recebimento LÍQUIDO tivesse entrado no equity, o run não teria fechado.
    assert.ok(ledger.endingTradingEquityUsd <= 50_012, 'piso pós-saque');

    // Usar o bruto no caixa (erro de camada) dá outro número: só o líquido vale.
    const withGross = consolidatedNetCashUsd({
      netPayoutReceiptsUsd: 5012,
      feeRefundUsd: 0,
      feesPaidUsd: 0,
      hedgeMirrorPnlUsd: -5012,
      tradingLossChargeUsd: 0,
    });
    assert.equal(withGross, 0);
    assert.notEqual(withGross, -501.2);
  }
});

// ---------------------------------------------------------------------------
// 3. Stop de trading continua pagando o drawdown
// ---------------------------------------------------------------------------

test('R3.6-4 · stop de trading continua cobrando o drawdown; saque que encerra não cobra', () => {
  // O contraste usa o MESMO caminho em `include_dd` (cobra a perda da mesa) e em
  // `fee_only` (não cobra). A diferença é, por construção, a perda de trading.
  const tradingStop = fourteenWins(1, {}, {}, 350); // 3 saques e depois stop por drawdown
  const tradingStopFeeOnly = fourteenWins(1, {}, { hedgeFactorMode: 'fee_only' }, 350);
  assert.ok(tradingStop.runs.length > 0);
  let tradingStops = 0;
  for (let index = 0; index < tradingStop.runs.length; index++) {
    const a = tradingStop.runs[index]!;
    const b = tradingStopFeeOnly.runs[index]!;
    assert.deepEqual(a.ledger.dailyPnlUsd, b.ledger.dailyPnlUsd, 'mesmos caminhos');
    if (a.ledger.terminalReason === 'horizon_reached') {
      // Chegou ao horizonte sem stop: nenhuma perda de trading a cobrar.
      assert.equal(cents(b.netUsd - a.netUsd), 0);
      continue;
    }
    tradingStops += 1;
    assert.match(a.ledger.terminalReason ?? '', /breached/);
    assert.notEqual(a.ledger.terminalReason, PAYOUT_INDUCED_CLOSURE_REASON);
    assert.equal(cents(b.netUsd - a.netUsd), 5000, 'stop de trading paga exatamente o drawdown');
  }
  assert.ok(tradingStops > 0, 'o cenário precisa de stops de trading');

  // Encerramento pelo saque: a mesma comparação dá ZERO — não há perda a cobrar.
  const closure = fourteenWins(1);
  const closureFeeOnly = fourteenWins(1, {}, { hedgeFactorMode: 'fee_only' });
  for (let index = 0; index < closure.runs.length; index++) {
    const a = closure.runs[index]!;
    assert.equal(a.ledger.terminalReason, PAYOUT_INDUCED_CLOSURE_REASON);
    assert.equal(cents(closureFeeOnly.runs[index]!.netUsd - a.netUsd), 0);
  }
});

// ---------------------------------------------------------------------------
// 4. Saque sem encerramento
// ---------------------------------------------------------------------------

test('R3.6-5 · saque que NÃO encerra: nenhuma cobrança no dia do receipt', () => {
  // Retira 4.998 e sobra folga de US$ 2 acima do piso: a conta continua.
  const { runs, summary } = fourteenWins(1, {}, {}, 357);
  for (const { ledger } of runs) {
    assert.equal(ledger.payouts[0]!.grossAccountDebitUsd, 4998);
    assert.equal(ledger.payouts[0]!.netReceiptUsd, 4498.2);
    assert.ok(ledger.dailyPnlUsd.length > 14, 'a conta segue operando');
    assert.notEqual(ledger.terminalReason, PAYOUT_INDUCED_CLOSURE_REASON);
  }
  assert.equal(summary.closedByPayoutCount, 0);
});

// ---------------------------------------------------------------------------
// 5. Hedge ligado/desligado, espelho positivo e negativo
// ---------------------------------------------------------------------------

test('R3.6-6 · hedge: o espelho entra com o próprio sinal e nunca inventa perda', () => {
  const hedged = fourteenWins(1).runs;
  const unhedged = fourteenWins(1, { hedgeDuringFunded: false }).runs;
  const flat = fourteenWins(0).runs;

  for (const { netUsd } of hedged) assert.equal(netUsd, -501.2); // espelho −5.012
  for (const { netUsd } of unhedged) assert.equal(netUsd, 4510.8); // sem espelho
  for (const { netUsd } of flat) assert.equal(netUsd, 4510.8); // F = 0

  // Espelho positivo (mesma identidade, sinal oposto): só o receipt + hedge.
  assert.equal(
    consolidatedNetCashUsd({
      netPayoutReceiptsUsd: 4510.8,
      feeRefundUsd: 0,
      feesPaidUsd: 0,
      hedgeMirrorPnlUsd: 5012,
      tradingLossChargeUsd: 0,
    }),
    9522.8,
  );
});

// ---------------------------------------------------------------------------
// 6. Equity acima, no piso e abaixo dele
// ---------------------------------------------------------------------------

test('R3.6-7 · piso: acima continua, no piso e abaixo encerram — todos sem cobrar drawdown', () => {
  // Saque de 4.900: com piso em 49.000,01 sobra US$ 0,01; em 49.000 ou menos
  // a conta fica no piso/abaixo dele e encerra.
  const above = fourteenWins(1, {}, {}, 350, 4900.01).runs;
  for (const { ledger } of above) assert.ok(ledger.dailyPnlUsd.length > 14, 'US$ 0,01 de folga mantém a conta viva');

  for (const drawdownUsd of [4900, 4899.99]) {
    const closed = fourteenWins(1, {}, {}, 350, drawdownUsd).runs;
    for (const { ledger, netUsd } of closed) {
      assert.equal(ledger.terminalReason, PAYOUT_INDUCED_CLOSURE_REASON);
      assert.equal(ledger.payouts[0]!.grossAccountDebitUsd, 4900);
      const hedge = -ledger.dailyPnlUsd.reduce((acc, pnl) => acc + pnl, 0);
      assert.equal(
        netUsd,
        consolidatedNetCashUsd({
          netPayoutReceiptsUsd: 4410,
          feeRefundUsd: 0,
          feesPaidUsd: 0,
          hedgeMirrorPnlUsd: hedge,
          tradingLossChargeUsd: 0,
        }),
      );
    }
  }
});

// ---------------------------------------------------------------------------
// 7. Paridade diário × lifecycle × first_payout
// ---------------------------------------------------------------------------

test('R3.6-8 · paridade: diário, lifecycle e first_payout dão o mesmo caixa para os mesmos eventos', () => {
  const { runs, firm } = fourteenWins(1);
  const { ledger } = runs[0]!;
  const entries = ledger.dailyPnlUsd.map((pnl, index) => ({
    id: `d${index + 1}`,
    mesaPnlUsd: pnl,
    intradayPeakOffsetUsd: 0,
  }));

  // Replay determinístico dos MESMOS dias no motor diário.
  const daily = runDailySimulation(entries, firm, arbitrage(firm, { payoutGrossProfitUsd: 5012 }), 1, true, undefined, false);
  assert.equal(daily.payoutsCount, 1);
  assert.equal(daily.payoutsGrossDebitedTotalUsd, 5012);
  assert.equal(daily.payoutsReceivedTotalUsd, 4510.8);
  assert.equal(daily.finalNetOutcomeUsd, -501.2, 'diário fecha no mesmo caixa');
  assert.equal(daily.finalNetOutcomeUsd, runs[0]!.netUsd, 'paridade MC × diário nos mesmos eventos');

  // O mesmo conjunto de eventos no modo 1º payout.
  const firstOnly = fourteenWins(1, { journeyMode: 'first_payout' });
  assert.equal(firstOnly.summary.expectedNetUsd, fourteensExpected(firstOnly.summary.runNets!));
  for (const run of firstOnly.runs) assert.equal(run.netUsd, -501.2, 'first_payout: mesmos eventos, mesmo caixa');

  // Stop de trading nos dois motores.
  // Stop de trading nos dois motores: o espelho executa no limite do dia
  // (US$ 1.500 de daily loss do preset), então +1.500 − 500 de taxa − 5.000
  // de drawdown = −4.000 nos dois.
  const losingEntries = [{ id: 'd1', mesaPnlUsd: -5000, intradayPeakOffsetUsd: 0 }];
  const dailyStop = runDailySimulation(losingEntries, firm, arbitrage(firm, { evaluationFeeUsd: 500 }), 1, true, undefined, false);
  assert.equal(dailyStop.status, 'Reprovado (Stop)');
  assert.equal(dailyStop.brokerCumulativePnlUsd, 1500);
  assert.equal(dailyStop.finalNetOutcomeUsd, -4000);
  assert.equal(
    dailyStop.finalNetOutcomeUsd,
    consolidatedNetCashUsd({
      netPayoutReceiptsUsd: 0,
      feeRefundUsd: 0,
      feesPaidUsd: dailyStop.feesPaidTotalUsd,
      hedgeMirrorPnlUsd: dailyStop.brokerCumulativePnlUsd,
      tradingLossChargeUsd: 5000,
    }),
  );
});

function fourteensExpected(nets: number[]): number {
  return cents(nets.reduce((a, b) => a + b, 0) / nets.length);
}
