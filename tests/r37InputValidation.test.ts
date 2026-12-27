/**
 * R3.7 · Validação de entrada e segurança numérica.
 *
 * DEFEITOS DO BASELINE (b33960b5 + R3.5/R3.6), todos silenciosos:
 *  - `winRatePct: NaN` atravessava o motor e devolvia E = $0 / SD = $0 —
 *    um número plausível ("risco zero") nascido de uma entrada impossível;
 *  - `winRatePct` era espremido para 5–95, `rewardToRisk` para 0,1–6,
 *    `fundedWinRatePct` para 50–99, `numRuns` para 100–10.000 e `maxDays`
 *    para 15–120: o cenário pedido não era o cenário rodado;
 *  - `NaN`/negativo em taxas, drawdown, custo de execução e histórico de
 *    avisos era trocado por 0, pelo valor da mesa ou por 1;
 *  - campos inteiros aceitavam fração (seed 1,5, runs 1,5, avisos −1);
 *  - o painel da UI mandava `Number('')` = 0: "não informei" virava "zero".
 *
 * CONTRATO NOVO (`src/utils/quant/inputValidation.ts`):
 *  - ausente-opcional ≠ zero explícito ≠ inválido;
 *  - inválido ⇒ `InputValidationError` por campo (código, recebido, faixa) e
 *    NENHUM agregado é produzido (fail-closed, nada chega a média/percentil);
 *  - ajustes legítimos (piso contratual, padrão do motor, piso operacional do
 *    sizing) são aplicados e DIVULGADOS em `notices`, com valor de/para;
 *  - nenhuma premissa de trading nova é introduzida.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';
import { runMonteCarloSimulation } from '../src/utils/quant/monteCarlo.ts';
import { runDailySimulation } from '../src/utils/quant/daily.ts';
import { generateRandomTrajectory } from '../src/utils/quant/trajectories.ts';
import {
  FUNDED_PAYOUT_TARGET_FLOOR_USD,
  InputValidationError,
  INPUT_LIMITS,
  acceptNumber,
  describeValue,
  formatInputIssues,
  isInputValidationError,
  operationalFundedPayoutTargetUsd,
  parseNumericInput,
  resolveMonteCarloInputs,
  validateArbitrageInputs,
  validateDailyInputs,
  type InputIssue,
} from '../src/utils/quant/inputValidation.ts';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const firm = (): PropFirmPreset => {
  const f = withR9FundedRules(BASE_CATALOG.find((x) => x.id === 'ftmo-1step-50k-cfd')!);
  f.evaluationType = 'Instant';
  return f;
};

const arb = (over: Partial<ArbitrageInputs> = {}): ArbitrageInputs => ({
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 5_000,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 2_500,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
  ...over,
});

const BASE_RUN = {
  numRuns: 200,
  seed: 424242,
  journeyMode: 'lifecycle' as const,
  funded101Enabled: false,
  winRatePct: 58,
  rewardToRisk: 0.75,
  minDaysDivisor: 14,
  baseRiskUsd: 100,
};

const MC = (over: Record<string, unknown> = {}, a: ArbitrageInputs = arb()) =>
  runMonteCarloSimulation(firm(), a, 1.1, { ...BASE_RUN, ...over } as never);

/** Erro esperado: `InputValidationError` com o campo e o código pedidos. */
function rejects(run: () => unknown, field: string, code?: InputIssue['code']): InputValidationError {
  try {
    run();
  } catch (error) {
    assert.ok(isInputValidationError(error), `esperava InputValidationError, veio: ${String(error)}`);
    assert.ok(
      error.issues.some((i) => i.field === field && (code === undefined || i.code === code)),
      `esperava issue ${field}/${code ?? '*'}; recebeu ${formatInputIssues(error.issues)}`
    );
    for (const issue of error.issues) {
      assert.ok(issue.label.length > 0, 'todo erro tem rótulo');
      assert.ok(issue.message.length > 0, 'todo erro tem mensagem');
      assert.ok(issue.expected.length > 0, 'todo erro diz o que é aceito');
    }
    return error;
  }
  assert.fail(`deveria rejeitar (campo ${field}), mas rodou`);
}

const colors = (issues: readonly InputIssue[]) =>
  new Set(issues.map((i) => i.code));

// ---------------------------------------------------------------------------
// 1 · Primitivas: nada é arredondado para dentro da faixa
// ---------------------------------------------------------------------------

test('R3.7-1 · acceptNumber: ausente, zero e inválido são coisas diferentes', () => {
  // Ausência OPCIONAL é aceita e devolve undefined (≠ 0).
  const opt: InputIssue[] = [];
  assert.equal(acceptNumber(undefined, { field: 'f', label: 'F', limit: INPUT_LIMITS.winRatePct }, opt), undefined);
  assert.equal(acceptNumber(null, { field: 'f', label: 'F', limit: INPUT_LIMITS.winRatePct }, opt), undefined);
  assert.equal(acceptNumber('   ', { field: 'f', label: 'F', limit: INPUT_LIMITS.winRatePct }, opt), undefined);
  assert.equal(opt.length, 0, 'ausente-opcional não é erro');

  // Ausência OBRIGATÓRIA é erro de campo.
  const req: InputIssue[] = [];
  acceptNumber(undefined, { field: 'f', label: 'F', limit: INPUT_LIMITS.winRatePct, required: true }, req);
  assert.deepEqual(req.map((i) => i.code), ['missing']);

  // Zero explícito é válido onde a faixa permite — e NÃO é tratado como ausente.
  const zero: InputIssue[] = [];
  assert.equal(acceptNumber(0, { field: 'f', label: 'F', limit: INPUT_LIMITS.winRatePct }, zero), 0);
  assert.equal(zero.length, 0);

  // Nada de clamp: 150 não vira 100, −40 não vira 0.
  for (const [value, code] of [
    [150, 'above_maximum'],
    [-40, 'below_minimum'],
    [Number.NaN, 'not_finite'],
    [Infinity, 'not_finite'],
    [-Infinity, 'not_finite'],
    ['abc', 'not_a_number'],
    [true, 'not_a_number'],
    [{}, 'not_a_number'],
    [[1], 'not_a_number'],
    [1.5, 'not_integer'],
  ] as const) {
    const issues: InputIssue[] = [];
    assert.equal(
      acceptNumber(value, { field: 'f', label: 'F', limit: { min: 0, max: 100, integer: true, rationale: 'teste' } }, issues),
      undefined,
      `${describeValue(value)} não pode ser aceito`
    );
    assert.deepEqual(colors(issues), new Set([code]), `${describeValue(value)} → ${code}`);
  }

  // Intervalos abertos: 0 não é um R:R nem um drawdown válido.
  for (const limit of [INPUT_LIMITS.rewardToRisk, INPUT_LIMITS.drawdownUsd, INPUT_LIMITS.baseRiskUsd]) {
    const issues: InputIssue[] = [];
    acceptNumber(0, { field: 'f', label: 'F', limit }, issues);
    assert.deepEqual(issues.map((i) => i.code), ['below_minimum']);
  }

  // Piso operacional do alvo de saque: divulgado, não escondido.
  assert.equal(operationalFundedPayoutTargetUsd(true, 50), 0, '10:1 dimensiona por dia');
  assert.equal(operationalFundedPayoutTargetUsd(false, 50), FUNDED_PAYOUT_TARGET_FLOOR_USD);
  assert.equal(operationalFundedPayoutTargetUsd(false, 2_500), 2_500, 'acima do piso é honrado');
});

test('R3.7-2 · parseNumericInput: vazio ≠ zero, vírgula decimal, texto não numérico', () => {
  assert.equal(parseNumericInput(''), null);
  assert.equal(parseNumericInput('   '), null);
  assert.equal(parseNumericInput('abc'), null);
  assert.equal(parseNumericInput('Infinity'), null, 'Infinity digitado não é número aceito');
  assert.equal(parseNumericInput('NaN'), null);
  assert.equal(parseNumericInput('1e999'), null, 'overflow textual não vira Infinity');
  assert.equal(parseNumericInput('0'), 0, 'zero digitado é zero');
  assert.equal(parseNumericInput(' 58 '), 58);
  assert.equal(parseNumericInput('0,75'), 0.75, 'vírgula decimal pt-BR');
  assert.equal(parseNumericInput('-120'), -120);
  assert.equal(parseNumericInput('.5'), 0.5);
});

// ---------------------------------------------------------------------------
// 2 · Monte Carlo: toda classe de entrada inválida é recusada por campo
// ---------------------------------------------------------------------------

test('R3.7-3 · Monte Carlo rejeita NaN / ±Infinity em cada classe de entrada', () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ['winRatePct', { winRatePct: Number.NaN }, 'options.winRatePct'],
    ['winRatePct ∞', { winRatePct: Infinity }, 'options.winRatePct'],
    ['rewardToRisk', { rewardToRisk: Number.NaN }, 'options.rewardToRisk'],
    ['baseRiskUsd', { baseRiskUsd: Number.NaN }, 'options.baseRiskUsd'],
    ['maxDays', { maxDays: Number.NaN }, 'options.maxDays'],
    ['numRuns', { numRuns: Number.NaN }, 'options.numRuns'],
    ['fundedWinRatePct', { fundedWinRatePct: Number.NaN }, 'options.fundedWinRatePct'],
    ['seed', { seed: Number.NaN }, 'options.seed'],
    ['minDaysDivisor', { minDaysDivisor: Number.NaN }, 'options.minDaysDivisor'],
    ['executionCostPerDayUsd', { executionCostPerDayUsd: Number.NaN }, 'options.executionCostPerDayUsd'],
    ['intradayAdverseOffsetUsd', { intradayAdverseOffsetUsd: Number.NaN }, 'options.intradayAdverseOffsetUsd'],
    ['fundedShortTargetUsd', { fundedShortTargetUsd: Number.NaN }, 'options.fundedShortTargetUsd'],
    ['fundedStopMaxUsd', { fundedStopMaxUsd: Number.NaN }, 'options.fundedStopMaxUsd'],
    ['fundedActiveDaysTarget', { funded101Enabled: true, fundedActiveDaysTarget: Number.NaN }, 'options.fundedActiveDaysTarget'],
    ['payoutCycleHistory.strikeWarnings', { payoutCycleHistory: { strikeWarnings: Number.NaN } }, 'options.payoutCycleHistory.strikeWarnings'],
    ['payoutCycleHistory.bestDay', { payoutCycleHistory: { bestDayBeforeCycleUsd: Infinity } }, 'options.payoutCycleHistory.bestDayBeforeCycleUsd'],
  ];
  for (const [name, over, field] of cases) {
    rejects(() => MC(over), field, 'not_finite');
    void name;
  }
  // Fator de hedge também é entrada: NaN/negativo inverteria o espelho.
  rejects(() => runMonteCarloSimulation(firm(), arb(), Number.NaN, BASE_RUN as never), 'hedgeFactor');
  rejects(() => runMonteCarloSimulation(firm(), arb(), -1, BASE_RUN as never), 'hedgeFactor');
});

test('R3.7-4 · Monte Carlo rejeita negativos, frações, enums e tipos errados', () => {
  for (const [name, over, field, code] of [
    ['winRate 150', { winRatePct: 150 }, 'options.winRatePct', 'above_maximum'],
    ['winRate −40', { winRatePct: -40 }, 'options.winRatePct', 'below_minimum'],
    ['rr 0', { rewardToRisk: 0 }, 'options.rewardToRisk', 'below_minimum'],
    ['rr −2', { rewardToRisk: -2 }, 'options.rewardToRisk', 'below_minimum'],
    ['baseRisk −100', { baseRiskUsd: -100 }, 'options.baseRiskUsd', 'below_minimum'],
    ['numRuns 1,5', { numRuns: 1.5 }, 'options.numRuns', 'not_integer'],
    ['numRuns 0', { numRuns: 0 }, 'options.numRuns', 'below_minimum'],
    ['numRuns 20000', { numRuns: 20_000 }, 'options.numRuns', 'above_maximum'],
    ['maxDays 0', { maxDays: 0 }, 'options.maxDays', 'below_minimum'],
    ['maxDays 5000', { maxDays: 5_000 }, 'options.maxDays', 'above_maximum'],
    ['seed −3', { seed: -3 }, 'options.seed', 'below_minimum'],
    ['seed 1,5', { seed: 1.5 }, 'options.seed', 'not_integer'],
    ['seed 5e9', { seed: 5_000_000_000 }, 'options.seed', 'above_maximum'],
    ['execCost −5', { executionCostPerDayUsd: -5 }, 'options.executionCostPerDayUsd', 'below_minimum'],
    ['adverse −50', { intradayAdverseOffsetUsd: -50 }, 'options.intradayAdverseOffsetUsd', 'below_minimum'],
    ['fundedWR 200', { fundedWinRatePct: 200 }, 'options.fundedWinRatePct', 'above_maximum'],
    ['strikeWarnings −1', { payoutCycleHistory: { strikeWarnings: -1 } }, 'options.payoutCycleHistory.strikeWarnings', 'below_minimum'],
    ['strikeWarnings 1,5', { payoutCycleHistory: { strikeWarnings: 1.5 } }, 'options.payoutCycleHistory.strikeWarnings', 'not_integer'],
    ['journeyMode', { journeyMode: 'lifecycle ' }, 'options.journeyMode', 'not_allowed'],
    ['sizingMode', { sizingMode: 'dd_max' }, 'options.sizingMode', 'not_allowed'],
    ['runSeedStrategy', { runSeedStrategy: 'per-run' }, 'options.runSeedStrategy', 'not_allowed'],
    ['funded101Enabled', { funded101Enabled: 'yes' }, 'options.funded101Enabled', 'wrong_type'],
    ['protectDoubleLoss', { protectDoubleLoss: 1 }, 'options.protectDoubleLoss', 'wrong_type'],
    ['payoutCycleHistory', { payoutCycleHistory: [1] }, 'options.payoutCycleHistory', 'wrong_type'],
  ] as const) {
    rejects(() => MC(over), field, code);
    void name;
  }
});

test('R3.7-5 · arbitragem (drawdown, taxas, split, ciclos) rejeita inválido', () => {
  rejects(() => MC({}, arb({ drawdownUsd: 0 })), 'arbitrage.drawdownUsd', 'below_minimum');
  rejects(() => MC({}, arb({ drawdownUsd: Number.NaN })), 'arbitrage.drawdownUsd', 'not_finite');
  rejects(() => MC({}, arb({ evaluationFeeUsd: Number.NaN })), 'arbitrage.evaluationFeeUsd', 'not_finite');
  rejects(() => MC({}, arb({ evaluationFeeUsd: -10 })), 'arbitrage.evaluationFeeUsd', 'below_minimum');
  rejects(() => MC({}, arb({ monthlySubscriptionUsd: -1 })), 'arbitrage.monthlySubscriptionUsd', 'below_minimum');
  rejects(() => MC({}, arb({ payoutGrossProfitUsd: Number.NaN })), 'arbitrage.payoutGrossProfitUsd', 'not_finite');
  rejects(() => MC({}, arb({ profitSplitPct: 0 })), 'arbitrage.profitSplitPct', 'below_minimum');
  rejects(() => MC({}, arb({ profitSplitPct: 101 })), 'arbitrage.profitSplitPct', 'above_maximum');
  rejects(() => MC({}, arb({ evaluationCycles: 0 })), 'arbitrage.evaluationCycles', 'below_minimum');
  rejects(() => MC({}, arb({ evaluationCycles: 2.5 })), 'arbitrage.evaluationCycles', 'not_integer');
  rejects(() => MC({}, arb({ refundOnPayoutNumber: 0 })), 'arbitrage.refundOnPayoutNumber', 'below_minimum');
  rejects(
    () => MC({}, arb({ hedgeFactorMode: 'include_dd_v2' as never })),
    'arbitrage.hedgeFactorMode',
    'not_allowed'
  );
  // Ausente-opcional na arbitragem herda o contrato — e isso é DIVULGADO.
  const { notices } = validateArbitrageInputs({
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 5_000,
    evaluationFeeUsd: 99,
    payoutGrossProfitUsd: 2_500,
    profitSplitPct: 90,
    refundOnFirstPayout: false,
  } as ArbitrageInputs);
  assert.ok(
    notices.some((n) => n.field === 'arbitrage.activationFeeUsd' && n.message.includes('herdado')),
    'herança do contrato aparece como aviso'
  );
});

test('R3.7-6 · nenhuma simulação inválida produz dinheiro plausível (regressão do NaN)', () => {
  // Baseline: winRatePct NaN ⇒ E = $0 e SD = $0 (parecia "risco zero").
  const error = rejects(() => MC({ winRatePct: Number.NaN }), 'options.winRatePct', 'not_finite');
  assert.ok(!/expectedNetUsd|summary/.test(error.message), 'a mensagem não carrega resultado');
  assert.equal((error as unknown as { summary?: unknown }).summary, undefined);

  // O mesmo seed com entrada VÁLIDA continua produzindo um summary completo.
  const ok = MC({ winRatePct: 58 });
  assert.ok(Number.isFinite(ok.expectedNetUsd));
  assert.ok(Number.isFinite(ok.sampleStdDevUsd));

  // Cenário degenerado VÁLIDO (0% de acerto) é honesto e rotulado: E=0, SD=0 e
  // um aviso `degenerate` — não se confunde com entrada inválida.
  const zero = MC({ winRatePct: 0 });
  const zeroResolved = resolveMonteCarloInputs(
    firm(),
    arb(),
    1.1,
    { ...BASE_RUN, winRatePct: 0 } as never,
    { fundedContractMinDays: 1 }
  );
  assert.ok(zeroResolved.notices.some((n) => n.kind === 'degenerate' && n.field === 'options.winRatePct'));
  assert.equal(zero.sampleStdDevUsd, 0, 'cenário determinístico é determinístico');
  assert.ok(Number.isFinite(zero.expectedNetUsd));
});

// ---------------------------------------------------------------------------
// 3 · Clamps removidos: o cenário pedido é o cenário rodado
// ---------------------------------------------------------------------------

test('R3.7-7 · numRuns e maxDays são honrados (não promovidos/rebaixados)', () => {
  assert.equal(MC({ numRuns: 60 }).numRuns, 60, 'antes: 100');
  assert.equal(MC({ numRuns: 20 }).numRuns, 20, 'antes: 100');
  assert.equal(MC({ numRuns: 1 }).numRuns, 1, 'uma jornada é uma jornada');
  assert.equal(MC({ maxDays: 1 }).horizonDays, 1, 'antes: 15');
  assert.equal(MC({ maxDays: 200 }).horizonDays, 200, 'antes: 120');
  assert.equal(MC({ maxDays: 3650 }).horizonDays, 3_650, 'teto de recurso declarado');
  // E sem clamp: 1 dia não pode ser a média de 15 dias.
  assert.notEqual(MC({ maxDays: 1 }).expectedNetUsd, MC({ maxDays: 15 }).expectedNetUsd);
});

test('R3.7-8 · win rate 0–100 e funded win rate sem piso de 50%', () => {
  const e = (winRatePct: number) => MC({ winRatePct }).expectedNetUsd;
  assert.notEqual(e(98), e(95), '98% não vira 95%');
  assert.notEqual(e(2), e(5), '2% não vira 5%');
  assert.equal(e(0), MC({ winRatePct: 0 }).expectedNetUsd, '0% é executável');
  assert.equal(e(100), MC({ winRatePct: 100 }).expectedNetUsd, '100% é executável');
  // Antes: fundedWinRatePct 20 era promovido a 50. Agora é avaliado como 20.
  const f = (fundedWinRatePct: number) =>
    MC({ funded101Enabled: true, fundedWinRatePct }).expectedNetUsd;
  assert.notEqual(f(20), f(50), '20% ≠ 50%');
  assert.notEqual(f(99), f(100), '99% ≠ 100%');
});

test('R3.7-9 · R:R 20 é 20 (antes: teto escondido em 6)', () => {
  const e = (rewardToRisk: number) =>
    MC({ sizingMode: 'dd_max_rr', rewardToRisk }).expectedNetUsd;
  const e6 = e(6);
  const e20 = e(20);
  assert.equal(e6, -138_500, 'pino: o R:R 6 continua exatamente o de antes');
  assert.equal(e20, -461_666.66, 'pino: R:R 20 deixou de ser 6');
  assert.notEqual(e6, e20);
});

test('R3.7-10 · drawdown < $50 é usado como pedido (antes: promovido a 50)', () => {
  // Na fase de avaliação o DD dimensiona o SL do dia: $10 vira $10. Conta de
  // avaliação (não-Instant) para que o DD tenha efeito observável.
  const evalFirm = withR9FundedRules(BASE_CATALOG.find((x) => x.id === 'ftmo-1step-50k-cfd')!);
  const small = runMonteCarloSimulation(evalFirm, arb({ drawdownUsd: 10, evaluationFeeUsd: 99 }), 1.1, BASE_RUN as never);
  const promoted = runMonteCarloSimulation(evalFirm, arb({ drawdownUsd: 50, evaluationFeeUsd: 99 }), 1.1, BASE_RUN as never);
  assert.equal(small.expectedNetUsd, -5_389.45, 'pino: DD $10 avaliado como $10');
  assert.equal(promoted.expectedNetUsd, -1_473.45, 'pino: DD $50 avaliado como $50');
  assert.notEqual(small.expectedNetUsd, promoted.expectedNetUsd);
});

// ---------------------------------------------------------------------------
// 4 · Ajustes divulgados (não silenciosos)
// ---------------------------------------------------------------------------

test('R3.7-11 · padrões e pisos contratuais voltam como avisos com valor de/para', () => {
  const resolved = resolveMonteCarloInputs(firm(), arb(), 1.1, {} as never, {
    fundedContractMinDays: 4,
  });
  assert.deepEqual(resolved.issues, [], 'ausências opcionais não são erros');
  const byField = new Map(resolved.notices.map((n) => [n.field, n]));
  assert.equal(byField.get('options.winRatePct')?.to, '58', 'padrão heurístico divulgado');
  assert.equal(byField.get('options.rewardToRisk')?.to, '0.75');
  assert.equal(byField.get('options.numRuns')?.to, '1000');
  assert.equal(byField.get('options.fundedWinRatePct')?.to, '92');
  assert.ok(resolved.notices.every((n) => n.kind === 'default' || n.kind === 'contract'));

  // Piso CONTRATUAL: dias ativos abaixo do mínimo da conta são elevados e o
  // valor pedido permanece visível.
  const floor = resolveMonteCarloInputs(
    firm(),
    arb(),
    1.1,
    { funded101Enabled: true, fundedActiveDaysTarget: 2 } as never,
    { fundedContractMinDays: 4 }
  );
  const notice = floor.notices.find((n) => n.field === 'options.fundedActiveDaysTarget');
  assert.equal(notice?.kind, 'contract');
  assert.equal(notice?.from, '2');
  assert.equal(notice?.to, '4');
  assert.equal(floor.inputs.fundedActiveDaysTarget, 4);
});

test('R3.7-12 · arbitragem ausente NÃO vira zero: é erro estrutural', () => {
  const issues: InputIssue[] = [];
  const r = validateArbitrageInputs(null);
  issues.push(...r.issues);
  assert.deepEqual(issues.map((i) => i.code), ['missing']);
  assert.equal(issues[0]!.field, 'arbitrage');
});

// ---------------------------------------------------------------------------
// 5 · Simulação diária
// ---------------------------------------------------------------------------

test('R3.7-13 · diário rejeita dias impossíveis e aceita os válidos sem mudar números', () => {
  const f = firm();
  const a = arb();
  const ok = [{ id: 'd1', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0 }];
  const good = runDailySimulation(ok, f, a, 1.1, false);
  // Pino do replay válido: 1 dia de +$100, sem taxas, hedge ligado, F = 1,1.
  assert.equal(good.finalNetOutcomeUsd, 0, 'pino: replay válido inalterado');
  assert.equal(
    runDailySimulation(ok, f, arb({ evaluationFeeUsd: 99 }), 1.1, false).finalNetOutcomeUsd,
    -99,
    'pino: taxa de avaliação é o único fluxo de caixa negativo aqui'
  );

  for (const [entries, field, code] of [
    [[{ id: 'd', mesaPnlUsd: Number.NaN, intradayPeakOffsetUsd: 0 }], 'entries[0].mesaPnlUsd', 'not_finite'],
    [[{ id: 'd', mesaPnlUsd: Infinity, intradayPeakOffsetUsd: 0 }], 'entries[0].mesaPnlUsd', 'not_finite'],
    [[{ id: 'd', mesaPnlUsd: undefined, intradayPeakOffsetUsd: 0 }], 'entries[0].mesaPnlUsd', 'missing'],
    [[{ id: 'd', mesaPnlUsd: '100', intradayPeakOffsetUsd: 0 }], 'entries[0].mesaPnlUsd', 'not_a_number'],
    [[{ id: 'd', mesaPnlUsd: 100, intradayPeakOffsetUsd: -50 }], 'entries[0].intradayPeakOffsetUsd', 'below_minimum'],
    [[{ id: 'd', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: -1 }], 'entries[0].intradayAdverseOffsetUsd', 'below_minimum'],
    [[{ id: 'd', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, commissionAndFeesUsd: -1 }], 'entries[0].commissionAndFeesUsd', 'below_minimum'],
    [[{ id: 'd', mesaPnlUsd: 100, intradayPeakOffsetUsd: 0, strikeWarningsToDate: 1.5 }], 'entries[0].strikeWarningsToDate', 'not_integer'],
    [[null], 'entries[0]', 'wrong_type'],
  ] as const) {
    rejects(() => runDailySimulation(entries as never, f, a, 1.1, false), field, code);
  }
  rejects(() => runDailySimulation(ok, f, a, Number.NaN, false), 'hedgeFactor', 'not_finite');
  rejects(() => runDailySimulation(ok, f, a, 1.1, false, undefined, true, false, -5), 'executionCostPerDayUsd', 'below_minimum');
  rejects(
    () => runDailySimulation(ok, f, a, 1.1, false, { enabled: true, activeDaysTarget: 5, shortTargetUsd: 0 }),
    'funded101.shortTargetUsd',
    'below_minimum'
  );
  // Lista vazia é legítima (nenhum dia) — não é erro de entrada.
  const empty = runDailySimulation([], f, a, 1.1, false);
  assert.equal(empty.totalDays, 0);
});

test('R3.7-14 · gerador de trajetória aleatória é fail-closed e não clampa', () => {
  const f = firm();
  const a = arb();
  const base = { seed: 7, winRatePct: 58, rewardToRisk: 0.75, minDaysDivisor: 14, baseRiskUsd: 100 };
  const ok = generateRandomTrajectory(f, a, 1.1, base);
  assert.ok(ok.length > 0);
  assert.deepEqual(generateRandomTrajectory(f, a, 1.1, base), ok, 'mesmo seed ⇒ mesma trajetória');
  for (const [over, field, code] of [
    [{ winRatePct: Number.NaN }, 'options.winRatePct', 'not_finite'],
    [{ winRatePct: 150 }, 'options.winRatePct', 'above_maximum'],
    [{ rewardToRisk: 0 }, 'options.rewardToRisk', 'below_minimum'],
    [{ fundedWinRatePct: 200 }, 'options.fundedWinRatePct', 'above_maximum'],
    [{ minDaysDivisor: 0 }, 'options.minDaysDivisor', 'below_minimum'],
    [{ seed: 1.5 }, 'options.seed', 'not_integer'],
  ] as const) {
    rejects(() => generateRandomTrajectory(f, a, 1.1, { ...base, ...over } as never), field, code);
  }
  // Win rate 0% não é mais espremido para 5%: na FASE DE AVALIAÇÃO a
  // trajetória muda de fato (0% = nenhum dia vencedor; antes 0 e 2 eram o
  // mesmo cenário de 5%).
  const evalFirm = withR9FundedRules(BASE_CATALOG.find((x) => x.id === 'ftmo-1step-50k-cfd')!);
  const genEval = (winRatePct: number) =>
    generateRandomTrajectory(evalFirm, a, 1.1, { ...base, winRatePct } as never);
  assert.notDeepEqual(genEval(0), genEval(2), '0% ≠ 5% (piso antigo)');
  assert.notDeepEqual(genEval(58), genEval(98), '98% ≠ 95% (teto antigo)');
});

// ---------------------------------------------------------------------------
// 6 · UI: erro por campo, vazio ≠ zero, nada é calculado
// ---------------------------------------------------------------------------

const { NumericField, InputIssuesPanel } = await import('../src/components/validation/InputIssuesPanel');

test('R3.7-15 · NumericField: campo vazio é erro visível, não zero', () => {
  const empty = renderToStaticMarkup(
    NumericField({ id: 'f', label: 'Win Rate', raw: '', onRawChange: () => {} })
  );
  assert.match(empty, /informe um número/);
  assert.match(empty, /aria-invalid="true"/);
  const text = renderToStaticMarkup(
    NumericField({ id: 'f', label: 'Win Rate', raw: 'abc', onRawChange: () => {} })
  );
  assert.match(text, /não é um número/);
  const zero = renderToStaticMarkup(
    NumericField({ id: 'f', label: 'Win Rate', raw: '0', onRawChange: () => {} })
  );
  assert.doesNotMatch(zero, /não é um número|informe um número/, 'zero digitado é válido');
  assert.match(zero, /value="0"/);
});

test('R3.7-16 · painel mostra campo, código, faixa aceita e os ajustes divulgados', () => {
  const html = renderToStaticMarkup(
    InputIssuesPanel({
      issues: [
        {
          field: 'options.winRatePct',
          label: 'Win rate (avaliação)',
          code: 'not_finite',
          message: 'NaN não é um número finito',
          received: 'NaN',
          expected: '0 a 100',
        },
      ],
      notices: [
        {
          field: 'options.fundedActiveDaysTarget',
          label: 'Dias ativos alvo',
          message: 'elevado ao mínimo contratual',
          from: '2',
          to: '4',
          kind: 'contract',
        },
      ],
    })
  );
  assert.match(html, /data-testid="input-issues-panel"/);
  assert.match(html, /data-field="options\.winRatePct"/);
  assert.match(html, /não finito/);
  assert.match(html, /aceito: 0 a 100/);
  assert.match(html, /data-kind="contract"/);
  assert.match(html, /2 → 4/);
  assert.doesNotMatch(html, /expectedNetUsd/, 'painel de erro não mostra resultado');
});

test('R3.7-17 · limite e formatação expostos de forma consistente', () => {
  assert.equal(INPUT_LIMITS.numRuns.min, 1);
  assert.equal(INPUT_LIMITS.numRuns.max, 10_000);
  assert.equal(INPUT_LIMITS.maxDays.max, 3_650);
  assert.equal(INPUT_LIMITS.winRatePct.min, 0);
  assert.equal(INPUT_LIMITS.winRatePct.max, 100);
  const msg = formatInputIssues([
    { field: 'a.b', label: 'A', code: 'not_integer', message: 'não inteiro', expected: 'inteiro' },
  ]);
  assert.equal(msg, 'a.b (not_integer): não inteiro');
  const issues = validateDailyInputs({
    entries: [{ id: 'x', mesaPnlUsd: 1, intradayPeakOffsetUsd: 0 }],
    hedgeFactor: 1,
    arbitrageInputs: arb(),
  }).issues;
  assert.deepEqual(issues, [], 'entrada válida não gera erro');
});
