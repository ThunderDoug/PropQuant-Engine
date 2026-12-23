/**
 * R7 (fecho) · getFundedContractMinDays — export público e semântica contratual.
 *
 * Regressão para o erro original de deploy:
 *   "The requested module '/src/utils/quantEngine.ts' does not provide an
 *    export named 'getFundedContractMinDays'"
 *
 * Cobre: (1) export nomeado no BARRIL público; (2) comportamento vs presets
 * representativos; (3) defaults seguros para campos ausentes; (4) meta
 * operacional só APERTA o piso contratual (nunca relaxa); (5) daily e MC
 * aplicam restrições equivalentes; (6) horizonte do MC não trunca cenários
 * válidos inesperadamente.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// (1) EXPORT PÚBLICO: importa do barril — o exato módulo/export que falhou no deploy
import { getFundedContractMinDays, evaluatePayoutEligibility } from '../src/utils/quantEngine';
import { getFundedContractMinDays as fromEligibilityModule } from '../src/utils/quant/eligibility';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { runDailySimulation } from '../src/utils/quant/daily';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import type { PropFirmPreset } from '../src/types/quant';

describe('R7 · getFundedContractMinDays — export público e piso contratual', () => {
  it('T1 · o barril quantEngine re-exporta a MESMA função do módulo eligibility', () => {
    assert.equal(typeof getFundedContractMinDays, 'function', 'export nomeado presente no barril');
    assert.equal(getFundedContractMinDays, fromEligibilityModule, 're-export aponta para a única implementação (sem duplicação)');
  });

  it('T2 · presets representativos: piso = max(1, minProfitableDays, payoutCycleDays) recomputado à mão', () => {
    // Dias corridos (Funding Pips): 14 → 10 pregões, 7 → 5.
    const cycleTradingDays = (firm: (typeof DEFAULT_PROP_FIRMS_2026)[number]) => {
      const days = firm.fundedRules.payoutCycleDays.value;
      return firm.fundedRules.payoutCycleUnit === 'calendar_days' ? ({ 14: 10, 7: 5 }[days!] ?? NaN) : days;
    };
    for (const firm of DEFAULT_PROP_FIRMS_2026) {
      const expected = Math.max(
        1,
        firm.fundedRules.minProfitableDays.value ?? 1,
        cycleTradingDays(firm) ?? 1,
      );
      const actual = getFundedContractMinDays(firm);
      assert.equal(actual, expected, `${firm.id}: ${actual} ≠ ${expected}`);
      assert.ok(Number.isInteger(actual) && actual >= 1, `${firm.id}: inteiro ≥ 1 (got ${actual})`);
      // o piso respeita AMBOS os campos contratuais
      if (firm.fundedRules.minProfitableDays.value !== null) {
        assert.ok(actual >= firm.fundedRules.minProfitableDays.value, `${firm.id}: ≥ minProfitableDays`);
      }
      const cycle = cycleTradingDays(firm);
      if (cycle !== null) {
        assert.ok(actual >= cycle, `${firm.id}: ≥ payoutCycleDays`);
      }
    }
    // pins de configurações representativas (ciclo domina, mínimo domina, empate)
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
    const mffu = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'mffu-rapid-intraday-50k')!;
    const ftmo = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'ftmo-std-25k')!;
    const apex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'apex-50k')!;
    assert.equal(getFundedContractMinDays(lucid), 5); // 5/5 empate
    assert.equal(getFundedContractMinDays(mffu), 5); // 1/5 → ciclo domina
    assert.equal(getFundedContractMinDays(ftmo), 14); // 4/14 → ciclo domina
    assert.equal(getFundedContractMinDays(apex), 8); // 8/8 empate
  });

  it('T3 · campos ausentes/null usam default seguro (1) — nunca NaN/0/negativo', () => {
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
    const broken = {
      ...lucid,
      fundedRules: {
        ...lucid.fundedRules,
        minProfitableDays: { ...lucid.fundedRules.minProfitableDays, value: null, status: 'missing' as const },
        payoutCycleDays: { ...lucid.fundedRules.payoutCycleDays, value: null, status: 'missing' as const },
      },
    } as PropFirmPreset;
    assert.equal(getFundedContractMinDays(broken), 1, 'null → 1');
    // só um dos campos ausente → o outro manda
    const onlyCycle = {
      ...lucid,
      fundedRules: {
        ...lucid.fundedRules,
        minProfitableDays: { ...lucid.fundedRules.minProfitableDays, value: null, status: 'missing' as const },
      },
    } as PropFirmPreset;
    assert.equal(getFundedContractMinDays(onlyCycle), lucid.fundedRules.payoutCycleDays.value);
  });

  it('T4 · elegibilidade 10:1: meta operacional só APERTA — nunca relaxa o piso; NaN ignorado', () => {
    const apex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'apex-50k')!;
    const floor = getFundedContractMinDays(apex); // 8
    assert.equal(floor, 8);
    const steps = (n: number) => Array.from({ length: n }, () => ({ netMesaPnlUsd: 450 }));
    const equity = 53600; // lucro $3.600 > buffer $2.600 (fixture do quantEngine)

    // baseline sem override → elegível
    const ctx = (minActiveDaysOverride: number) => ({
      brokerCumulativePnlUsd: 0,
      feesPaidCumulativeUsd: 0,
      feeRefundUsd: 0,
      minActiveDaysOverride,
    });
    const base = evaluatePayoutEligibility(equity, steps(8), apex);
    assert.equal(base.isEligible, true, base.blockedReasons.join(' | '));

    // override ≤ piso → nada muda (não pode relaxar nem "cavar" motivo novo)
    const atFloor = evaluatePayoutEligibility(equity, steps(8), apex, undefined, undefined, ctx(floor));
    assert.equal(atFloor.isEligible, true);
    assert.deepEqual(atFloor.blockedReasons, []);

    // override > piso com dias insuficientes → BLOQUEADO com motivo explícito
    const tooFew = evaluatePayoutEligibility(equity, steps(8), apex, undefined, undefined, ctx(floor + 3));
    assert.equal(tooFew.isEligible, false);
    assert.ok(
      tooFew.blockedReasons.some((r) => r.includes('Meta operacional') && r.includes('8/11')),
      tooFew.blockedReasons.join(' | '),
    );

    // override > piso com dias suficientes → elegível
    const enough = evaluatePayoutEligibility(equity, steps(floor + 3), apex, undefined, undefined, ctx(floor + 3));
    assert.equal(enough.isEligible, true, enough.blockedReasons.join(' | '));

    // override não-finito → ignorado (fail-safe, não bloqueia)
    const nan = evaluatePayoutEligibility(equity, steps(8), apex, undefined, undefined, ctx(Number.NaN));
    assert.equal(nan.isEligible, true);

    // override com valor ABAIXO do piso não reduz o mínimo contratual:
    // o check de ciclo (8 dias) continua valendo sozinho
    const belowFloor = evaluatePayoutEligibility(equity, steps(7), apex, undefined, undefined, ctx(3));
    assert.equal(belowFloor.isEligible, false, 'piso contratual de ciclo segue bloqueando com override baixo');
    assert.ok(belowFloor.blockedReasons.some((r) => r.includes('Ciclo mínimo')));
  });

  it('T5 · daily 10:1: target abaixo do piso = piso; target acima aperta (dias ativos ≠ dias lucrativos)', () => {
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
    const floor = getFundedContractMinDays(lucid); // 5
    assert.equal(floor, 5);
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
    const F = calculateArbitrage(arb as never).hedgeFactor;
    const run = (target: number) => {
      const entries = [
        { id: 'd1', mesaPnlUsd: 3000, intradayPeakOffsetUsd: 0 },
        ...Array.from({ length: 20 }, (_, i) => ({ id: `f${i + 1}`, mesaPnlUsd: 200, intradayPeakOffsetUsd: 0 })),
      ];
      return runDailySimulation(
        entries as never,
        lucid as never,
        arb as never,
        F,
        true,
        { enabled: true, activeDaysTarget: target, shortTargetUsd: 150, stopMaxUsd: 2000 },
        true,
        true,
      );
    };
    const firstPayoutDay = (sim: ReturnType<typeof run>) => {
      const p = sim.steps.find((s) => s.payoutNumber === 1);
      return p ? p.dayIndex + 1 : null;
    };

    const belowFloor = run(2); // target 2 < piso 5
    const atFloor = run(5);
    const aboveFloor = run(8);

    // target ABAIXO do piso não reduz o mínimo contratual — jornada idêntica ao piso
    assert.equal(firstPayoutDay(belowFloor), firstPayoutDay(atFloor), 'target< piso ≡ piso (nunca relaxa)');
    assert.equal(firstPayoutDay(atFloor), 7, 'fixture determinística: payout #1 no dia 7 (piso 5 + lag)');
    // target ACIMA do piso aperta: payout só depois dos 8 dias ativos funded
    const dayAbove = firstPayoutDay(aboveFloor);
    assert.ok(dayAbove !== null && dayAbove > 7, `target 8 deve atrasar o payout (got ${dayAbove})`);
    const fundedDaysAtPayout = dayAbove! - 1; // dia 1 = eval
    assert.ok(
      fundedDaysAtPayout >= 8,
      `dias ativos funded no payout (${fundedDaysAtPayout}) ≥ target explícito (8)`,
    );
    // dias LUCRATIVOS (qualificados) continuam sendo contados à parte — a meta
    // operacional não substitui o check de dias qualificados (ambos presentes)
    assert.equal(aboveFloor.payoutsCount < belowFloor.payoutsCount, true, 'meta maior ⇒ menos payouts na mesma janela');
  });

  it('T6 · MC: target explícito atrasa a jornada e o horizonte escalado não trunca (≤90d)', () => {
    const lucid = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex')!;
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
    const F = calculateArbitrage(arb as never).hedgeFactor;
    const base = { numRuns: 200, journeyMode: 'lifecycle' as const, seed: 424242 };
    const mDefault = runMonteCarloSimulation(lucid as never, arb as never, F, {
      ...base,
      executionCostPerDayUsd: 0,
    } as never);
    const mTarget30 = runMonteCarloSimulation(lucid as never, arb as never, F, {
      ...base,
      executionCostPerDayUsd: 0,
      fundedActiveDaysTarget: 30,
    } as never);

    // target explícito ≥ piso contratual atrasa a jornada (payouts não antes do dia 30)
    assert.ok(
      mTarget30.avgDaysToFinish > mDefault.avgDaysToFinish,
      `avgDays target30 (${mTarget30.avgDaysToFinish}) > default (${mDefault.avgDaysToFinish})`,
    );
    // horizonte default sem target explícito permanece 50 (sem mudança de contrato)
    assert.ok(mDefault.avgDaysToFinish <= 50, `default cabe no horizonte 50 (${mDefault.avgDaysToFinish})`);
    // target 30 ⇒ horizonte escalado max(50, 30*3)=90 — cenário não é truncado antes do piso
    assert.ok(
      mTarget30.avgDaysToFinish <= 90,
      `target30 cabe no horizonte escalado 90 (${mTarget30.avgDaysToFinish})`,
    );
    assert.ok(mTarget30.avgDaysToFinish >= 30, `piso de 30 dias visível na média (${mTarget30.avgDaysToFinish})`);
    // eventos permanecem definidos (nada de NaN/estado inválido)
    assert.ok(Number.isFinite(mTarget30.expectedNetUsd));
    assert.ok(mTarget30.payoutSuccessRatePct >= 0 && mTarget30.payoutSuccessRatePct <= 100);
  });
});
