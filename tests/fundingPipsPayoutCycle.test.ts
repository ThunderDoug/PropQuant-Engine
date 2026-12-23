/**
 * Reconciliação FP × Stage H · 3B — testes do modelo explícito de ciclos de
 * payout (fundingPipsPayoutCycles + utils/quant/payoutCycle).
 *
 * Exigências da missão (§8): ciclos independentes; consistência de 35% SÓ no On
 * Demand; entradas ausentes bloqueiam; identidade de caixa/fee-once preservada;
 * toda condição divulgada ou modelada ou registrada como não resolvida; nome
 * de ciclo nunca concede elegibilidade; pedido elegível consistente com o motor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FP_ON_DEMAND,
  FP_PRO_WEEKLY,
  FP_STD_BI_WEEKLY,
  FP_STD_WEEKLY,
  FUNDING_PIPS_PAYOUT_CYCLES,
} from '../src/data/fundingPipsPayoutCycles.ts';
import { evaluatePayoutCycle, type PayoutCycleInput } from '../src/utils/quant/payoutCycle.ts';
import { evaluatePayoutEligibility, getPayoutCycleTradingDays } from '../src/utils/quant/eligibility.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

function fp(id: string): PropFirmPreset {
  const preset = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(preset, `preset ${id} ausente`);
  return preset;
}

/** 7 dias × $500 (0.5% de 100K) = lucro líquido $3.500 — todos os dias qualificados. */
const INPUT_OK: PayoutCycleInput = {
  netProfitUsd: 3500,
  balanceUsd: 100000,
  fundedStepsNetUsd: [500, 500, 500, 500, 500, 500, 500],
  payoutsCount: 0,
  strikeWarnings: 0,
};

// ---------------------------------------------------------------------------
// Nome nunca concede elegibilidade + fail-closed
// ---------------------------------------------------------------------------

test('FundingPips runtime gate requires profile selection and preserves the ordinary payout gate', () => {
  const base = fp('funding-pips-std-100k');
  const steps = Array.from({ length: 10 }, () => ({ netMesaPnlUsd: 500 }));
  const missing = evaluatePayoutEligibility(base.accountSize + 5000, steps, { ...base, fundedRules: { ...base.fundedRules, payoutCycleProfileId: undefined } });
  assert.equal(missing.isEligible, false);
  assert.match(missing.blockedReasons.join(' '), /Explicit FundingPips payout-cycle profile/);
  const weekly = { ...base, fundedRules: { ...base.fundedRules, payoutCycleProfileId: 'fp-std-weekly' } };
  const weeklyResult = evaluatePayoutEligibility(base.accountSize + 5000, steps.slice(0, 5), weekly);
  assert.equal(weeklyResult.payoutCycleStatus, 'eligible');
  assert.equal(weeklyResult.profitSplitPct, 60);
  assert.equal(weeklyResult.isEligible, false, 'null/unverified FundingPips cap is unknown, never uncapped permission');
  assert.match(weeklyResult.blockedReasons.join(' '), /reward cap is unpublished\/unknown/);
  const cappedForTest = { ...weekly, fundedRules: { ...weekly.fundedRules, maxPayoutUsd: { ...weekly.fundedRules.maxPayoutUsd, value: 5000, status: 'verified' as const } } };
  assert.equal(evaluatePayoutEligibility(base.accountSize + 5000, steps.slice(0, 5), cappedForTest).payoutCycleStatus, 'eligible');
  assert.equal(evaluatePayoutEligibility(base.accountSize + 5000, steps.slice(0, 5), base).payoutCycleStatus, 'not_eligible');
  const ordinaryBlocked = evaluatePayoutEligibility(base.accountSize + 5000, steps.slice(0, 5), weekly, 80, 6000);
  assert.equal(ordinaryBlocked.isEligible, false, 'cycle cannot bypass ordinary target gate');
  assert.equal(evaluatePayoutEligibility(55000, steps.slice(0, 5), fp('topstep-50k')).payoutCycleStatus, 'not_applicable');
});

test('On Demand com histórico de strikes ausente bloqueia; seleção explícita zero é avaliável', () => {
  const { strikeWarnings: _known, ...missingStrikes } = INPUT_OK;
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, missingStrikes).status, 'blocked_contractual_input');
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, strikeWarnings: 0 }).status, 'eligible');
});

test('nome do ciclo não concede elegibilidade: On Demand com entradas faltantes BLOQUEIA', () => {
  const missing = evaluatePayoutCycle(FP_ON_DEMAND, {
    netProfitUsd: NaN,
    balanceUsd: 100000,
    fundedStepsNetUsd: [500],
    payoutsCount: 0,
  });
  assert.equal(missing.status, 'blocked_contractual_input');

  const noBalance = evaluatePayoutCycle(FP_ON_DEMAND, {
    netProfitUsd: 3500,
    balanceUsd: 0,
    fundedStepsNetUsd: [500],
    payoutsCount: 0,
  });
  assert.equal(noBalance.status, 'blocked_contractual_input');

  const badSteps = evaluatePayoutCycle(FP_ON_DEMAND, {
    netProfitUsd: 3500,
    balanceUsd: 100000,
    fundedStepsNetUsd: [500, Infinity],
    payoutsCount: 0,
  });
  assert.equal(badSteps.status, 'blocked_contractual_input');
});

test('Weekly 60% do Standard: 7 dias corridos (5 pregões), sem consistência', () => {
  const r = evaluatePayoutCycle(FP_STD_WEEKLY, INPUT_OK);
  assert.equal(r.status, 'eligible');
  assert.equal(r.maxRequestUsd, 2100); // 3.500 × 60%
  const early = evaluatePayoutCycle(FP_STD_WEEKLY, { ...INPUT_OK, fundedStepsNetUsd: [900, 900, 900, 800] });
  assert.equal(early.status, 'not_eligible');
});

// ---------------------------------------------------------------------------
// Condições do On Demand (O-5) — 7 dias qualificados + consistência 35%
// ---------------------------------------------------------------------------

test('On Demand: 7 dias qualificados ≥ 0.5% do balanço são exigidos (threshold = $500 em 100K)', () => {
  const sixDays: PayoutCycleInput = {
    ...INPUT_OK,
    fundedStepsNetUsd: [500, 500, 500, 500, 500, 400, 400], // só 5 dias ≥ 500
    netProfitUsd: 3100,
  };
  const r = evaluatePayoutCycle(FP_ON_DEMAND, sixDays);
  assert.equal(r.status, 'not_eligible');
  assert.match(r.reason, /5\/7/);
  assert.equal(r.qualifyingThresholdUsd, 500);

  // 7 dias, todos EXATAMENTE no threshold (>= conta como o motor)
  const sevenDays: PayoutCycleInput = {
    ...INPUT_OK,
    fundedStepsNetUsd: [500, 500, 500, 500, 500, 500, 500],
    netProfitUsd: 3500,
  };
  const ok = evaluatePayoutCycle(FP_ON_DEMAND, sevenDays);
  assert.equal(ok.status, 'eligible', 'dia exatamente no threshold qualifica (paridade motor: >=)');
  assert.equal(ok.qualifyingDaysObserved, 7);
});

test('On Demand: consistência 35% (best day / lucro líquido) — excedida bloqueia o pedido', () => {
  // melhor dia $2.000 / lucro $3.500 = 57.14% > 35%
  const hot: PayoutCycleInput = {
    ...INPUT_OK,
    fundedStepsNetUsd: [500, 500, 500, 500, 500, 500, 500],
    netProfitUsd: 3500,
  };
  // melhor dia aqui = 500 / 3500 = 14.3% → passa
  const calm = evaluatePayoutCycle(FP_ON_DEMAND, hot);
  assert.equal(calm.status, 'eligible');
  assert.ok((calm.consistencyRatioPct ?? 0) <= 35);

  const spike: PayoutCycleInput = {
    ...INPUT_OK,
    fundedStepsNetUsd: [2000, 500, 500, 500, 500, 500, 500], // melhor dia 2000
    netProfitUsd: 5000, // 40% > 35%
  };
  const r = evaluatePayoutCycle(FP_ON_DEMAND, spike);
  assert.equal(r.status, 'not_eligible');
  assert.match(r.reason, /consistência excedida/);
  assert.equal(r.consistencyRatioPct, 40);
});

// ---------------------------------------------------------------------------
// Escopo: 35% + 0.5% SÓ dentro do On Demand
// ---------------------------------------------------------------------------

test('On Demand pede o lucro todo: 35% é consistência, não teto do pedido', () => {
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, INPUT_OK).maxRequestUsd, 3500);
  assert.equal(evaluatePayoutCycle(FP_PRO_WEEKLY, INPUT_OK).maxRequestUsd, 2800);
  const bi = { ...INPUT_OK, fundedStepsNetUsd: Array(10).fill(350) };
  assert.equal(evaluatePayoutCycle(FP_STD_BI_WEEKLY, bi).maxRequestUsd, 2800);
});

test('On Demand: a consistência não reinicia no saque; os 7 dias reiniciam', () => {
  // Melhor dia de $2.000 num ciclo anterior pesa sobre o lucro total atual.
  const hot = { ...INPUT_OK, payoutsCount: 1, bestDayBeforeCycleUsd: 2000 };
  const r = evaluatePayoutCycle(FP_ON_DEMAND, hot);
  assert.equal(r.status, 'not_eligible');
  assert.match(r.reason, /consistência excedida/);
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, { ...hot, netProfitUsd: 5715 }).status, 'eligible');
});

test('On Demand após um saque: sem o melhor dia dos ciclos anteriores, bloqueia', () => {
  const after = { ...INPUT_OK, payoutsCount: 1 };
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, after).status, 'blocked_contractual_input');
  for (const bestDayBeforeCycleUsd of [NaN, -1, null as unknown as number]) {
    assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, { ...after, bestDayBeforeCycleUsd }).status, 'blocked_contractual_input');
  }
  assert.equal(evaluatePayoutCycle(FP_ON_DEMAND, { ...after, bestDayBeforeCycleUsd: 0 }).status, 'eligible');
  // Weekly e Bi-Weekly não têm consistência: o dado não faz falta.
  assert.equal(evaluatePayoutCycle(FP_PRO_WEEKLY, after).status, 'eligible');
});

test('Striking System: 50%, 20% e conta encerrada no 3º aviso', () => {
  const at = (strikeWarnings: number) => evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, strikeWarnings });
  assert.equal(at(1).maxRequestUsd, 1750);
  assert.equal(at(2).maxRequestUsd, 700);
  assert.deepEqual([0, 1, 2].map((n) => at(n).effectiveSplitPct), [100, 50, 20]);
  assert.equal(at(3).status, 'not_eligible');
  assert.match(at(3).reason, /encerrada/);
  assert.equal(at(1.5).status, 'blocked_contractual_input');
  // Os ciclos com prazo fixo não têm Striking System.
  assert.equal(evaluatePayoutCycle(FP_PRO_WEEKLY, { ...INPUT_OK, strikeWarnings: 3 }).status, 'eligible');
});

test('pedido mínimo de 1% da conta é medido no valor bruto', () => {
  const steps = Array(10).fill(99.9);
  assert.equal(evaluatePayoutCycle(FP_PRO_WEEKLY, { ...INPUT_OK, fundedStepsNetUsd: steps, netProfitUsd: 999 }).status, 'not_eligible');
  const ok = evaluatePayoutCycle(FP_PRO_WEEKLY, { ...INPUT_OK, fundedStepsNetUsd: steps, netProfitUsd: 1000 });
  assert.equal(ok.status, 'eligible');
  assert.equal(ok.maxRequestUsd, 800);
});

// ---------------------------------------------------------------------------
// Ciclos independentes — sem interferência entre si
// ---------------------------------------------------------------------------

test('ciclos independentes: nenhum depende do número do saque', () => {
  const steps = { ...INPUT_OK, fundedStepsNetUsd: Array(10).fill(500), netProfitUsd: 5000, bestDayBeforeCycleUsd: 500 };
  for (const profile of FUNDING_PIPS_PAYOUT_CYCLES) {
    for (const payoutsCount of [0, 1, 2, 5]) {
      assert.equal(evaluatePayoutCycle(profile, { ...steps, payoutsCount }).status, 'eligible', `${profile.id} #${payoutsCount + 1}`);
    }
  }
});

test('espera: dias corridos viram pregões (7 → 5, 14 → 10), como no preset', () => {
  const run = (profile: typeof FP_PRO_WEEKLY, days: number) =>
    evaluatePayoutCycle(profile, { ...INPUT_OK, fundedStepsNetUsd: Array(days).fill(500) }).status;
  assert.deepEqual([run(FP_PRO_WEEKLY, 4), run(FP_PRO_WEEKLY, 5)], ['not_eligible', 'eligible']);
  assert.deepEqual([run(FP_STD_BI_WEEKLY, 9), run(FP_STD_BI_WEEKLY, 10)], ['not_eligible', 'eligible']);
  assert.equal(FP_PRO_WEEKLY.cycle.waitingDays, getPayoutCycleTradingDays(fp('funding-pips-pro-100k')));
  assert.equal(FP_STD_BI_WEEKLY.cycle.waitingDays, getPayoutCycleTradingDays(fp('funding-pips-std-100k')));
});

// ---------------------------------------------------------------------------
// Toda condição divulgada: modelada OU registrada como não resolvida
// ---------------------------------------------------------------------------

test('o que o motor não observa continua avisado: trades do Striking e teto de saque', () => {
  const { verificationWarnings } = evaluatePayoutCycle(FP_ON_DEMAND, INPUT_OK);
  assert.ok(verificationWarnings.some((w) => /Striking System/.test(w)));
  assert.ok(verificationWarnings.some((w) => /teto de saque não verificado/.test(w)));
});

test('ciclos conferidos na central de ajuda; o teto em dólar segue sem fonte', () => {
  for (const p of FUNDING_PIPS_PAYOUT_CYCLES) {
    assert.deepEqual(Object.values(p.verification), ['verified', 'verified', 'verified'], p.id);
    assert.equal(p.withdrawal.maxPayoutUsd, null, p.id);
  }
});

// ---------------------------------------------------------------------------
// Consistência com o motor compartilhado
// ---------------------------------------------------------------------------

test('composição: pagamento exige motor ELEGÍVEL E ciclo ELEGÍVEL (camada do ciclo é adicional)', () => {
  // Estado verificado do motor para FP Pro (payoutsCount/split modelados):
  // consistência Funded 'none' + caps `unverified` (≠ 'missing') ⇒ o motor
  // AVALIA elegibilidade com aviso de não-verificação (semântica pré-existente,
  // não alterada por esta tarefa; o fail-closed 'missing' está provado em
  // fundingPipsEconomic.test.tsx §E5). A camada de ciclo é que impõe as
  // condições On Demand que o motor NÃO conhece (35% + 7 dias qualificados).
  const source = fp('funding-pips-pro-100k');
  const firm = { ...source, fundedRules: { ...source.fundedRules, maxPayoutUsd: { ...source.fundedRules.maxPayoutUsd, value: 10000, status: 'verified' as const } } };
  const eligibility = evaluatePayoutEligibility(
    firm.accountSize + 3500,
    INPUT_OK.fundedStepsNetUsd.map((netMesaPnlUsd) => ({ netMesaPnlUsd })),
    firm
  );
  // Composição estrita: um spike de consistência reprova no CICLO mesmo com o
  // motor elegível ⇒ pagamento composto é NEGADO.
  assert.equal(eligibility.isContractuallyEligible, true, 'motor: gates FP modelados satisfeitos neste cenário');
  const spike: PayoutCycleInput = {
    ...INPUT_OK,
    fundedStepsNetUsd: [2000, 500, 500, 500, 500, 500, 500],
    netProfitUsd: 5000,
  };
  const engineSpike = evaluatePayoutEligibility(
    firm.accountSize + 5000,
    spike.fundedStepsNetUsd.map((netMesaPnlUsd) => ({ netMesaPnlUsd })),
    firm
  );
  const cycle = evaluatePayoutCycle(FP_ON_DEMAND, spike);
  const composed = engineSpike.isContractuallyEligible && cycle.status === 'eligible';
  assert.equal(engineSpike.isContractuallyEligible, true, 'motor não conhece a consistência 35% do On Demand');
  assert.equal(cycle.status, 'not_eligible', 'ciclo On Demand reprova a consistência 40% > 35%');
  assert.equal(composed, false, 'composição AND: pagamento negado se QUALQUER camada reprova');

  // e no cenário calmo ambas as camadas passam:
  const cycleOk = evaluatePayoutCycle(FP_ON_DEMAND, INPUT_OK);
  const composedOk = eligibility.isContractuallyEligible && cycleOk.status === 'eligible';
  assert.equal(cycleOk.status, 'eligible');
  assert.equal(composedOk, true);
});

test('paridade de contagem: dias qualificados do ciclo = semântica do motor (>= threshold)', () => {
  // Mesma fórmula do motor (eligibility.ts): net >= threshold quando > 0.
  const steps = [500, 499.99, 500.01, 0, -10, 500, 200];
  const threshold = 500;
  const engineCount = steps.filter((s) => s >= threshold).length;
  const r = evaluatePayoutCycle(FP_ON_DEMAND, {
    netProfitUsd: 2700,
    balanceUsd: 100000,
    fundedStepsNetUsd: steps,
    payoutsCount: 0,
    strikeWarnings: 0,
  });
  assert.equal(r.qualifyingDaysObserved, engineCount, 'contagem idêntica ao motor');
  assert.equal(engineCount, 3, '500, 500.01 e 500 contam; 499.99/0/-10 não');
});
