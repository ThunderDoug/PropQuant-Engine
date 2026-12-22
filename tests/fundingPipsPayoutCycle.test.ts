/**
 * Reconciliação FP × Stage H · 3B — testes do modelo explícito de ciclos de
 * payout (fundingPipsPayoutCycles + utils/quant/payoutCycle).
 *
 * Exigências da missão (§8): ciclos independentes; 35% + 0.5% SÓ no escopo On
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
  FP_WEEKLY_60_BLOCKED,
  FUNDING_PIPS_PAYOUT_CYCLES,
} from '../src/data/fundingPipsPayoutCycles.ts';
import { evaluatePayoutCycle, type PayoutCycleInput } from '../src/utils/quant/payoutCycle.ts';
import { evaluatePayoutEligibility } from '../src/utils/quant/eligibility.ts';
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
  requestIndex: 0,
};

// ---------------------------------------------------------------------------
// Nome nunca concede elegibilidade + fail-closed
// ---------------------------------------------------------------------------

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

test('tier Weekly 60% é BLOQUEADO (sem modelo) — nunca elegível', () => {
  const r = evaluatePayoutCycle(FP_WEEKLY_60_BLOCKED, INPUT_OK);
  assert.equal(r.status, 'blocked_contractual_input');
  assert.match(r.reason, /C-11/);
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

test('pedido 35% + 0.5%/pedido existe SÓ no perfil On Demand; weekly/bi-weekly pedem o split', () => {
  const onDemand = evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, requestIndex: 0 });
  assert.equal(onDemand.maxRequestUsd, 3500 * 0.35);
  const step10 = evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, requestIndex: 10 });
  assert.equal(step10.maxRequestUsd, 3500 * 0.40, '35% + 10×0.5% = 40%');
  const step200 = evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, requestIndex: 200 });
  assert.equal(step200.maxRequestUsd, 3500 * 1.0, 'teto de 100%');

  const weekly = evaluatePayoutCycle(FP_PRO_WEEKLY, { ...INPUT_OK, payoutsCount: 0 });
  assert.equal(weekly.maxRequestUsd, 3500 * 0.80, 'weekly pede o split 80%, sem incrementos');
  const bi = evaluatePayoutCycle(FP_STD_BI_WEEKLY, { ...INPUT_OK, payoutsCount: 1 });
  assert.equal(bi.maxRequestUsd, 3500 * 0.80);
});

// ---------------------------------------------------------------------------
// Ciclos independentes — sem interferência entre si
// ---------------------------------------------------------------------------

test('ciclos independentes: bi-weekly só na 2ª/4ª/6ª recompensa; weekly/on-demand em todas', () => {
  // Bi-Weekly: "request once every 2nd consecutive reward" → elegível quando a
  // PRÓXIMA recompensa é a 2ª, 4ª, 6ª… (payoutsCount+1 ≡ 0 mod 2).
  for (const payoutsCount of [1, 3, 5]) {
    const bi = evaluatePayoutCycle(FP_STD_BI_WEEKLY, { ...INPUT_OK, payoutsCount });
    assert.equal(bi.status, 'eligible', `bi-weekly elegível na ${payoutsCount + 1}ª recompensa`);
  }
  for (const payoutsCount of [0, 2, 4]) {
    const bi = evaluatePayoutCycle(FP_STD_BI_WEEKLY, { ...INPUT_OK, payoutsCount });
    assert.equal(bi.status, 'not_eligible', `bi-weekly BLOQUEADO na ${payoutsCount + 1}ª recompensa`);
  }
  const weekly = evaluatePayoutCycle(FP_PRO_WEEKLY, { ...INPUT_OK, payoutsCount: 3 });
  assert.equal(weekly.status, 'eligible', 'weekly: toda recompensa é pedido');
  const onDemand = evaluatePayoutCycle(FP_ON_DEMAND, { ...INPUT_OK, payoutsCount: 5 });
  assert.equal(onDemand.status, 'eligible', 'on-demand: não depende de nº de recompensa');
});

test('espera/ciclo: dias ativos insuficientes bloqueiam (paridade payoutCycleDays)', () => {
  const short = evaluatePayoutCycle(FP_PRO_WEEKLY, {
    ...INPUT_OK,
    fundedStepsNetUsd: [500, 500, 500], // 3 < 7
  });
  assert.equal(short.status, 'not_eligible');
  assert.match(short.reason, /3\/7/);

  const edge = evaluatePayoutCycle(FP_PRO_WEEKLY, {
    ...INPUT_OK,
    fundedStepsNetUsd: new Array(7).fill(500), // 7 = waitingDays → passa
  });
  assert.equal(edge.status, 'eligible');
});

// ---------------------------------------------------------------------------
// Toda condição divulgada: modelada OU registrada como não resolvida
// ---------------------------------------------------------------------------

test('condições divulgadas: Striking 1% registrado como NÃO modelado; caps/min rotulados ausentes', () => {
  const r = evaluatePayoutCycle(FP_ON_DEMAND, INPUT_OK);
  assert.ok(
    r.verificationWarnings.some((w) => /Striking 1%/.test(w) && /NÃO modelada/.test(w)),
    'Striking deve aparecer como condição não modelada'
  );
  assert.ok(r.verificationWarnings.some((w) => /teto de saque não verificado/.test(w)));
  assert.ok(r.verificationWarnings.some((w) => /mínimo de saque não verificado/.test(w)));
  // rótulos de não-verificação presentes e nunca promovidos
  assert.ok(r.verificationWarnings.some((w) => /não verificado/.test(w)));
  assert.equal(FP_ON_DEMAND.verification.eligibility, 'unverified');
  assert.equal(FP_ON_DEMAND.verification.splitPct, 'unverified');
});

test('nada é promovido a verificado: todos os componentes seguem unverified', () => {
  for (const p of FUNDING_PIPS_PAYOUT_CYCLES) {
    assert.notEqual(p.verification.splitPct, 'verified', p.id);
    assert.notEqual(p.verification.waitingDays, 'verified', p.id);
    assert.notEqual(p.verification.eligibility, 'verified', p.id);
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
  const firm = fp('funding-pips-pro-100k');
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
  });
  assert.equal(r.qualifyingDaysObserved, engineCount, 'contagem idêntica ao motor');
  assert.equal(engineCount, 3, '500, 500.01 e 500 contam; 499.99/0/-10 não');
});
