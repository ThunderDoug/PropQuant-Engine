/**
 * R6 · Workstream D — paridade de custo de execução entre modos.
 * Categorias: paridade MC↔daily, sem dupla contagem, gate idêntico
 * (hedge ativo && !fee_only), exposição de hedge constante, bandas R4/R5.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import { runDailySimulation } from '../src/utils/quant/daily';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import type { ArbitrageInputs, DailyTradeEntry, PropFirmPreset } from '../src/types/quant';

const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;

const baseArb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 98,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

function runMc(opts: Record<string, unknown>, arb: ArbitrageInputs = baseArb, seed = 424242, numRuns = 500) {
  const F = calculateArbitrage(arb).hedgeFactor;
  return runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
    numRuns,
    journeyMode: 'lifecycle',
    seed,
    ...opts,
  } as never);
}

function dailyEntries(count: number): DailyTradeEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `d${i + 1}`,
    mesaPnlUsd: 10, // dias pequenos positivos → sem breach, sem advance rápido
    intradayPeakOffsetUsd: 0,
  }));
}

function runDaily(
  cost: number,
  opts?: { hedgeDuringFunded?: boolean; arb?: ArbitrageInputs; protectDoubleLoss?: boolean; entries?: DailyTradeEntry[] },
) {
  const arb = opts?.arb ?? baseArb;
  const F = calculateArbitrage(arb).hedgeFactor;
  return runDailySimulation(
    opts?.entries ?? dailyEntries(5),
    firm as PropFirmPreset,
    arb,
    F,
    opts?.hedgeDuringFunded ?? true,
    undefined,
    opts?.protectDoubleLoss ?? false, // F fixo por padrão p/ reconciliação exata
    false,
    cost,
  );
}

describe('R6 · Paridade de custo de execução (Workstream D)', () => {
  it('T1 · bandas R4/R5 preservadas: 0/2/15/30 — E monótono e eventos idênticos', () => {
    const results = [0, 2, 15, 30].map((c) => runMc({ executionCostPerDayUsd: c }));
    const E = results.map((r) => r.expectedNetUsd);
    assert.ok(E[1]! < E[0]!, 'custo 2 piora E vs 0');
    assert.ok(E[2]! < E[1]!, 'custo 15 piora E vs 2');
    assert.ok(E[3]! < E[2]!, 'custo 30 piora E vs 15');
    for (const r of results) {
      assert.equal(r.payoutSuccessRatePct, results[0]!.payoutSuccessRatePct, 'payout inalterado pelo custo');
      assert.equal(r.stopOutRatePct, results[0]!.stopOutRatePct, 'breach inalterado pelo custo');
      assert.equal(r.negativeOutcomeRatePct, results[0]!.negativeOutcomeRatePct, 'P(perda) inalterada');
      assert.equal(r.executionCostPerDayUsd, [0, 2, 15, 30][results.indexOf(r)], 'custo ecoado no summary');
    }
    // reconciliação: ΔE ≈ −custo × dias (caminhos idênticos ⇒ horizonte idêntico)
    const d15 = E[0]! - E[2]!;
    const expected = 15 * results[0]!.avgDaysToFinish;
    assert.ok(Math.abs(d15 - expected) < 5, `ΔE=${d15.toFixed(2)} vs 15×${results[0]!.avgDaysToFinish}=${expected}`);
  });

  it('T2 · fee_only inerte; gate idêntico ao MC no módulo daily (sem dupla contagem)', () => {
    // MC: fee_only não pode ser cobrado
    const feeOnlyArb: ArbitrageInputs = { ...baseArb, hedgeFactorMode: 'fee_only' };
    const fo0 = runMc({ executionCostPerDayUsd: 0 }, feeOnlyArb);
    const fo15 = runMc({ executionCostPerDayUsd: 15 }, feeOnlyArb);
    assert.equal(fo15.expectedNetUsd, fo0.expectedNetUsd, 'fee_only: custo diário inerte (gate !isFeeOnly)');

    // daily: include_dd cobra; fee_only não cobra; total = 15 × dias elegíveis
    const inc15 = runDaily(15);
    const inc0 = runDaily(0);
    const fee15 = runDaily(15, { arb: feeOnlyArb });
    assert.equal(inc0.executionCostTotalUsd, 0, 'custo 0 → total 0');
    assert.ok((inc15.executionCostTotalUsd ?? 0) > 0, 'include_dd cobra custo');
    assert.equal(fee15.executionCostTotalUsd, 0, 'fee_only não cobra');
    // sem dupla contagem: total é múltiplo EXATO de 15 e ≤ nº de passos
    const total = inc15.executionCostTotalUsd ?? 0;
    assert.equal(total % 15, 0, 'total múltiplo do custo diário (cobrança única)');
    assert.ok(total / 15 <= inc15.steps.length, 'nunca cobra mais de 1× por dia');
    // reconciliação exata: ΔfinalNet = −total (payouts/fees idênticos)
    assert.equal(
      Number((inc0.finalNetOutcomeUsd - inc15.finalNetOutcomeUsd).toFixed(2)),
      Number(total.toFixed(2)),
      'Δ líquido final = custo total (uma única vez)',
    );
    // Δ brokerCum = −total (custo sai do hedge)
    assert.equal(
      Number((inc0.brokerCumulativePnlUsd - inc15.brokerCumulativePnlUsd).toFixed(2)),
      Number(total.toFixed(2)),
    );
  });

  it('T3 · exposição de hedge: MC inalterado pelo custo; daily com F fixo idêntico', () => {
    // daily com protectDoubleLoss=false (F fixo): exposição passo a passo idêntica
    const c0 = runDaily(0, { protectDoubleLoss: false });
    const c30 = runDaily(30, { protectDoubleLoss: false });
    assert.equal(c0.steps.length, c30.steps.length, 'mesmos passos (caminho não muda)');
    c0.steps.forEach((step, i) => {
      assert.equal(step.appliedHedgeFactor, c30.steps[i]!.appliedHedgeFactor, 'F idêntico (custo não re-alavanca)');
      assert.equal(step.brokerDailyPnlUsd, c30.steps[i]!.brokerDailyPnlUsd, 'P&L diário do hedge idêntico');
    });
    // MC: payout/breach idênticos entre custos (T1) + outlay cresce visivelmente
    const m0 = runMc({ executionCostPerDayUsd: 0 });
    const m15 = runMc({ executionCostPerDayUsd: 15 });
    assert.ok(
      m15.avgMaxBrokerOutlayUsd > m0.avgMaxBrokerOutlayUsd,
      `outlay adicional visível: ${m0.avgMaxBrokerOutlayUsd} → ${m15.avgMaxBrokerOutlayUsd}`,
    );
    assert.ok(m15.p95MaxBrokerOutlayUsd >= m0.p95MaxBrokerOutlayUsd);
    assert.equal(m15.payoutSuccessRatePct, m0.payoutSuccessRatePct, 'MC: exposição/payout independentes do custo');
    assert.equal(m15.stopOutRatePct, m0.stopOutRatePct);
  });

  it('T6 · PARIDADE pós-fix (R7): F do daily invariante ao custo e Δliquido = −custo total', () => {
    // R7 · justificação da mudança de contrato (ver r7-mc-daily-reconciliation.md):
    // o daily usava brokerCum BRUTO em neededBrokerGain — re-alavancava perdas
    // prévias do hedge e fazia F(custo>0) > F(custo=0) (divergência com o MC,
    // fixada aqui no R6). O clamp honesto do R1 §5 (max(brokerCum,0)) foi
    // aplicado ao daily: o F diário passa a ser INVARIANTE ao custo de execução
    // (feesPaid não inclui custo de execução) e o efeito do custo aparece
    // exatamente na identidade de caixa.
    const pd0 = runDaily(0, { protectDoubleLoss: true });
    const pd30 = runDaily(30, { protectDoubleLoss: true });
    assert.equal(pd0.steps.length, pd30.steps.length, 'mesmos passos (caminho não muda)');
    // F idêntico passo a passo entre bandas de custo (sem re-leveraging)
    pd0.steps.forEach((step, i) => {
      assert.equal(
        step.appliedHedgeFactor,
        pd30.steps[i]!.appliedHedgeFactor,
        `dia ${i}: F(c0)=${step.appliedHedgeFactor} ≡ F(c30)=${pd30.steps[i]!.appliedHedgeFactor}`,
      );
    });
    // custo cobrado exatamente uma vez por dia elegível
    assert.equal(pd30.executionCostTotalUsd, 30 * pd30.steps.length, 'custo = 30 × dias elegíveis');
    assert.equal(pd0.executionCostTotalUsd, 0);
    // identidade de caixa: ΔfinalNet = −custo total (uma única vez)
    assert.equal(
      Number((pd0.finalNetOutcomeUsd - pd30.finalNetOutcomeUsd).toFixed(2)),
      Number((pd30.executionCostTotalUsd ?? 0).toFixed(2)),
      'Δ líquido final = custo total',
    );
    // ΔbrokerCum = −custo total (custo sai do livro do hedge)
    const last0 = pd0.steps[pd0.steps.length - 1]!;
    const last30 = pd30.steps[pd30.steps.length - 1]!;
    assert.equal(
      Number((last0.brokerCumulativePnlUsd - last30.brokerCumulativePnlUsd).toFixed(2)),
      Number((pd30.executionCostTotalUsd ?? 0).toFixed(2)),
    );
  });

  it('T4 · paridade entre jornadas MC: first_payout e lifecycle aplicam custo na mesma direção', () => {
    const life0 = runMc({ executionCostPerDayUsd: 0, journeyMode: 'lifecycle' });
    const life15 = runMc({ executionCostPerDayUsd: 15, journeyMode: 'lifecycle' });
    const fp0 = runMc({ executionCostPerDayUsd: 0, journeyMode: 'first_payout' });
    const fp15 = runMc({ executionCostPerDayUsd: 15, journeyMode: 'first_payout' });
    assert.ok(life15.expectedNetUsd < life0.expectedNetUsd);
    assert.ok(fp15.expectedNetUsd < fp0.expectedNetUsd);
    // first_payout é mais curto → Δ menor em módulo
    assert.ok(
      Math.abs(fp15.expectedNetUsd - fp0.expectedNetUsd) < Math.abs(life15.expectedNetUsd - life0.expectedNetUsd),
      'Δ(first_payout) < Δ(lifecycle) — dias cobrados proporcionais à jornada',
    );
    // per_run também
    const pr0 = runMc({ executionCostPerDayUsd: 0, runSeedStrategy: 'per_run' });
    const pr15 = runMc({ executionCostPerDayUsd: 15, runSeedStrategy: 'per_run' });
    assert.ok(pr15.expectedNetUsd < pr0.expectedNetUsd);
  });

  it('T5 · hedgeDuringFunded=false: custo só nos dias em que o hedge existe (gate espelhado)', () => {
    // com hedge desligado no funded, o custo é limitado aos dias de eval —
    // e no fee_only é zero. Aqui: include_dd com hedge off deve cobrar menos
    // (ou igual, se a jornada toda é eval) do que hedge on nos mesmos caminhos.
    const on = runDaily(15, { hedgeDuringFunded: true });
    const off = runDaily(15, { hedgeDuringFunded: false });
    // fixture de 5 dias positivos pequenos permanece em eval → ambos cobram 5×15
    // (paridade: gate usa isHedgeActiveToday idêntico ao MC)
    assert.equal(on.executionCostTotalUsd, off.executionCostTotalUsd, 'mesmos dias de eval → mesmo total');
    assert.equal(on.executionCostTotalUsd, 75, '5 dias × $15 (cobrança única por dia elegível)');
  });
});
