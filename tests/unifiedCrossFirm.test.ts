import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HedgeStatusTag } from '../src/components/HedgeStatusTag.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import {
  findHedgingPolicy,
  getEditedPresetNotice,
  getFirmPolicyAlert,
  getModelCoverage,
  getModelGapsNotice,
  getPolicyBadges,
  hedgingStatusByFirmName,
} from '../src/data/firmPolicies.ts';
import { FUNDING_PIPS_PROGRAMS } from '../src/data/fundingPipsContract.ts';
import { LUCID_DAILY_PRESETS } from '../src/data/stageC/luciddaily.ts';
import { LUCID_DIRECT_PROGRAM, LUCID_DIRECT_SIZE_RECORDS } from '../src/data/stageC/lucidDirect.ts';
import { LUCID_FLEX_PROGRAM, LUCID_FLEX_SIZE_RECORDS } from '../src/data/stageC/lucidFlex.ts';
import { LUCID_PRO_SIZE_RECORDS, LUCID_TRADING_FIRM } from '../src/data/stageC/lucidTrading.ts';
import type { AccountSizeContractRecord } from '../src/types/contractualCatalog.ts';
import type { ArbitrageInputs, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import { normalizePropFirmPreset, validateFirmContract } from '../src/utils/contractual.ts';
import { runPathDependentPortfolioMonteCarlo } from '../src/utils/pathDependentPortfolioMonteCarloEngine.ts';
import { classifySimulations } from '../src/utils/contractualExports.ts';
import {
  runContractualLifecycleSimulation,
  type LifecycleAccountConfig,
  type LifecycleScenario,
} from '../src/utils/contractualLifecycleEngine.ts';
import { resolveAndMaterialize } from '../src/utils/contractualResolver.ts';
import { assessEconomicCompatibility } from '../src/utils/integration/compatibility.ts';
import { computePhaseDrawdownFloor } from '../src/utils/quant/drawdown.ts';
import {
  calculateArbitrage,
  evaluatePayoutEligibility,
  exportSimulationsToCsv,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

// Lucid × Funding Pips × Topstep no mesmo motor: regras de uma firma (ou de um
// programa) não podem vazar para outra, e as declaradas precisam ser consumidas.
// Valores oficiais conferidos em 2026-12-22:
// docs/audit/unified-contractual-reconciliation.md.

function preset(id: string): PropFirmPreset {
  const found = BASE_CATALOG.find((p) => p.id === id);
  assert.ok(found, `preset ausente: ${id}`);
  return found;
}

const FIRMS = ['lucid-trading', 'funding-pips', 'topstep'] as const;
const ofFirm = (firmId: string) => BASE_CATALOG.filter((p) => p.firmId === firmId);
const flex = preset('lucid-trading-lucidflex-50k');
const pro = preset('lucid-trading-lucidpro-50k');
const direct = preset('lucid-trading-luciddirect-50k');
const fp = preset('funding-pips-std-100k');
const topstep = preset('topstep-50k');

const steps = (...pnls: number[]) => pnls.map((netMesaPnlUsd) => ({ netMesaPnlUsd }));
const paid = (usd: number) => ({
  brokerCumulativePnlUsd: 0,
  feesPaidCumulativeUsd: 0,
  feeRefundUsd: 0,
  payoutsReceivedCumulativeUsd: usd,
});

function day(
  session: string,
  accounts: Record<string, Partial<LifecycleScenario['accounts']['A']['path']> & { dailyPnlUsd: number }>,
): LifecycleScenario {
  return {
    scenarioId: `${session}-${Object.values(accounts).map((a) => a.dailyPnlUsd).join('/')}`,
    accounts: Object.fromEntries(
      Object.entries(accounts).map(([id, path]) => [
        id,
        {
          outcome: {
            grossPnlUsd: path.dailyPnlUsd,
            outcomeType: path.dailyPnlUsd >= 0 ? ('win' as const) : ('loss' as const),
            accountStatus: 'active' as const,
            payoutStatus: path.realizedPayoutUsd ? ('approved' as const) : ('eligible' as const),
          },
          path: { sessionId: session, ...path },
        },
      ]),
    ),
  };
}

test('as três firmas coexistem com a composição esperada e ids únicos', () => {
  assert.deepEqual(FIRMS.map((id) => ofFirm(id).length), [14, 5, 2]);
  assert.equal(new Set(BASE_CATALOG.map((p) => p.id)).size, BASE_CATALOG.length);
  // LucidDaily segue bloqueado pelo conflito 40% × 50%; LucidPro 25K, pelo de DLL.
  assert.equal(LUCID_DAILY_PRESETS.length, 0);
  assert.ok(!BASE_CATALOG.some((p) => p.id === 'lucid-trading-lucidpro-25k'));
  assert.deepEqual(LUCID_TRADING_FIRM.sharedRules, {});
});

test('regras de ciclo e pós-saque: cada programa só tem as que a própria fonte publica', () => {
  const rules = (p: PropFirmPreset) => ({
    lock: p.fundedRules.maxDrawdown.lockAfterFirstPayout ?? false,
    cycle: p.fundedRules.requireCycleNetProfit ?? false,
    goal: p.fundedRules.cycleProfitGoalUsd
      ? [p.fundedRules.cycleProfitGoalUsd.first.value, p.fundedRules.cycleProfitGoalUsd.subsequent.value]
      : null,
  });
  const expected: Record<string, ReturnType<typeof rules>> = {
    'lucid-trading-lucidpro-50k': { lock: false, cycle: true, goal: [500, 500] },
    'lucid-trading-lucidpro-100k': { lock: false, cycle: true, goal: [750, 750] },
    'lucid-trading-lucidpro-150k': { lock: false, cycle: true, goal: [1000, 1000] },
    'lucid-trading-lucidflex-25k': { lock: true, cycle: true, goal: null },
    'lucid-trading-lucidflex-50k': { lock: true, cycle: true, goal: null },
    'lucid-trading-lucidflex-100k': { lock: true, cycle: true, goal: null },
    'lucid-trading-lucidflex-150k': { lock: true, cycle: true, goal: null },
    'lucid-trading-luciddirect-25k': { lock: false, cycle: true, goal: [1500, 1250] },
    'lucid-trading-luciddirect-50k': { lock: false, cycle: true, goal: [3000, 2500] },
    'lucid-trading-luciddirect-100k': { lock: false, cycle: true, goal: [6000, 3500] },
    'lucid-trading-luciddirect-150k': { lock: false, cycle: true, goal: [9000, 4500] },
    'lucid-lucidflex-50k': { lock: true, cycle: true, goal: null },
    'lucid-lucidflex-25k': { lock: true, cycle: true, goal: null },
    'lucid-50k-flex': { lock: false, cycle: false, goal: null }, // legado: números preservados
    'topstep-50k': { lock: true, cycle: true, goal: null },
    'topstep-combine-50k-xfa': { lock: true, cycle: true, goal: null },
  };
  for (const p of FIRMS.flatMap(ofFirm)) {
    assert.deepEqual(rules(p), expected[p.id] ?? { lock: false, cycle: false, goal: null }, p.id);
  }
});

test('as regras novas citam evidência do próprio programa', () => {
  const refs = (r: AccountSizeContractRecord) => [
    ...(r.funded.lockAfterFirstPayout?.evidenceRefs ?? []),
    ...(r.funded.requireCycleNetProfit?.evidenceRefs ?? []),
    ...(r.funded.cycleProfitGoalUsd?.first.evidenceRefs ?? []),
  ];
  for (const [records, tag] of [
    [LUCID_FLEX_SIZE_RECORDS, 'ev-lucidflex-'],
    [LUCID_PRO_SIZE_RECORDS, 'ev-lucidpro-'],
    [LUCID_DIRECT_SIZE_RECORDS, 'ev-luciddirect-'],
  ] as const) {
    for (const record of records) {
      assert.ok(refs(record).length > 0);
      for (const ref of refs(record)) assert.ok(ref.startsWith(tag), ref);
    }
  }
});

test('regra de ciclo declarada sem confirmação bloqueia a materialização', () => {
  const build = (account: AccountSizeContractRecord, program = LUCID_FLEX_PROGRAM) =>
    resolveAndMaterialize({ firm: LUCID_TRADING_FIRM, program, account });
  assert.equal(build(LUCID_FLEX_SIZE_RECORDS[1]!).ok, true);

  const unverified = structuredClone(LUCID_FLEX_SIZE_RECORDS[1]!);
  unverified.funded.lockAfterFirstPayout!.status = 'unverified';
  const a = build(unverified);
  assert.ok(!a.ok && a.issues.some((i) => i.includes('lockAfterFirstPayout')));

  const missing = structuredClone(LUCID_DIRECT_SIZE_RECORDS[1]!);
  missing.funded.cycleProfitGoalUsd!.subsequent.value = null;
  const b = build(missing, LUCID_DIRECT_PROGRAM);
  assert.ok(!b.ok && b.issues.some((i) => i.includes('cycleProfitGoalUsd.subsequent')));
});

test('LucidDirect: meta do ciclo é $3.000 no 1º saque e $2.500 depois', () => {
  const at = (profit: number, window: number[], received = 0) =>
    evaluatePayoutEligibility(50_000 + profit, steps(...window), direct, undefined, undefined, paid(received));
  // 5 × 500 passa nos 20% e no mínimo de $500, mas não na meta do 1º ciclo.
  const short = at(2500, [500, 500, 500, 500, 500]);
  assert.equal(short.isEligible, false);
  assert.equal(short.blockedReasons.length, 1);
  assert.match(short.blockedReasons[0]!, /meta contratual do ciclo/);
  assert.equal(at(3000, [600, 600, 600, 600, 600]).isEligible, true);
  // Mesmo ciclo de $2.500 depois de um saque: elegível.
  assert.equal(at(3500, [500, 500, 500, 500, 500], 1800).isEligible, true);
  // Saldo acumulado alto não substitui a meta do ciclo.
  assert.equal(at(6000, [499, 499, 499, 499, 499], 1800).isEligible, false);

  const incomplete = structuredClone(direct);
  incomplete.fundedRules.cycleProfitGoalUsd!.first.value = null;
  const blocked = evaluatePayoutEligibility(56_000, steps(1200, 1200, 1200, 1200, 1200), incomplete);
  assert.match(blocked.blockedReasons.join(), /Meta de lucro do ciclo de saque ausente/);
});

test('LucidPro: após um saque, os 40% valem sobre o ciclo e não sobre o acumulado', () => {
  // Acumulado 3.500; ciclo de 1.000 com um dia de 600 (60%).
  const result = evaluatePayoutEligibility(53_500, steps(600, 200, 200), pro, undefined, undefined, paid(1800));
  assert.equal(result.consistencyRatioPct, 60);
  assert.equal(result.isEligible, false);
  // O mesmo histórico numa regra por saldo acumulado passaria (17%): a Flex nem tem consistência.
  const flexWindow = evaluatePayoutEligibility(53_500, steps(600, 200, 200, 200, 200), flex);
  assert.equal(flexWindow.consistencyLimitPct, null);
  assert.equal(flexWindow.isEligible, true);
});

test('piso após o 1º saque: Flex, Pro, Funding Pips e Topstep divergem no mesmo caminho', () => {
  const floor = (p: PropFirmPreset, hwm: number) =>
    computePhaseDrawdownFloor(
      p.accountSize,
      p.fundedRules.maxDrawdown.amountUsd.value!,
      p.fundedRules.maxDrawdown,
      hwm,
      true,
    );
  assert.equal(floor(flex, 51_000), 50_100); // trava em +$100 mesmo com pico baixo
  assert.equal(floor(pro, 51_000), 49_000); // segue o trailing
  assert.equal(floor(topstep, 51_000), 50_000); // MLL = $0
  assert.equal(floor(fp, 101_000), 90_000); // estático de 10%
});

test('Monte Carlo consome as metas de ciclo e é determinístico', () => {
  const arb: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 2000,
    evaluationFeeUsd: 515,
    activationFeeUsd: 0,
    additionalProfitUsd: 150,
    totalTargetUsd: 3000,
    payoutGrossProfitUsd: 2000,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  };
  const hedge = calculateArbitrage(arb).hedgeFactor;
  const run = (p: PropFirmPreset) => runMonteCarloSimulation(p, arb, hedge, { numRuns: 500, seed: 20261222 });
  const withoutGoal = structuredClone(direct);
  delete withoutGoal.fundedRules.cycleProfitGoalUsd;

  const strict = run(direct);
  assert.deepEqual(run(direct), strict);
  assert.ok(strict.payoutCount > 0);
  assert.ok(strict.avgPayoutsPerRun < run(withoutGoal).avgPayoutsPerRun);
});

test('daily loss da Funding Pips parte do maior entre saldo e equity também no lifecycle', () => {
  const run = (firm: PropFirmPreset, pnl: number) => {
    const account: LifecycleAccountConfig = {
      accountId: 'A',
      firm,
      initialPhase: 'funded',
      initialBalanceUsd: 100_000,
      initialEquityUsd: 98_000, // $2.000 de prejuízo aberto na virada
    };
    return runContractualLifecycleSimulation({ accounts: [account], scenarios: [day('d1', { A: { dailyPnlUsd: pnl } })] });
  };
  assert.equal(run(fp, -2999).steps[0]!.dailyLossUsedUsd, 4999);
  assert.equal(run(fp, -2999).terminalAccounts.A!.status, 'active');
  assert.equal(run(fp, -3000).terminalAccounts.A!.status, 'breached'); // 5% de 100K

  const equityBased = structuredClone(fp);
  equityBased.fundedRules.dailyLossLimit.methodology = 'equity_based';
  assert.equal(run(equityBased, -3000).terminalAccounts.A!.status, 'active');
});

test('dia do saque: o valor sacado não conta como daily loss na mesma sessão', () => {
  const account: LifecycleAccountConfig = {
    accountId: 'A',
    firm: direct,
    initialPhase: 'funded',
    initialBalanceUsd: 52_400,
    initialCumulativeProfitUsd: 2400,
    initialHighWaterMarkUsd: 52_400,
    initialPriorDailyPnlUsd: [600, 600, 600, 600],
  };
  const result = runContractualLifecycleSimulation({
    accounts: [account],
    scenarios: [
      day('d5', { A: { dailyPnlUsd: 600, realizedPayoutUsd: 1800 } }),
      day('d5', { A: { dailyPnlUsd: -100 } }),
      day('d6', { A: { dailyPnlUsd: -100 } }),
    ],
  });
  assert.equal(result.steps[0]!.realizedPayoutUsd, 1800);
  assert.equal(result.steps[1]!.dailyLossUsedUsd, 0); // +600 −100 no dia
  assert.equal(result.steps[2]!.dailyLossUsedUsd, 100);
});

test('lifecycle: aprovar a avaliação abre conta nova, sem levar o lucro junto', () => {
  const run = (firm: PropFirmPreset, ...pnls: number[]) =>
    runContractualLifecycleSimulation({
      freshAccountPerPhase: true,
      accounts: [{ accountId: 'A', firm, initialPhase: 'evaluation_phase_1' }],
      scenarios: pnls.map((pnl, i) => day(`d${i + 1}`, { A: { dailyPnlUsd: pnl } })),
    });

  // 1 etapa: do dia da aprovação direto para a funded, sem Fase 2 fantasma.
  for (const firm of [pro, flex, topstep]) {
    const { steps, transitions } = run(firm, 1000, 1000, 1100, 100, 100);
    assert.equal(steps[2]!.balanceUsd, 53_100, firm.id);
    assert.deepEqual(
      steps.slice(3).map((s) => [s.phase, s.balanceUsd, s.contractualPayoutOpportunityUsd]),
      [
        ['funded', 50_100, 0],
        ['funded', 50_200, 0],
      ],
      firm.id,
    );
    assert.equal(transitions.at(-1)!.reason, 'single_phase_program', firm.id);
  }

  // 2 etapas: os $900 da Fase 1 não pagam a meta de $500 da Fase 2.
  const std = preset('funding-pips-std-10k');
  const twoStep = run(std, 300, 300, 300, 100, 100, 100, 200, 50);
  assert.deepEqual(
    twoStep.steps.slice(3).map((s) => s.phase),
    ['evaluation_phase_2', 'evaluation_phase_2', 'evaluation_phase_2', 'funded', 'funded'],
  );
  assert.equal(twoStep.steps.at(-1)!.balanceUsd, 10_050);

  // O Monte Carlo do portfólio repassa a opção ao lifecycle.
  const terminalBalance = (freshAccountPerPhase: boolean) =>
    runPathDependentPortfolioMonteCarlo({
      accounts: [{ accountId: 'A', firm: std, initialPhase: 'evaluation_phase_1', hedgeRatio: 1 }],
      scenarios: [
        {
          scenarioId: 'win',
          probability: 1,
          marketEvent: 'win',
          outcomes: { A: day('d', { A: { dailyPnlUsd: 300 } }).accounts.A!.outcome },
          accountPaths: { A: { sessionId: 'd', sessionIdByPeriod: ['1', '2', '3', '4'] } },
        },
      ],
      iterations: 1,
      horizonPeriods: 4,
      seed: 1,
      availableCashUsd: 0,
      samplePathCount: 1,
      freshAccountPerPhase,
    }).samplePaths[0]!.terminalAccountBalanceUsd.A;
  assert.deepEqual([terminalBalance(false), terminalBalance(true)], [11_200, 10_300]);
});

test('lifecycle troca para a meta do 2º ciclo depois do saque', () => {
  const run = (daily: number) =>
    runContractualLifecycleSimulation({
      accounts: [{ accountId: 'A', firm: direct, initialPhase: 'funded' }],
      scenarios: [600, 600, 600, 600, 600, daily, daily, daily, daily, daily].map((pnl, i) =>
        day(`d${i + 1}`, { A: { dailyPnlUsd: pnl, realizedPayoutUsd: i === 4 ? 1800 : 0 } }),
      ),
    });
  const opportunities = run(500).steps.map((s) => s.contractualPayoutOpportunityUsd);
  assert.deepEqual(opportunities.map((v) => v > 0), [...Array(4).fill(false), true, ...Array(4).fill(false), true]);
  assert.equal(run(499).steps.at(-1)!.contractualPayoutOpportunityUsd, 0);
});

test('CSV e JSON levam a situação do hedge de cada firma', () => {
  const sims = ['Lucid Trading', 'Funding Pips', 'Topstep', 'FTMO'].map(
    (firmName): SavedSimulation => ({
      id: firmName,
      createdAt: '2026-12-22T00:00:00.000Z',
      firmName,
      firmModel: 'm',
      arbitrageInputs: {
        hedgeFactorMode: 'include_dd',
        drawdownUsd: 2000,
        evaluationFeeUsd: 100,
        activationFeeUsd: 0,
        additionalProfitUsd: 0,
        totalTargetUsd: 3000,
        payoutGrossProfitUsd: 1000,
        profitSplitPct: 90,
        refundOnFirstPayout: false,
      },
      hedgeFactor: 1,
      scenarioANet: 0,
      scenarioBFirstNet: 0,
      instrumentId: 'US100',
      propFirmLot: 1,
      brokerHedgeLot: 1,
      requiredEquityUsd: 0,
      realDepositUsd: 0,
      bonusPct: 100,
    }),
  );
  const statuses = ['PROHIBITED', 'PROHIBITED', 'NOT_AUTHORIZED', 'UNVERIFIED'];
  const csv = exportSimulationsToCsv(sims).trim().split('\n').slice(1);
  statuses.forEach((status, i) => assert.match(csv[i]!, new RegExp(`"?${status}"?,`)));
  assert.deepEqual(classifySimulations(sims).map((r) => r.ratings.hedgingStatus), statuses);
});

test('lifecycle roda a fase funded de todos os presets das três firmas', () => {
  // Ciclo 0 ("no fixed payout window") é valor contratual; ausente continua bloqueando.
  for (const firm of FIRMS.flatMap(ofFirm)) {
    const run = (f: PropFirmPreset) =>
      runContractualLifecycleSimulation({
        accounts: [{ accountId: 'A', firm: f, initialPhase: 'funded' }],
        scenarios: [day('d1', { A: { dailyPnlUsd: 100 } })],
      });
    assert.equal(run(firm).terminalAccounts.A!.status, 'active', firm.id);
    const unknown = structuredClone(firm);
    unknown.fundedRules.payoutCycleDays.value = null;
    assert.throws(() => run(unknown), /payoutCycleDays is missing/, firm.id);
  }
});

test('portfólio abre com o preset ativo, inclusive os sem janela fixa de saque', () => {
  for (const active of [direct, pro, flex, fp, topstep]) {
    const markup = renderToStaticMarkup(
      createElement(PortfolioQuantModule, {
        firms: [...BASE_CATALOG],
        activeFirm: active,
        arbitrageInputs: {
          hedgeFactorMode: 'include_dd',
          drawdownUsd: active.maxDrawdownUsd,
          evaluationFeeUsd: active.evaluationFeeUsd,
          activationFeeUsd: 0,
          additionalProfitUsd: 150,
          totalTargetUsd: 3000,
          payoutGrossProfitUsd: 2000,
          profitSplitPct: active.profitSplitPct,
          refundOnFirstPayout: false,
        },
        hedgeFactor: 1,
        onConsultIntent: () => {},
      }),
    );
    assert.match(markup, new RegExp(`<option value="${active.id}" selected`), active.id);
  }
  // Tela com contas de várias firmas: a marca diz de qual delas é.
  const tag = renderToStaticMarkup(createElement(HedgeStatusTag, { firmId: fp.firmId, firmName: fp.name }));
  assert.match(tag, /Funding Pips: Hedge proibido/);
});

test('choque comum em três contas: cada uma quebra pela própria regra', () => {
  const accounts: LifecycleAccountConfig[] = [
    { accountId: 'lucid', firm: direct, initialPhase: 'funded' },
    { accountId: 'fp', firm: fp, initialPhase: 'funded' },
    { accountId: 'topstep', firm: topstep, initialPhase: 'funded' },
  ];
  const run = (pnl: number) =>
    runContractualLifecycleSimulation({
      accounts,
      scenarios: [day('d1', { lucid: { dailyPnlUsd: pnl }, fp: { dailyPnlUsd: pnl }, topstep: { dailyPnlUsd: pnl } })],
    }).terminalAccounts;
  const statuses = (pnl: number) => {
    const t = run(pnl);
    return [t.lucid!.status, t.fp!.status, t.topstep!.status];
  };
  // −1.200: DLL da Lucid é suave (pausa o dia); ninguém encerra.
  assert.deepEqual(statuses(-1200), ['active', 'active', 'active']);
  // −2.000 (100% de correlação): Lucid e Topstep caem pelo MLL; a de 100K segue.
  // DLL suave da Lucid corta em $1.200 e preserva o saldo; Topstep quebra no MLL.
  assert.deepEqual(statuses(-2000), ['active', 'active', 'breached']);
  // −5.000: a Funding Pips cai pelo daily loss, antes dos 10%.
  assert.deepEqual(statuses(-5000), ['active', 'breached', 'breached']); // Lucid: DLL soft; FP/Topstep: hard breach
});

test('situação do hedge: proibido na Lucid e na FP, não autorizado na Topstep, não verificado nas demais', () => {
  for (const firmId of FIRMS) {
    const policy = findHedgingPolicy(firmId)!;
    const [status, badge] =
      firmId === 'topstep' ? ['NOT_AUTHORIZED', 'Hedge não autorizado'] : ['PROHIBITED', 'Hedge proibido'];
    assert.equal(policy.status, status);
    assert.ok(policy.sourceUrls.length > 0 && policy.openQuestion.length > 0);
    assert.ok(getPolicyBadges(firmId).includes(badge!));
    assert.ok(getFirmPolicyAlert(firmId));
    for (const p of ofFirm(firmId)) {
      const permits = p.evaluationRules.permittedStrategies.filter((s) => /hedg|arbitrag/i.test(s) && !/proib/i.test(s));
      assert.deepEqual(permits, [], p.id);
      assert.equal(hedgingStatusByFirmName(p.name), status, p.name);
      assert.ok(assessEconomicCompatibility(p).materialGaps.includes('lifecycle.hedge_authorization'), p.id);
    }
  }
  const others = BASE_CATALOG.filter((p) => !(FIRMS as readonly string[]).includes(p.firmId));
  for (const p of others) {
    assert.equal(findHedgingPolicy(p.firmId), undefined, p.firmId);
    assert.equal(hedgingStatusByFirmName(p.name), 'UNVERIFIED', p.name);
  }
  // Nome personalizado mantém o aviso; semelhança de texto não.
  assert.ok(findHedgingPolicy('minha-lucid-pro') && findHedgingPolicy('fundingpips-10k'));
  assert.equal(findHedgingPolicy('lucidity-capital'), undefined);
});

test('a restrição do Brasil continua só na Topstep', () => {
  assert.equal(getPolicyBadges('topstep').length, 2);
  assert.deepEqual(getPolicyBadges('lucid-trading'), ['Hedge proibido']);
  assert.deepEqual(getPolicyBadges('funding-pips'), ['Hedge proibido']);
});

test('as lacunas do modelo são por programa, nunca emprestadas', () => {
  const ids = (p: PropFirmPreset | string) => getModelCoverage(p).flatMap((c) => c.materialId ?? []);
  assert.ok(ids(flex).includes('flex_scaling') && !ids(flex).includes('soft_dll_flatten'));
  assert.ok(ids(pro).includes('soft_dll_flatten') && !ids(pro).includes('flex_scaling'));
  assert.ok(ids(direct).includes('soft_dll_flatten'));
  assert.ok(!ids(preset('lucid-trading-luciddirect-25k')).includes('soft_dll_flatten')); // 25K: None
  // Sem programa identificado, só o que é comum à firma.
  assert.deepEqual(ids('lucid-trading'), ['hedge_authorization', 'contract_limits']);
  assert.ok(ids(fp).includes('alternative_payout_cycles') && !ids(fp).includes('realtime_mll'));
  assert.match(getModelGapsNotice(flex)!, /Só em parte: Scaling Plan do LucidFlex/);
  for (const firm of [flex, pro, direct, fp, topstep]) {
    assert.equal(assessEconomicCompatibility(firm).overall, 'compatible_with_limitations', firm.id);
  }
});

test('registro legado lucid-50k-flex: números intactos, divergência visível', () => {
  const legacy = preset('lucid-50k-flex');
  assert.equal(legacy.fundedRules.maxDrawdown.methodology, 'static');
  assert.equal(legacy.evaluationRules.consistency.methodology, 'none');
  assert.equal(legacy.minTradingDays, 0);
  assert.equal(validateFirmContract(legacy).isCompleteForSimulation, true);
  assert.match(legacy.operationalAlert!, /REGISTRO LEGADO/);
  const report = assessEconomicCompatibility(legacy);
  assert.equal(report.overall, 'blocked');
  assert.ok(report.materialGaps.includes('drawdown.legacy_contract_divergence'));
});

test('Funding Pips: preset e programa concordam sobre notícias; Standard e Pro seguem distintos', () => {
  for (const program of FUNDING_PIPS_PROGRAMS) {
    assert.equal(program.sharedRules.newsTradingRestricted!.value, true);
  }
  for (const p of ofFirm('funding-pips')) {
    assert.equal(p.evaluationRules.newsTradingRestricted, true, p.id);
    assert.equal(p.verificationStatus, 'unverified', p.id); // sem promoção
    assert.equal(p.fundedRules.dailyLossLimit.methodology, 'max_balance_equity');
    assert.doesNotMatch(p.operationalAlert!, /não é implementada/);
  }
  const pro100 = preset('funding-pips-pro-100k');
  assert.deepEqual(
    [fp, pro100].map((p) => [p.maxDrawdownUsd, p.dailyLossLimitUsd, p.phase1TargetUsd, p.phase2TargetUsd]),
    [[10_000, 5000, 8000, 5000], [6000, 3000, 6000, 6000]],
  );
});

test('catálogo salvo: permissão de hedge sai, registro da proibição fica', () => {
  const legacy = structuredClone(preset('lucid-lucidflex-25k'));
  legacy.evaluationRules.permittedStrategies = ['Hedge externo compatível com EOD', 'Futuros'];
  const { firms } = migrateFirmsCatalog([legacy, structuredClone(fp)], CURRENT_CATALOG_VERSION);
  assert.deepEqual(firms[0]!.evaluationRules.permittedStrategies, ['Futuros']);
  assert.deepEqual(firms[1], fp);

  const edited = { ...structuredClone(flex), verificationStatus: 'user_assumed' as const };
  assert.match(getEditedPresetNotice(edited)!, /Preset oficial editado/);
});

test('informação ausente num registro antigo não vira permissão de hedge', () => {
  const normalized = normalizePropFirmPreset({ id: 'x', name: 'Outra Mesa', model: 'Y', isCustom: true });
  assert.match(normalized.evaluationRules.permittedStrategies.join(), /não é permissão/);
  assert.doesNotMatch(normalized.evaluationRules.permittedStrategies.join(), /permitida/);
});
