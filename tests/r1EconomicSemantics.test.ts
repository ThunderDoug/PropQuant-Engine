/**
 * R1 · Cenários determinísticos de semântica econômica (10 cenários do
 * docs/audit/r1-economic-result-semantics-and-correction.md, §6).
 *
 * Cada `it` documenta o COMPORTAMENTO FINANCEIRO ESPERADO — não apenas o
 * assert. Números congelados com seed fixa (424242) são reprodutíveis.
 *
 * Âncoras de verdade:
 * - arbitrage golden (B-08, inalterado pelo R1): firstPayout −$1.670,
 *   subsequent +$1.800;
 * - classificações do MC (74/20/106 em 200 runs) idênticas às pré-R1:
 *   a correção do R1 mudou CONTABILIDADE de caixa, não os caminhos;
 * - clamp pré-existente do win rate (5–95%) — win rate do usuário dirige a
 *   avaliação; funded usa fundedWinRatePct (92%).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant';

const firm = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'lucid-50k-flex');
assert.ok(firm, 'preset lucid-50k-flex ausente');

const arb: ArbitrageInputs = {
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
const F = calculateArbitrage(arb).hedgeFactor; // 1.124 (canônico, intocado)

describe('R1 · S1 — coerência com a performance de trading', () => {
  it('taxas sobem com win rate; médias permanecem dentro de [min, max]', () => {
    // COMPORTAMENTO ESPERADO: win rate maior ⇒ mais aprovações e mais
    // payouts (monotonia das TAXAS — não da média de caixa). A média
    // econômica sob estas premissas é analisada no relatório: o prêmio de
    // hedge (F × lucros espelhados) cresce com o skill enquanto o capture
    // fica tabelado (50% × split) — a direção da média é propriedade do
    // modelo de seguro, não do estimador.
    const runs = [30, 58, 80].map((winRatePct) =>
      runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
        seed: 424242,
        numRuns: 600,
        winRatePct,
        journeyMode: 'lifecycle',
      })
    );
    const [low, mid, high] = runs as [typeof runs[0], typeof runs[0], typeof runs[0]];
    assert.ok(low.evalPassRatePct < mid.evalPassRatePct, 'aprovação deve subir 30→58');
    assert.ok(mid.evalPassRatePct < high.evalPassRatePct, 'aprovação deve subir 58→80');
    assert.ok(low.payoutSuccessRatePct < high.payoutSuccessRatePct, 'payout deve subir 30→80');
    for (const r of runs) {
      assert.ok(Number.isFinite(r.expectedNetUsd), 'média finita');
      assert.ok(r.expectedNetUsd >= r.minNetUsd - 0.01, 'média ≥ mínimo');
      assert.ok(r.expectedNetUsd <= r.maxNetUsd + 0.01, 'média ≤ máximo');
      assert.ok(r.minNetUsd > -50000, 'sem caudas degeneradas (artefato −$477k corrigido)');
    }
  });
});

describe('R1 · S2 — 1º payout vs payouts subsequentes', () => {
  it('1º payout é estruturalmente pior que o payout subsequente médio', () => {
    // COMPORTAMENTO ESPERADO (alinha com o golden do arbitrage: primeiro
    // −$1.670, subsequentes +$1.800): o 1º payout carrega o custo acumulado
    // do hedge + taxas; os subsequentes chegam com o hedge já desligado
    // (pendências zeradas) e são puro split. O R1 expõe os dois números
    // separados — nunca um só disfarçado do outro.
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      journeyMode: 'lifecycle',
    });
    assert.ok(s.avgNetAtFirstPayoutUsd !== null, '1º payout deve existir nesta amostra');
    const perEventGross = s.avgGrossPayoutsReceivedUsd / Math.max(1, s.avgPayoutsPerRun);
    assert.ok(
      (s.avgNetAtFirstPayoutUsd ?? 0) < perEventGross,
      `1º payout líquido (${s.avgNetAtFirstPayoutUsd}) < payout por evento (${perEventGross})`
    );
    // Direção vs arbitrage: mesmo sinal (primeiro payout negativo).
    const arbOut = calculateArbitrage(arb);
    assert.ok(arbOut.scenarioB.firstPayoutNet < 0, 'arbitrage: primeiro payout negativo');
    assert.ok((s.avgNetAtFirstPayoutUsd ?? 0) < 0, 'MC: 1º payout negativo (mesma direção)');
    // Subsequentes positivos no arbitrage; no MC o payout POR EVENTO é bruto
    // ao trader (sempre > 0 quando há payouts).
    assert.ok(arbOut.scenarioB.subsequentPayoutNet > 0, 'arbitrage: subsequentes positivos');
    assert.ok(perEventGross > 0, 'MC: payout por evento positivo');
  });
});

describe('R1 · S3 — custo de reprovação na avaliação', () => {
  it('reprovar na avaliação é barato (hedge cobre o DD; perda ≈ taxas)', () => {
    // COMPORTAMENTO ESPERADO: com win rate no piso do clamp (5%), a maioria
    // para na avaliação. O hedge anti-double-loss cobre o DD nesse dia →
    // líquido consolidado ≈ 0 (± taxas). Reprovação NÃO pode custar o DD
    // inteiro — é exatamente o cenário A do arbitrage (net ≈ −taxas).
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 0, // clamp pré-existente eleva para 5%
      journeyMode: 'lifecycle',
    });
    assert.ok(s.stopInEvalCount >= 500, 'maioria reprova na avaliação');
    assert.ok(s.expectedNetUsd >= -500 && s.expectedNetUsd <= 500, `custo ≈ taxas, E=${s.expectedNetUsd}`);
    assert.ok(s.payoutCount <= 60, 'quase nenhum payout (só os ~5% que passam)');
  });
});

describe('R1 · S4 — breach não gera fluxos futuros', () => {
  it('ninguém paga sem passar na avaliação; jornada termina em exatamente 1 estado', () => {
    // COMPORTAMENTO ESPERADO: um run reprovado na avaliação nunca recebe
    // payout (não há fluxo futuro após o breach) e toda jornada termina em
    // EXATAMENTE um desfecho terminal (stop ou horizonte) — sem runs que
    // "pagam depois de morrer" nem estados duplicados.
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      journeyMode: 'lifecycle',
    });
    assert.ok(
      s.payoutCount <= s.numRuns - s.stopInEvalCount,
      'payouts só entre os que passaram na avaliação'
    );
    assert.equal(s.incompleteCount, 0, 'lifecycle não deixa censuras');
    assert.equal(
      s.stopInEvalCount + s.stopInFundedCount + s.completedAtHorizonCount,
      s.numRuns,
      'cada jornada termina em exatamente um desfecho (stop ou horizonte)'
    );
  });
});

describe('R1 · S5 — direção do custo do hedge', () => {
  it('ativar a proteção anti-double-loss aumenta o desembolso do hedge', () => {
    // COMPORTAMENTO ESPERADO: com proteção ATIVA o F dinâmico recompra
    // pendências todo dia → mais trades na conta hedge (desembolso maior)
    // e caudas mais fundas (realização de perdas no stop). O custo do hedge
    // é o PREMIO do seguro — ativo só quando protegido.
    const on = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      journeyMode: 'first_payout',
      protectDoubleLoss: true,
    });
    const off = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      journeyMode: 'first_payout',
      protectDoubleLoss: false,
    });
    assert.ok(
      on.avgMaxBrokerOutlayUsd > off.avgMaxBrokerOutlayUsd,
      `desembolso com proteção (${on.avgMaxBrokerOutlayUsd}) > sem (${off.avgMaxBrokerOutlayUsd})`
    );
    assert.ok(on.minNetUsd < off.minNetUsd, 'cauda negativa mais funda com proteção (premio realizado)');
  });
});

describe('R1 · S6 — payout % e contagem por modo', () => {
  it('lifecycle conta payouts além do 1º; first_payout para no primeiro', () => {
    // COMPORTAMENTO ESPERADO: os dois modos enxergam os MESMOS caminhos;
    // first_payout congela o resultado no 1º evento (1 por run pagante),
    // lifecycle segue até stop/horizonte e soma TODOS os eventos.
    const life = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      journeyMode: 'lifecycle',
    });
    const first = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      journeyMode: 'first_payout',
    });
    assert.ok(life.avgPayoutsPerRun > first.avgPayoutsPerRun, 'lifecycle ≥ eventos que first_payout');
    // NOTA: os modos compartilham o PRNG sequencial — terminar cedo (modo
    // legado) desloca os draws dos runs seguintes, então os conjuntos de
    // caminhos NÃO são alinhados entre modos; comparações cruzadas são
    // apenas ordens de grandeza. Reprodutibilidade é DENTRO do mesmo modo (S9).
    assert.ok(life.payoutCount > 0 && first.payoutCount > 0, 'ambos os modos pagam');
    assert.ok(life.completedAtHorizonCount > 0, 'lifecycle tem desfecho de horizonte');
    assert.equal(
      first.payoutCount + first.stopInEvalCount + first.stopInFundedCount + first.incompleteCount,
      first.numRuns,
      'first_payout preserva a identidade de soma legada'
    );
  });
});

describe('R1 · S7 — horizonte fixo', () => {
  it('jornadas respeitam maxDays; horizonte menor termina antes', () => {
    // COMPORTAMENTO ESPERADO: maxDays é o horizonte REPORTADO — nenhuma
    // jornada vive além dele e o tempo médio nunca o excede. Runs que
    // chegavam ao limite viram "Jornada Concluída" (desfecho, não censura).
    const short = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      maxDays: 20,
      journeyMode: 'lifecycle',
    });
    const long = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      maxDays: 60,
      journeyMode: 'lifecycle',
    });
    assert.equal(short.horizonDays, 20);
    assert.equal(long.horizonDays, 60);
    assert.ok(short.avgDaysToFinish <= 20, 'tempo médio ≤ horizonte');
    assert.ok(long.avgDaysToFinish <= 60, 'tempo médio ≤ horizonte');
    assert.ok(short.avgDaysToFinish <= long.avgDaysToFinish, 'horizonte menor termina antes ou igual');
    assert.ok(short.completedAtHorizonCount > 0, 'truncamento vira desfecho observável');
  });
});

describe('R1 · S8 — runs censurados', () => {
  it('lifecycle elimina censuras; first_payout mantém identidade legada', () => {
    // COMPORTAMENTO ESPERADO: em lifecycle o horizonte é um DESFECHO
    // ("Jornada Concluída") — nunca sobra run sem estado terminal. No modo
    // legado a censura continua existindo e contando na identidade
    // payout+stop+incomplete==numRuns (nunca é excluída silenciosamente).
    const life = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      maxDays: 25,
      journeyMode: 'lifecycle',
    });
    assert.equal(life.incompleteCount, 0, 'lifecycle: zero censuras por construção');
    assert.equal(life.statPopulation, 'terminal_only');
    assert.ok(life.completedAtHorizonCount > 0, 'há desfechos de horizonte');

    const first = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      seed: 424242,
      numRuns: 600,
      winRatePct: 58,
      maxDays: 25,
      journeyMode: 'first_payout',
    });
    assert.equal(
      first.payoutCount + first.stopInEvalCount + first.stopInFundedCount + first.incompleteCount,
      first.numRuns,
      'legado: censurados contam na identidade (nunca somem)'
    );
    assert.ok(first.incompleteCount >= 0);
  });
});

describe('R1 · S9 — reprodutibilidade e cálculo independente', () => {
  it('mesmo seed ⇒ resumo idêntico; 1º payout confere com o arbitrage', () => {
    const opts = { seed: 424242, numRuns: 300, winRatePct: 58, journeyMode: 'lifecycle' } as const;
    const a = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, opts);
    const b = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, opts);
    assert.equal(JSON.stringify(a), JSON.stringify(b), 'determinismo puro com seed');

    // Cálculo independente: o módulo arbitrage (fórmula fechada, B-08)
    // produz primeiro-payout negativo para este contrato; o MC (simulação)
    // precisa concordar na DIREÇÃO — duas derivações diferentes do mesmo
    // fluxo de caixa (hedge + taxas − split).
    const arbOut = calculateArbitrage(arb);
    assert.equal(arbOut.scenarioB.firstPayoutNet, -1670, 'golden arbitrage intacto (R1 não tocou o módulo)');
    assert.equal(arbOut.scenarioB.subsequentPayoutNet, 1800, 'golden arbitrage subsequente intacto');
    assert.ok((a.avgNetAtFirstPayoutUsd ?? 0) < 0 === (arbOut.scenarioB.firstPayoutNet < 0), 'mesma direção');
  });
});

describe('R1 · S10 — goldens preservados ou rebaseline documentado', () => {
  it('classificações do MC idênticas às pré-R1 (correção só de caixa)', () => {
    // COMPORTAMENTO ESPERADO: a correção do R1 (não re-alavancar perdas já
    // realizadas do hedge) altera a CONTABILIDADE de cada jornada, não os
    // caminhos — parar/pagar/continuar depende do equity da MESA, que não
    // muda. Os counts do golden B-06 ficam byte-idênticos; os valores
    // monetários têm rebaseline documentado no relatório R1 (§antes/depois).
    const s = runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
      numRuns: 200,
      seed: 424242,
      funded101Enabled: true,
      fundedShortTargetUsd: 200,
      fundedStopMaxUsd: 1500,
      journeyMode: 'first_payout',
    });
    assert.equal(s.stopInEvalCount, 74, 'classificação pré-R1 congelada');
    assert.equal(s.stopInFundedCount, 20, 'classificação pré-R1 congelada');
    assert.equal(s.payoutCount, 106, 'classificação pré-R1 congelada');
    assert.equal(s.incompleteCount, 0, 'golden sem censurados');
    assert.equal(s.evalPassRatePct, 63);
    assert.equal(s.payoutSuccessRatePct, 53);
    assert.equal(s.stopOutRatePct, 47);
    // Invariante econômica nova (R1): média sempre entre min e max.
    assert.ok(s.expectedNetUsd >= s.minNetUsd && s.expectedNetUsd <= s.maxNetUsd);
  });
});
