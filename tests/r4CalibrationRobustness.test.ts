/**
 * R4 — Calibração baseada em evidência & robustez do modelo (§10).
 *
 * 14 testes cobrindo: metodologia de bounding do funded win rate; parâmetros
 * de trading preservados; cálculos do custo de execução; completude
 * contratual; referências de nível de campo; pressupostos de correlação;
 * reprodutibilidade de sensibilidade; estabilidade multi-seed; preservação de
 * proveniência; economia R1; estatísticas R2; fail-closed.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  PROVENANCE_REGISTRY_VERSION,
  SCENARIO_INPUTS,
  collectContractEvidence,
  validateProvenance,
} from '../src/utils/quant/provenance';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { validateFirmContract } from '../src/utils/contractual';
import { ContractIncompleteError } from '../src/utils/quant/errors';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo';
import { calculateArbitrage } from '../src/utils/quant/arbitrage';
import { runJointScenarioSimulation } from '../src/utils/jointScenarioEngine';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

const run = (opts: Record<string, unknown>, arb: ArbitrageInputs = baseArb, seed = 424242, numRuns = 1000) => {
  const F = calculateArbitrage(arb).hedgeFactor;
  return runMonteCarloSimulation(firm as PropFirmPreset, arb, F, {
    numRuns,
    journeyMode: 'lifecycle',
    seed,
    ...opts,
  } as never);
};

const runAudit = (...args: string[]) =>
  spawnSync(
    process.execPath,
    [path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs'), path.join(repoRoot, 'scripts/audit-provenance.ts'), ...args],
    { cwd: repoRoot, encoding: 'utf8', timeout: 60_000 },
  );

describe('R4 · Calibração baseada em evidência e robustez', () => {
  it('T1 · funded win rate: default 92 preservado, faixa 0–100 sem piso de 50% (§10.1)', () => {
    // registro: ilustrativo, NÃO calibrado, com evidência R4 nas limitações
    const entry = SCENARIO_INPUTS.find((i) => i.id === 'sim.fundedWinRatePct')!;
    assert.equal(entry.value, '92');
    assert.equal(entry.status, 'unverified');
    assert.equal(entry.origin, 'illustrative_default');
    assert.ok(entry.limitations?.includes('FundedNext'), 'bounding com evidência deve constar');
    assert.ok(entry.limitations?.includes('92% preservado'), 'preservação explícita deve constar');

    // R3.7 · o antigo clamp (50–99) foi REMOVIDO: valores fora de 0–100 são
    // rejeitados com erro de campo, e valores válidos abaixo de 50% são
    // realmente avaliados (antes eram silenciosamente promovidos a 50%).
    const b = { numRuns: 300, journeyMode: 'lifecycle' as const, seed: 424242 };
    for (const invalid of [200, -1, Number.NaN, Infinity]) {
      assert.throws(
        () => run({ ...b, fundedWinRatePct: invalid as number }),
        /Win rate \(funded\)/,
        `fundedWinRatePct=${String(invalid)} deve ser rejeitado`,
      );
    }
    const at20 = run({ ...b, fundedWinRatePct: 20 });
    const at99 = run({ ...b, fundedWinRatePct: 99 });
    const at100 = run({ ...b, fundedWinRatePct: 100 });
    assert.notEqual(at20.expectedNetUsd, at99.expectedNetUsd, '20% não é promovido a 50%');
    assert.notEqual(at99.expectedNetUsd, at100.expectedNetUsd, '99% e 100% são cenários diferentes');
    // 100% de dias vencedores: o teto é o próprio valor pedido, sem clamp em 99.
    assert.ok(at100.payoutCount >= at99.payoutCount);
  });

  it('T2 · parâmetros de trading preservados — nenhum recalibro silencioso (§10.2)', () => {
    const winRate = SCENARIO_INPUTS.find((i) => i.id === 'trading.winRatePct')!;
    assert.equal(winRate.value, '58');
    assert.equal(winRate.status, 'unverified');
    const rr = SCENARIO_INPUTS.find((i) => i.id === 'trading.rewardToRisk')!;
    assert.equal(rr.value, '0.75');
    assert.equal(rr.status, 'unverified');
    const joint = SCENARIO_INPUTS.find((i) => i.id === 'sim.jointScenarioProbabilities')!;
    assert.equal(joint.value, '0.52/0.28/0.14');
    assert.equal(joint.status, 'unverified');
    // nada do registro virou 'calibrated' sem dataset
    assert.equal(SCENARIO_INPUTS.filter((i) => i.status === 'calibrated').length, 0);
  });

  it('T3 · cálculos do custo de execução: default 0 bit-idêntico, monótono, linear e inerte em fee_only (§10.3)', () => {
    // default 0 ≡ opção ausente (goldens R1/R2 intactos)
    const semOpcao = run({});
    const comZero = run({ executionCostPerDayUsd: 0 });
    assert.equal(comZero.expectedNetUsd, semOpcao.expectedNetUsd);
    assert.equal(comZero.negativeOutcomeRatePct, semOpcao.negativeOutcomeRatePct);
    assert.equal(comZero.avgMaxBrokerOutlayUsd, semOpcao.avgMaxBrokerOutlayUsd);
    assert.equal(comZero.standardErrorUsd, semOpcao.standardErrorUsd);

    // pins do relatório R4 (N=1000, seed 424242)
    const e0 = run({ executionCostPerDayUsd: 0 }).expectedNetUsd;
    const e2 = run({ executionCostPerDayUsd: 2 }).expectedNetUsd;
    const e15 = run({ executionCostPerDayUsd: 15 }).expectedNetUsd;
    const e30 = run({ executionCostPerDayUsd: 30 }).expectedNetUsd;
    assert.equal(e0, -2705.36);
    assert.equal(e2, -2749.62);
    assert.equal(e15, -3037.3);
    assert.equal(e30, -3369.23);
    // monótono e (aprox.) linear: Δ30 ≈ 2·Δ15
    assert.ok(e0 > e2 && e2 > e15 && e15 > e30, 'custo deve reduzir E monotomamente');
    assert.ok(Math.abs(e30 - e0 - 2 * (e15 - e0)) < 0.05, 'linearidade Δ30 ≈ 2·Δ15');

    // outlay cresce com o custo (capital necessário)
    const o0 = run({ executionCostPerDayUsd: 0 }).avgMaxBrokerOutlayUsd;
    const o15 = run({ executionCostPerDayUsd: 15 }).avgMaxBrokerOutlayUsd;
    assert.ok(o15 > o0);

    // fee_only (sem posição de hedge) → custo inerte
    const feeArb: ArbitrageInputs = { ...baseArb, hedgeFactorMode: 'fee_only' };
    const f0 = run({ executionCostPerDayUsd: 0 }, feeArb).expectedNetUsd;
    const f15 = run({ executionCostPerDayUsd: 15 }, feeArb).expectedNetUsd;
    assert.equal(f15, f0, 'fee_only não paga custo de execução');

    // hedge desligado no funded → custo só nos dias de avaliação (impacto menor)
    const dBase = Math.abs(e15 - e0);
    const h0 = run({ executionCostPerDayUsd: 0, hedgeDuringFunded: false }).expectedNetUsd;
    const h15 = run({ executionCostPerDayUsd: 15, hedgeDuringFunded: false }).expectedNetUsd;
    assert.ok(Math.abs(h15 - h0) < dBase / 4, 'sem espelho no funded o custo cai muito');

    // R3.7 · custo negativo/NaN NÃO é mais silenciosamente tratado como 0:
    // a simulação é recusada com erro de campo (fail-closed). Custo 0 continua
    // sendo o default bit-idêntico (`comZero === semOpcao`, acima).
    for (const invalid of [-5, Number.NaN, Infinity]) {
      assert.throws(
        () => run({ executionCostPerDayUsd: invalid as number }),
        /Custo de execução por dia/,
        `custo ${String(invalid)} deve ser rejeitado`,
      );
    }
  });

  it('T4 · completude contratual: audit R4 roda limpo (§10.4)', () => {
    const plain = runAudit();
    assert.equal(plain.status, 0, plain.stderr);
    assert.ok(plain.stdout.includes('AUDIT OK'));
    assert.ok(plain.stdout.includes('evidência nível-campo'));
  });

  it('T5 · referências de nível de campo presentes nos presets com evidência oficial (§10.5)', () => {
    const flex = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fundednext-futures-flex-50k')!;
    assert.ok(flex.sourceUrls?.some((u) => u.includes('helpfutures.fundednext.com')), 'preset flex com fonte oficial');
    const buffer = flex.fundedRules.profitBufferUsd;
    assert.ok(buffer.sourceUrl?.includes('helpfutures.fundednext.com'), 'buffer com URL por campo');

    const fxify = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === 'fxify-futures-expert-50k')!;
    assert.ok(fxify.sourceUrls?.some((u) => u.includes('intercom.help/fxify-futures')), 'fxify com fonte oficial');
    assert.ok(fxify.fundedRules.profitBufferUsd.sourceUrl?.includes('intercom.help'), 'buffer fxify com URL por campo');

    // o walker expõe a URL por campo na proveniência
    const ev = collectContractEvidence(flex);
    assert.ok(ev.some((i) => i.sourceUrl?.includes('helpfutures.fundednext.com')), 'walker captura sourceUrl');

    // e o preset continua honesto: status geral segue unverified com nota
    assert.equal(flex.verificationStatus, 'unverified');
    const overall = ev.find((i) => i.id.endsWith('._contractOverall'))!;
    assert.ok(overall.notes && overall.notes.length > 0, 'nota de lacuna mantida');
  });

  it('T6 · pressupostos de correlação inalterados e rotulados (§10.6)', () => {
    const joint = SCENARIO_INPUTS.find((i) => i.id === 'sim.jointScenarioProbabilities')!;
    assert.equal(joint.value, '0.52/0.28/0.14');
    assert.equal(joint.status, 'unverified');
    assert.ok(joint.limitations?.includes('R4'), 'avaliação de literatura R4 deve constar');
    assert.ok(joint.limitations?.includes('hipotética') || joint.limitations?.includes('hipotético'));
  });

  it('T7 · reprodutibilidade da sensibilidade: pins do relatório R4 (§10.7)', () => {
    // base (idêntica ao R3 — custo 0 preserva o anterior)
    assert.equal(run({}).expectedNetUsd, -2705.36);
    // grid funded (U-shape documentado)
    assert.equal(run({ fundedWinRatePct: 80 }).expectedNetUsd, -1874.45);
    assert.equal(run({ fundedWinRatePct: 99 }).expectedNetUsd, -1040.68);
    // sinal wr→E sob custo15
    assert.equal(run({ winRatePct: 30, executionCostPerDayUsd: 15 }).expectedNetUsd, -1333.2);
    assert.equal(run({ winRatePct: 80, executionCostPerDayUsd: 15 }).expectedNetUsd, -4152.74);
    // não-monotonicidade funded documentada: 80 melhor que 92 neste modelo
    const e80 = run({ fundedWinRatePct: 80 }).expectedNetUsd;
    const e92 = run({ fundedWinRatePct: 92 }).expectedNetUsd;
    assert.ok(e80 > e92, 'curva U do funded win rate deve ser reproduzida');
  });

  it('T8 · estabilidade multi-seed: direção dos efeitos sob K=3 seeds (§10.8)', () => {
    const seeds = [424242, 424243, 424244];
    for (const seed of seeds) {
      const dCost =
        run({ executionCostPerDayUsd: 15 }, baseArb, seed, 500).expectedNetUsd -
        run({ executionCostPerDayUsd: 0 }, baseArb, seed, 500).expectedNetUsd;
      const dHedge =
        run({ hedgeDuringFunded: false }, baseArb, seed, 500).expectedNetUsd -
        run({ hedgeDuringFunded: true }, baseArb, seed, 500).expectedNetUsd;
      assert.ok(dCost < 0, `seed ${seed}: custo deve reduzir E (Δ=${dCost})`);
      assert.ok(dHedge > 0, `seed ${seed}: desligar espelho deve melhorar E (Δ=${dHedge})`);
    }
  });

  it('T9 · preservação de proveniência: registro r4, validação limpa, snapshot estável (§10.9)', () => {
    assert.equal(PROVENANCE_REGISTRY_VERSION, 'r4-2026-12-10');
    for (const item of SCENARIO_INPUTS) {
      assert.deepEqual(validateProvenance(item), [], `${item.id} inválido`);
    }
    // roundtrip JSON (save/clone/export)
    const snapshot = { registryVersion: PROVENANCE_REGISTRY_VERSION, total: SCENARIO_INPUTS.length };
    assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
    // coleta contratual segue íntegra após as edições de campo
    const ev = collectContractEvidence(DEFAULT_PROP_FIRMS_2026[0]);
    assert.ok(ev.length >= 24);
  });

  it('T10 · economia R1 intacta: expectedNetUsd = média incondicional dos runs (§10.10)', () => {
    const s = run({ collectRunNets: true, executionCostPerDayUsd: 15 }, baseArb, 424242, 300);
    assert.ok(s.runNets && s.runNets.length === 300, 'runNets devem ser coletados');
    const mean = s.runNets!.reduce((a, b) => a + b, 0) / s.runNets!.length;
    assert.ok(Math.abs(mean - s.expectedNetUsd) <= 0.01, `média ${mean} ≠ E ${s.expectedNetUsd}`);
    // ciclo de vida: todo run terminal no horizonte (sem censura)
    assert.equal(s.journeyMode, 'lifecycle');
    assert.equal(s.incompleteCount, 0);
  });

  it('T11 · estatísticas R2 intactas com custo > 0 (§10.11)', () => {
    const s = run({ executionCostPerDayUsd: 30 });
    assert.ok(s.standardErrorUsd > 0);
    assert.ok(s.meanCi95LowUsd <= s.expectedNetUsd && s.expectedNetUsd <= s.meanCi95HighUsd);
    assert.equal(s.runSeedStrategy, 'shared_stream');
    assert.equal(s.independentSeeds, 1);
    assert.equal(s.executionCostPerDayUsd, 30);
  });

  it('T12 · fail-closed: contrato incompleto lança mesmo com custo configurado (§10.12)', () => {
    const broken = {
      ...firm,
      evaluationRules: { ...firm.evaluationRules, phase1TargetUsd: { value: null, status: 'missing' as const, effectiveDate: '2026-11-01', missingReason: 'não publicada' } },
    };
    assert.equal(validateFirmContract(broken as PropFirmPreset).isCompleteForSimulation, false);
    assert.throws(
      () => runMonteCarloSimulation(broken as PropFirmPreset, baseArb, 1.124, { numRuns: 100, seed: 1, executionCostPerDayUsd: 15 }),
      ContractIncompleteError,
    );
    // contrato válido com lacunas unverified segue avisando (fail-open documentado)
    const valid = validateFirmContract(firm);
    assert.equal(valid.isCompleteForSimulation, true);
  });

  it('T13 · matriz de cenários do portfólio: probabilidades honradas e EV linear em p (§10.7/E)', () => {
    const accounts = [{ accountId: 'A-1', firmId: 'f1' }];
    const mk = (p1: number, p2: number) => [
      {
        scenarioId: 's1', probability: p1, marketEvent: 'fav',
        outcomes: { 'A-1': { grossPnlUsd: 350, outcomeType: 'win' as const, accountStatus: 'active' as const, payoutStatus: 'eligible' as const } },
      },
      {
        scenarioId: 's2', probability: p2, marketEvent: 'lat',
        outcomes: { 'A-1': { grossPnlUsd: 40, outcomeType: 'flat' as const, accountStatus: 'active' as const, payoutStatus: 'not_eligible' as const } },
      },
      {
        scenarioId: 's3', probability: +(1 - p1 - p2).toFixed(4), marketEvent: 'adv',
        outcomes: { 'A-1': { grossPnlUsd: -500, outcomeType: 'loss' as const, accountStatus: 'breached' as const, payoutStatus: 'not_eligible' as const } },
      },
    ];
    const ev = (p1: number, p2: number) => p1 * 350 + p2 * 40 + (1 - p1 - p2) * -500;

    // pins de linearidade do relatório
    assert.equal(+ev(0.52, 0.28).toFixed(2), 93.2);
    assert.equal(+ev(0.7, 0.2).toFixed(2), 203.0);
    assert.equal(+ev(0.3, 0.4).toFixed(2), -29.0);

    // sampling determinístico honra as probabilidades (seed fixa)
    const sim = runJointScenarioSimulation(accounts as never, mk(0.52, 0.28) as never, 5000, 424242);
    assert.ok(Math.abs(sim.scenarioObservedProbability['s1'] - 0.52) < 0.03, 'obs s1 ≈ 0.52');
    assert.ok(Math.abs(sim.scenarioObservedProbability['s3'] - 0.2) < 0.03, 'obs s3 ≈ 0.20');
    assert.equal(sim.seedUsed, 424242);
  });

  it('T14 · impacto de custos realistas: E cai mas conclusões qualitativas permanecem (§8)', () => {
    // sob qualquer banda, o cenário base lucid segue com E < 0 e neg > 50%
    for (const c of [0, 2, 15, 30]) {
      const s = run({ executionCostPerDayUsd: c });
      assert.ok(s.expectedNetUsd < 0, `cost=${c}: E negativo esperado no cenário base`);
      assert.ok(s.negativeOutcomeRatePct > 50, `cost=${c}: P(neg) > 50%`);
      assert.ok(s.payoutSuccessRatePct > 40, `cost=${c}: payout estável`);
    }
    // e a anti-monotonicidade wr→E persiste em todas as bandas
    for (const c of [0, 15, 30]) {
      const e30 = run({ winRatePct: 30, executionCostPerDayUsd: c }).expectedNetUsd;
      const e80 = run({ winRatePct: 80, executionCostPerDayUsd: c }).expectedNetUsd;
      assert.ok(e30 > e80, `cost=${c}: E(wr30) > E(wr80) deve persistir`);
    }
  });
});
