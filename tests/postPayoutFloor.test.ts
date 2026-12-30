/**
 * Piso da conta funded depois do saque: quem recomeça, quem trava e o que aciona
 * a trava. Regra oficial, fonte e dúvidas de cada programa em
 * docs/audit/post-payout-drawdown-contractual-verification.md.
 *
 * Os caminhos são sintéticos. O piso esperado é refeito aqui (`referenceFloor`),
 * a partir da tabela abaixo, sem usar a função do motor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { ArbitrageInputs, MonteCarloRunLedger, MonteCarloSummary, PropFirmPreset } from '../src/types/quant.ts';
import { formToPreset, presetToForm } from '../src/components/PropFirmsModule.tsx';
import { getEditedPresetNotice } from '../src/data/firmPolicies.ts';
import { migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import { runContractualLifecycleSimulation, type LifecycleScenario } from '../src/utils/contractualLifecycleEngine.ts';
import {
  computePhaseDrawdownFloor,
  describeFundedFloorRule,
  evaluatePayoutEligibility,
  peakAfterPayout,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';
import { R9_FUNDED_RULES, withR9FundedRules } from './fixtures/fundedRulesBeforeFloorCorrection.ts';

const FTMO = 'ftmo-1step-50k-cfd';
const FXIFY = 'fxify-futures-expert-50k';
const PREMIER = 'fff-premier-plus-eod-50k';
const PRIME = 'fff-prime-50k';
const ALPHA = 'alpha-futures-zero-50k';
const ELITE = 'elite-trader-1step-50k';
const APEX_25K = 'apex-25k-eod';
const APEX_50K = 'apex-50k-eod-pa';
const UPROFIT = 'uprofit-day-eod-50k';
const BULENOX_25K = 'bulenox-momentum-25k';

interface FloorCase {
  drawdownUsd: number;
  lockUsd?: number;
  /** 'peak' = o pico leva o piso até a trava; 'first_payout' = isso, ou o 1º saque. */
  trigger: 'peak' | 'first_payout' | 'realized_profit' | 'reset_each_payout';
}
const FLOORS: Record<string, FloorCase> = {
  [FTMO]: { drawdownUsd: 5000, trigger: 'reset_each_payout' },
  [FXIFY]: { drawdownUsd: 2500, lockUsd: 50_000, trigger: 'first_payout' },
  [PREMIER]: { drawdownUsd: 1500, lockUsd: 50_000, trigger: 'first_payout' },
  [PRIME]: { drawdownUsd: 2000, lockUsd: 50_000, trigger: 'peak' },
  [ALPHA]: { drawdownUsd: 2000, lockUsd: 50_000, trigger: 'peak' },
  [UPROFIT]: { drawdownUsd: 2000, lockUsd: 50_000, trigger: 'peak' },
  [APEX_25K]: { drawdownUsd: 1000, lockUsd: 25_100, trigger: 'peak' },
  [APEX_50K]: { drawdownUsd: 2000, lockUsd: 50_100, trigger: 'peak' },
  [ELITE]: { drawdownUsd: 2000, lockUsd: 50_100, trigger: 'realized_profit' },
};

const cents = (value: number) => Math.round(value * 100) / 100;
const days = (count: number, pnl: number): number[] => Array<number>(count).fill(pnl);
const catalog = (id: string): PropFirmPreset => structuredClone(BASE_CATALOG.find((f) => f.id === id)!);
const funded = (id: string): PropFirmPreset => ({ ...catalog(id), evaluationType: 'Instant' });

/** Piso depois do fechamento, pela regra publicada. `peak` já é o do ciclo atual. */
function referenceFloor(rule: FloorCase, peakUsd: number, hasPaidOut: boolean): number {
  if (rule.trigger === 'first_payout' && hasPaidOut) return rule.lockUsd!;
  return Math.min(rule.lockUsd ?? Infinity, peakUsd - rule.drawdownUsd);
}

function floorOf(firm: PropFirmPreset, peakUsd: number, hasPaidOut: boolean, highestCloseUsd?: number): number {
  const rule = firm.fundedRules.maxDrawdown;
  const peak = hasPaidOut ? peakAfterPayout(firm.accountSize, rule, peakUsd) : peakUsd;
  return computePhaseDrawdownFloor(firm.accountSize, rule.amountUsd.value!, rule, peak, hasPaidOut, highestCloseUsd);
}

interface LifecycleDay { pnl: number; peakPnl?: number }

/** Lifecycle contratual que saca tudo o que o contrato permite, no dia em que permite. */
function runLifecycle(firm: PropFirmPreset, path: (number | LifecycleDay)[]) {
  const receipts: (number | undefined)[] = [];
  const run = (length: number) => runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm, initialPhase: 'funded' }],
    scenarios: path.slice(0, length).map((day, i): LifecycleScenario => {
      const { pnl, peakPnl } = typeof day === 'number' ? { pnl: day, peakPnl: undefined } : day;
      return {
        scenarioId: `d${i}`,
        accounts: {
          A: {
            outcome: { grossPnlUsd: pnl, outcomeType: pnl >= 0 ? 'win' : 'loss', accountStatus: 'active', payoutStatus: 'eligible' },
            path: {
              dailyPnlUsd: pnl,
              sessionId: `d${i}`,
              ...(peakPnl === undefined ? {} : { intradayPeakPnlUsd: peakPnl, intradayAdversePnlUsd: Math.min(0, pnl) }),
              ...(receipts[i] ? { realizedPayoutUsd: receipts[i] } : {}),
            },
          },
        },
      };
    }),
  });
  for (let i = 0; i < path.length; i += 1) {
    receipts[i] = run(i + 1).steps[i]?.contractualPayoutOpportunityUsd || undefined;
  }
  return run(path.length);
}

const arbitrage = (firm: PropFirmPreset): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: 0,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 0,
  payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value!,
  refundOnFirstPayout: false,
});

const cache = new Map<string, MonteCarloSummary>();
/** 100 contas já funded, 45 dias, mesma configuração do teste de encerramento. */
function randomRuns(id: string): MonteCarloSummary {
  const known = cache.get(id);
  if (known) return known;
  const firm = funded(id);
  const summary = runMonteCarloSimulation(firm, arbitrage(firm), 0, {
    numRuns: 100, maxDays: 45, seed: 7, runSeedStrategy: 'per_run', protectDoubleLoss: false, funded101Enabled: false,
    collectRunLedgers: true, collectRunNets: true, sizingMode: 'fixed_risk', baseRiskUsd: firm.maxDrawdownUsd * 0.15,
    rewardToRisk: 1.2, winRatePct: 60,
  });
  cache.set(id, summary);
  return summary;
}

// ---------------------------------------------------------------------------
// FTMO 1-Step: cada saque recomeça o piso
// ---------------------------------------------------------------------------

/** A regra é proporcional: 10% e 3% do saldo inicial, em qualquer tamanho. */
function ftmoOfSize(accountSize: number): PropFirmPreset {
  const firm = funded(FTMO);
  const scale = accountSize / firm.accountSize;
  firm.accountSize = accountSize;
  firm.maxDrawdownUsd *= scale;
  firm.fundedRules.maxDrawdown.amountUsd.value! *= scale;
  firm.fundedRules.dailyLossLimit.amountUsd.value! *= scale;
  return firm;
}

test('FTMO: o saque volta o piso a 90% do saldo inicial, em qualquer tamanho de conta', () => {
  for (const size of [10_000, 25_000, 50_000, 100_000, 200_000]) {
    const pct = (value: number) => cents((size * value) / 100);
    const { steps, terminalAccounts } = runLifecycle(ftmoOfSize(size), days(14, pct(0.6)));
    // Antes do saque o piso segue o pico: 13 dias de 0,6% o põem em 97,8%.
    assert.equal(steps[12]!.drawdownFloorUsd, pct(97.8));
    const paid = steps[13]!;
    assert.equal(paid.grossAccountDebitUsd, pct(8.4));
    assert.equal(paid.realizedPayoutUsd, cents(pct(8.4) * 0.9), 'o líquido vai para o caixa externo');
    assert.equal(terminalAccounts.A!.equityUsd, size, 'só o bruto sai da conta');
    assert.equal(paid.drawdownFloorUsd, pct(90));
    assert.equal(paid.highWaterMarkUsd, size);
  }
});

test('FTMO: depois do saque a conta opera entre o piso novo e o antigo, e encerra no novo', () => {
  // Pico de 54.200: pela regra da r9 o piso ficaria em 49.200 e a 1ª perda encerraria.
  const payoutPath = days(14, 300);
  const losses = [-1400, -1400, -1400];
  assert.equal(runLifecycle(withR9FundedRules(funded(FTMO)), [...payoutPath, ...losses]).steps.length, 15);
  const end = (lastLossUsd: number) =>
    runLifecycle(funded(FTMO), [...payoutPath, ...losses, lastLossUsd]).terminalAccounts.A!;
  // Um centavo acima do piso segue; exatamente no piso TAMBÉM segue (FTMO
  // 1-Step viola só abaixo do piso: "drops below"); um centavo abaixo encerra.
  assert.deepEqual([end(-799.99).status, end(-799.99).equityUsd], ['active', 45_000.01]);
  assert.deepEqual([end(-800).status, end(-800).equityUsd], ['active', 45_000]);
  // Um centavo além: a perda fecha abaixo do piso e encerra.
  assert.deepEqual([end(-800.01).status, end(-800.01).equityUsd], ['breached', 44_999.99]);
});

test('FTMO: cada ciclo tem o seu trailing, e um saque nunca guarda o pico do ciclo anterior', () => {
  const { steps } = runLifecycle(funded(FTMO), [...days(14, 400), ...days(14, 100), ...days(14, 250)]);
  assert.deepEqual(steps.flatMap((s, i) => (s.realizedPayoutUsd ? [[i + 1, s.grossAccountDebitUsd]] : [])), [
    [14, 5600], [28, 1400], [42, 3500],
  ]);
  const floors = steps.map((s) => s.drawdownFloorUsd);
  // O piso sobe dentro do ciclo, volta a 45.000 em cada saque e recomeça dali.
  assert.deepEqual([floors[12], floors[13], floors[14]], [50_200, 45_000, 45_100]);
  assert.deepEqual([floors[26], floors[27], floors[28]], [46_300, 45_000, 45_250]);
  assert.equal(floors[41], 45_000);
});

test('FTMO: sem saque nada recomeça, e a avaliação não muda', () => {
  // 13 dias não completam o ciclo: o piso continua no pico menos 5.000.
  assert.equal(runLifecycle(funded(FTMO), [...days(13, 300), -500]).steps.at(-1)!.drawdownFloorUsd, 48_900);
  assert.equal(catalog(FTMO).evaluationRules.maxDrawdown.resetAfterPayout, undefined);
});

// ---------------------------------------------------------------------------
// Pisos que travam: nível e gatilho
// ---------------------------------------------------------------------------

test('trava pelo saldo: o piso sobe até o nível publicado e para, com ou sem saque', () => {
  for (const id of [PRIME, ALPHA, UPROFIT, APEX_25K, APEX_50K]) {
    const firm = catalog(id);
    const { drawdownUsd, lockUsd } = FLOORS[id]!;
    const reach = lockUsd! + drawdownUsd; // saldo que leva o piso à trava
    for (const hasPaidOut of [false, true]) {
      assert.equal(floorOf(firm, firm.accountSize, hasPaidOut), firm.accountSize - drawdownUsd, id);
      assert.equal(floorOf(firm, reach - 0.01, hasPaidOut), cents(lockUsd! - 0.01), id);
      assert.equal(floorOf(firm, reach, hasPaidOut), lockUsd, id);
      assert.equal(floorOf(firm, reach + 0.01, hasPaidOut), lockUsd, id);
      assert.equal(floorOf(firm, reach + 10_000, hasPaidOut), lockUsd, id);
    }
  }
});

test('trava no 1º saque: FXIFY e Premier+ vão ao saldo inicial mesmo com o pico baixo', () => {
  for (const id of [FXIFY, PREMIER]) {
    const firm = catalog(id);
    const { drawdownUsd } = FLOORS[id]!;
    assert.equal(floorOf(firm, 50_600, false), 50_600 - drawdownUsd, id);
    assert.equal(floorOf(firm, 50_600, true), 50_000, id);
    // Sem saque, a trava pelo saldo também para em 50.000.
    assert.equal(floorOf(firm, 50_000 + drawdownUsd - 0.01, false), 49_999.99, id);
    assert.equal(floorOf(firm, 58_000, false), 50_000, id);
  }
  // No lifecycle o pedido, a aprovação e o débito são do mesmo fechamento.
  const { steps } = runLifecycle(funded(PREMIER), days(5, 200));
  assert.deepEqual(steps.map((s) => s.drawdownFloorUsd), [48_700, 48_900, 49_100, 49_300, 50_000]);
  assert.equal(steps[4]!.grossAccountDebitUsd, 500);
});

test('Alpha: o saque não move o piso (exemplo oficial: 49.200 antes e depois)', () => {
  const firm = funded(ALPHA);
  assert.equal(floorOf(firm, 51_200, false), 49_200);
  assert.equal(floorOf(firm, 51_200, true), 49_200);
  const { steps } = runLifecycle(firm, days(5, 240));
  assert.deepEqual([steps[4]!.grossAccountDebitUsd, steps[4]!.drawdownFloorUsd], [600, 49_200]);
});

test('no nível travado: um centavo acima segue, no piso ou abaixo encerra', () => {
  // Lucro que leva o piso à trava sem fechar um saque, e a perda que sobra até ele.
  // UPROFIT sai desta lista: a DAY histórica tem DLL dura de US$ 1.100, menor que
  // o drawdown de US$ 2.000 — a perda de um dia encerra pela diária antes de
  // tocar o piso (ver o teste da DLL da UProfit logo abaixo). As PAs da Apex
  // também ficam de fora das simulações: sem taxa de ativação publicada, o gate
  // fail-closed é exercitado separadamente, sem inventar um valor zero.
  for (const id of [PRIME, ALPHA, FXIFY, PREMIER]) {
    const firm = funded(id);
    const { drawdownUsd, lockUsd } = FLOORS[id]!;
    const profit = lockUsd! + drawdownUsd - firm.accountSize;
    // Se houver DLL, dividir a perda em passos abaixo dele mantém o teste no
    // drawdown, sem transformar o limite diário em outro motivo de encerramento.
    const dll = firm.fundedRules.dailyLossLimit.amountUsd.value;
    const maxChunk = dll !== null && Number.isFinite(dll) ? Math.max(0.01, dll - 0.01) : Infinity;
    const lossDays = (lossUsd: number) => {
      if (!Number.isFinite(maxChunk)) return [lossUsd];
      const amount = Math.abs(lossUsd);
      const count = Math.ceil(amount / maxChunk);
      return Array.from({ length: count }, (_, index) =>
        -Math.min(maxChunk, amount - index * maxChunk),
      );
    };
    const end = (lossUsd: number) =>
      runLifecycle(firm, [profit / 2, profit / 2, ...lossDays(lossUsd)]).terminalAccounts.A!;
    assert.deepEqual([end(-drawdownUsd + 0.01).status, end(-drawdownUsd + 0.01).equityUsd], ['active', cents(lockUsd! + 0.01)], id);
    assert.equal(end(-drawdownUsd).status, 'breached', id);
    assert.equal(end(-drawdownUsd - 0.01).status, 'breached', id);
    // Acima da trava a folga cresce com o lucro; sem a trava, esta perda encerraria.
    const deeper = [profit / 2 + 250, profit / 2 + 250, ...lossDays(-drawdownUsd - 400)];
    assert.equal(runLifecycle(firm, deeper).terminalAccounts.A!.status, 'active', id);
    const unlocked = structuredClone(firm);
    unlocked.fundedRules.maxDrawdown.methodology = 'trailing_eod';
    assert.equal(runLifecycle(unlocked, deeper).terminalAccounts.A!.status, 'breached', id);
  }
});

test('UProfit DAY histórica: a DLL dura de US$ 1.100 encerra antes do piso de US$ 2.000', () => {
  // Páginas oficiais da DAY de 2025 (jun-jul/2025): DLL dura de US$ 1.100 na
  // 50K, avaliação e funded. Um dia de perda acima disso encerra pela diária,
  // mesmo longe do piso; abaixo dela a conta segue.
  const firm = funded(UPROFIT);
  const end = (lossUsd: number) => runLifecycle(firm, [lossUsd]).terminalAccounts.A!;
  assert.deepEqual([end(-1099.99).status, end(-1099.99).equityUsd], ['active', 48_900.01]);
  assert.equal(end(-1100).status, 'breached');
  assert.equal(end(-1100.01).status, 'breached');
});

test('Elite: só o lucro REALIZADO de 2.100 trava; até lá o piso segue o pico flutuante', () => {
  const firm = catalog(ELITE);
  // Pico flutuante de 55.000 com fechamento de até 52.099,99: o piso está em 53.000.
  assert.equal(floorOf(firm, 55_000, false, 52_099.99), 53_000);
  assert.equal(floorOf(firm, 55_000, false, 52_100), 50_100);
  assert.equal(floorOf(firm, 55_000, true, 52_100.01), 50_100);

  const last = (path: LifecycleDay[]) => runLifecycle(funded(ELITE), path).steps.at(-1)!;
  // Mesmo pico flutuante (53.000), fechamentos de 52.099,99 e de 52.100.
  const unlocked = [{ pnl: 1500, peakPnl: 1500 }, { pnl: 599.99, peakPnl: 1500 }];
  const locked = [{ pnl: 1500, peakPnl: 1500 }, { pnl: 600, peakPnl: 1500 }];
  assert.deepEqual([last(unlocked).drawdownFloorUsd, last(unlocked).status], [51_000, 'active']);
  assert.deepEqual([last(locked).drawdownFloorUsd, last(locked).status], [50_100, 'active']);
  // Dia seguinte, perda de 1.500: sem a trava encerra; com ela segue.
  assert.equal(last([...unlocked, { pnl: -1500, peakPnl: 0 }]).status, 'breached');
  assert.equal(last([...locked, { pnl: -1500, peakPnl: 0 }]).status, 'active');
  // Travado, um novo pico não move mais o piso.
  assert.equal(last([...locked, { pnl: 100, peakPnl: 4000 }]).drawdownFloorUsd, 50_100);
  // A avaliação continua sem trava.
  assert.equal(catalog(ELITE).evaluationRules.maxDrawdown.methodology, 'trailing_intraday');
});

test('a diária aplica a mesma trava da Elite, com o pico intradiário', () => {
  const run = (firstPnlUsd: number) => {
    const firm = funded(ELITE);
    const entries = [[firstPnlUsd, 3000], [-1500, 0]].map(([pnl, peak], i) => ({
      id: `d${i}`, mesaPnlUsd: pnl!, intradayPeakOffsetUsd: peak!,
    }));
    const { steps, status } = runDailySimulation(entries, firm, arbitrage(firm), 0, false, undefined, false);
    return [steps.at(-1)!.drawdownFloorUsd, status];
  };
  assert.deepEqual(run(2099.99), [51_000, 'Reprovado (Stop)']);
  assert.deepEqual(run(2100), [50_100, 'Em Andamento']);
});

// ---------------------------------------------------------------------------
// Monte Carlo
// ---------------------------------------------------------------------------

/** Refaz a conta só com o P&L diário e os débitos do livro do Monte Carlo. */
function replay(id: string, ledger: MonteCarloRunLedger) {
  const rule = FLOORS[id]!;
  const { accountSize } = catalog(id);
  // FTMO 1-Step viola só abaixo do piso ("drops below"); os demais, ao tocar.
  const strictBelow = catalog(id).fundedRules.maxDrawdown.strictBelowBreach === true;
  let equity = accountSize;
  let peak = equity;
  let hasPaidOut = false;
  let closedOnDay: number | null = null;
  ledger.dailyPnlUsd.forEach((pnl, i) => {
    assert.equal(closedOnDay, null, `${id}: operou depois de encerrada`);
    equity = cents(equity + pnl);
    peak = Math.max(peak, equity);
    const floor = referenceFloor(rule, peak, hasPaidOut);
    if (strictBelow ? equity < floor - 1e-8 : equity <= floor + 1e-8) closedOnDay = i + 1;
    for (const payout of ledger.payouts.filter((p) => p.day === i + 1)) {
      equity = cents(equity - payout.grossAccountDebitUsd);
      hasPaidOut = true;
      if (rule.trigger === 'reset_each_payout') peak = accountSize;
      const floorAfter = referenceFloor(rule, peak, true);
      assert.ok(strictBelow ? equity >= floorAfter - 1e-8 : equity > floorAfter, `${id}: o saque deixou a conta no piso`);
    }
  });
  return { equity, closedOnDay };
}

test('Monte Carlo: a regra publicada, refeita à parte, explica todos os encerramentos', () => {
  // As PAs da Apex não têm taxa de ativação publicada; o gate fail-closed é
  // assertado separadamente, sem fabricar zero para gerar um ledger.
  assert.throws(() => randomRuns(APEX_25K), /Taxa de Ativação Funded/);
  assert.throws(() => randomRuns(APEX_50K), /Taxa de Ativação Funded/);
  for (const id of Object.keys(FLOORS).filter((key) => ![ELITE, APEX_25K, APEX_50K].includes(key))) { // o livro não traz o pico intradiário
    for (const [i, ledger] of randomRuns(id).runLedgers!.entries()) {
      const { equity, closedOnDay } = replay(id, ledger);
      const label = `${id} · run ${i}`;
      assert.equal(closedOnDay, ledger.terminalReason === 'max_drawdown_breached' ? ledger.dailyPnlUsd.length : null, label);
      assert.equal(equity, cents(ledger.endingTradingEquityUsd), label);
    }
  }
});

/** O caminho do Monte Carlo, com os mesmos recebimentos, no lifecycle contratual. */
function lifecycleOf(id: string, ledger: MonteCarloRunLedger) {
  return runContractualLifecycleSimulation({
    accounts: [{ accountId: 'A', firm: funded(id), initialPhase: 'funded', payoutTargetUsd: 100 }],
    scenarios: ledger.dailyPnlUsd.map((pnl, i): LifecycleScenario => {
      const paid = ledger.payouts.find((p) => p.day === i + 1);
      return {
        scenarioId: `d${i}`,
        accounts: {
          A: {
            outcome: { grossPnlUsd: pnl, outcomeType: pnl >= 0 ? 'win' : 'loss', accountStatus: 'active', payoutStatus: paid ? 'approved' : 'not_eligible' },
            path: { dailyPnlUsd: pnl, sessionId: `d${i}`, ...(paid ? { realizedPayoutUsd: paid.netReceiptUsd } : {}) },
          },
        },
      };
    }),
  });
}

test('FTMO: Monte Carlo e lifecycle dão a mesma conta em todos os runs, com todos os saques', () => {
  const ledgers = randomRuns(FTMO).runLedgers!;
  for (const [i, ledger] of ledgers.entries()) {
    const { terminalAccounts, steps, totalGrossAccountDebitUsd } = lifecycleOf(FTMO, ledger);
    const label = `run ${i}`;
    assert.equal(steps.length, ledger.dailyPnlUsd.length, label);
    assert.equal(terminalAccounts.A!.status, ledger.terminalReason === 'horizon_reached' ? 'active' : 'breached', label);
    // O lifecycle refaz o bruto a partir do líquido arredondado: até US$ 0,01 por saque.
    const tolerance = 0.011 * Math.max(1, ledger.payouts.length);
    assert.ok(Math.abs(terminalAccounts.A!.equityUsd - ledger.endingTradingEquityUsd) < tolerance, label);
    assert.ok(Math.abs(totalGrossAccountDebitUsd - ledger.payouts.reduce((s, p) => s + p.grossAccountDebitUsd, 0)) < tolerance, label);
  }
  assert.ok(ledgers.filter((l) => l.payouts.length > 1).length > 30, 'há contas com mais de um saque');
});

test('contagens dos presets simuláveis sem taxa Apex desconhecida, na configuração do teste de encerramento', () => {
  const now = Object.fromEntries(Object.keys(R9_FUNDED_RULES).filter((id) => ![APEX_25K, APEX_50K].includes(id)).map((id) => {
    const { runLedgers, avgGrossAccountDebitUsd } = randomRuns(id);
    const count = (reason: string) => runLedgers!.filter((l) => l.terminalReason === reason).length;
    return [id, [
      count('horizon_reached'), count('max_drawdown_breached'), count('payout_limit_reached'),
      count('post_payout_drawdown_breached'), avgGrossAccountDebitUsd,
    ]];
  }));
  // [horizonte, stop por drawdown, último saque, encerradas pelo saque, bruto médio]
  assert.deepEqual(now, {
    [ALPHA]: [68, 32, 0, 0, 3096.34],
    [PREMIER]: [51, 49, 0, 0, 2116.46],
    [PRIME]: [90, 10, 0, 0, 2369.6],
    [UPROFIT]: [93, 7, 0, 0, 1658.6],
    [FTMO]: [87, 13, 0, 0, 8513.3],
    [FXIFY]: [72, 12, 16, 0, 2370.99],
    [ELITE]: [82, 18, 0, 0, 1333.3],
    [BULENOX_25K]: [97, 3, 0, 0, 460],
  });
});

// ---------------------------------------------------------------------------
// Valores de saque e de drawdown
// ---------------------------------------------------------------------------

/** 14 dias iguais somando `profitUsd`: dias e consistência nunca são o bloqueio. */
function eligibility(id: string, profitUsd: number, payoutsCompletedCount = 0, grossPaidUsd?: number) {
  const steps = days(14, profitUsd / 14).map((netMesaPnlUsd) => ({ netMesaPnlUsd }));
  return evaluatePayoutEligibility(catalog(id).accountSize + profitUsd, steps, catalog(id), undefined, 0, {
    brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0, payoutsCompletedCount,
    payoutsReceivedCumulativeUsd: payoutsCompletedCount, payoutsGrossDebitedCumulativeUsd: grossPaidUsd,
  });
}

test('FXIFY: o percentual do lucro acima do buffer sobe a cada saque', () => {
  // US$ 1.000 acima do buffer de US$ 1.000.
  const gross = [0, 1, 2, 3, 4, 5, 9].map((paid) => eligibility(FXIFY, 2000, paid, 0).grossEligibleWithdrawalUsd);
  assert.deepEqual(gross, [600, 700, 800, 900, 1000, 1000, 1000]);
});

test('FXIFY: o teto de US$ 5.000 soma os saques brutos da conta', () => {
  const next = (grossPaidUsd?: number) => eligibility(FXIFY, 9000, 4, grossPaidUsd);
  assert.deepEqual([next(4000).isEligible, next(4000).grossEligibleWithdrawalUsd], [true, 1000]);
  assert.deepEqual([next(4900).isEligible, next(4900).grossEligibleWithdrawalUsd], [true, 100]);
  // Sobram US$ 99,99, abaixo do saque mínimo de US$ 100.
  assert.equal(next(4900.01).isEligible, false);
  assert.equal(next(5000).isEligible, false);
  assert.match(next(5000).blockedReasons.join(' '), /Teto total de .*5\.000/);
  // Com saque anterior e sem a soma, não há como verificar o teto.
  assert.equal(next(undefined).isEligible, false);
  assert.match(next(undefined).blockedReasons.join(' '), /não informada/);

  const ledgers = randomRuns(FXIFY).runLedgers!;
  for (const ledger of ledgers) {
    const gross = cents(ledger.payouts.reduce((s, p) => s + p.grossAccountDebitUsd, 0));
    assert.ok(gross <= 5000);
    assert.equal(ledger.terminalReason === 'payout_limit_reached', gross === 5000);
  }
  // O lifecycle limita o 3º saque ao que resta: 2.000, 2.500 e então 500.
  const { steps } = runLifecycle(funded(FXIFY), days(60, 310));
  assert.equal(cents(steps.reduce((s, step) => s + step.grossAccountDebitUsd, 0)), 5000);
  assert.ok(steps.filter((s) => s.realizedPayoutUsd > 0).length > 1);
});

test('Alpha: até 50% do lucro, com o teto de US$ 1.500', () => {
  const gross = (profitUsd: number) => eligibility(ALPHA, profitUsd).grossEligibleWithdrawalUsd;
  assert.deepEqual([gross(2800), gross(2999.98), gross(3000), gross(5000)], [1400, 1499.99, 1500, 1500]);
});

test('Apex 25K e UProfit DAY: só sai o que passa do safety net', () => {
  // Apex: 26.100 + mínimo de 500. UProfit: 52.500 + mínimo de 100.
  for (const [id, profitUsd, grossUsd] of [[APEX_25K, 1600, 500], [UPROFIT, 2600, 100]] as const) {
    assert.deepEqual([eligibility(id, profitUsd).isEligible, eligibility(id, profitUsd).grossEligibleWithdrawalUsd], [true, grossUsd], id);
    assert.equal(eligibility(id, profitUsd - 0.02).isEligible, false, id);
  }
});

test('Bulenox 25K: US$ 1.000 de drawdown na avaliação', () => {
  // A Option 2 tem DLL dura de US$ 600 na qualificação. Dois dias abaixo dela
  // ainda podem cruzar o drawdown de US$ 1.000 sem violar a diária.
  const firm = catalog(BULENOX_25K);
  assert.equal(firm.maxDrawdownUsd, 1000);
  const statusOf = (entries: { id: string; mesaPnlUsd: number; intradayPeakOffsetUsd: number }[]) =>
    runDailySimulation(entries, firm, arbitrage(firm), 0, false, undefined, false).status;
  assert.equal(statusOf([{ id: 'd', mesaPnlUsd: -600, intradayPeakOffsetUsd: 0 }]), 'Reprovado (Stop)');
  assert.equal(statusOf([
    { id: 'd1', mesaPnlUsd: -599.99, intradayPeakOffsetUsd: 0 },
    { id: 'd2', mesaPnlUsd: -400, intradayPeakOffsetUsd: 0 },
  ]), 'Em Andamento');
  assert.equal(statusOf([
    { id: 'd1', mesaPnlUsd: -599.99, intradayPeakOffsetUsd: 0 },
    { id: 'd2', mesaPnlUsd: -400.01, intradayPeakOffsetUsd: 0 },
  ]), 'Reprovado (Stop)');
});

test('Apex 25K: drawdown e DLL são regras, mas a taxa ausente bloqueia a jornada', () => {
  const firm = catalog(APEX_25K);
  assert.equal(firm.evaluationRules.maxDrawdown.amountUsd.value, 1000);
  assert.equal(firm.evaluationRules.dailyLossLimit.amountUsd.value, 500);
  assert.equal(firm.fundedRules.dailyLossLimit.tieredDailyLoss?.tiers.at(-1)?.dailyLossLimitUsd, 1250);
  assert.throws(
    () => runDailySimulation([], firm, arbitrage(firm), 0, false),
    /Taxa de Ativação Funded/,
  );
});

// ---------------------------------------------------------------------------
// O que não podia mudar
// ---------------------------------------------------------------------------

test('regras sem confirmação oficial continuam como estavam', () => {
  // UProfit 25K não aparece em nenhuma tabela oficial DAY/DAY 2.0: o drawdown
  // segue divulgado como ausente (null/unverified), nunca como regra verificada.
  for (const [id, drawdownUsd] of [[BULENOX_25K, 1500], ['bulenox-momentum-50k', 2000], ['uprofit-25k-eod', null]] as const) {
    const rule = catalog(id).fundedRules.maxDrawdown;
    assert.deepEqual(
      [rule.amountUsd.value, rule.methodology, rule.lockOffsetUsd, rule.lockAfterFirstPayout, rule.resetAfterPayout, rule.lockTrigger],
      [drawdownUsd, 'trailing_eod', null, undefined, undefined, undefined], id,
    );
  }
  assert.equal(catalog(BULENOX_25K).fundedRules.maxDrawdown.amountUsd.status, 'unverified');
  assert.equal(catalog('uprofit-25k-eod').fundedRules.maxDrawdown.amountUsd.status, 'unverified');
});

test('os campos novos só existem nos presets verificados', () => {
  const using = (field: (f: PropFirmPreset) => unknown) => BASE_CATALOG.filter(field).map((f) => f.id);
  assert.deepEqual(using((f) => f.fundedRules.maxDrawdown.resetAfterPayout), [FTMO]);
  assert.deepEqual(using((f) => f.fundedRules.maxDrawdown.lockTrigger), [ELITE]);
  assert.deepEqual(using((f) => f.fundedRules.maxTotalPayoutsUsd), [FXIFY]);
  assert.deepEqual(using((f) => f.fundedRules.withdrawalPctSchedule), [FXIFY]);
  assert.deepEqual(using((f) => f.evaluationRules.maxDrawdown.resetAfterPayout || f.evaluationRules.maxDrawdown.lockTrigger), []);
});

test('catálogo salvo na v4: o preset oficial recebe a regra nova; o editado fica, com aviso', () => {
  const saved = (id: string, over: Partial<PropFirmPreset> = {}) =>
    JSON.parse(JSON.stringify({ ...withR9FundedRules(catalog(id)), ...over }));
  const official = Object.keys(R9_FUNDED_RULES).map((id) => saved(id));
  const { firms, migratedFrom } = migrateFirmsCatalog(official, '2026-nov-contractual-v4');
  assert.equal(migratedFrom, '2026-nov-contractual-v4');
  for (const id of Object.keys(R9_FUNDED_RULES)) assert.deepEqual(firms.find((f) => f.id === id), catalog(id), id);

  const edited = migrateFirmsCatalog([saved(FTMO, { verificationStatus: 'user_assumed' })], '2026-nov-contractual-v4').firms[0]!;
  assert.equal(edited.fundedRules.maxDrawdown.resetAfterPayout, undefined);
  assert.match(getEditedPresetNotice(edited)!, /não são aplicadas/);
  assert.equal(getEditedPresetNotice(catalog(FTMO)), undefined);
});

test('editar um campo no formulário não perde a regra do piso nem a do saque', () => {
  for (const id of Object.keys(R9_FUNDED_RULES)) {
    const preset = catalog(id);
    const saved = formToPreset({ ...presetToForm(preset), evaluationFeeUsd: 321 }, preset);
    assert.equal(saved.pricing.evaluationFee.value, 321, id);
    assert.deepEqual(saved.fundedRules, preset.fundedRules, id);
  }
});

test('as limitações conhecidas continuam à vista, e o FXIFY Expert está marcado como legado', () => {
  assert.match(catalog(ELITE).operationalAlert!, /NÃO simulado.*35%/);
  assert.match(catalog(FXIFY).operationalAlert!, /^LEGADO/);
  assert.match(catalog(FXIFY).rulesSummary, /^LEGADO/);
});

test('a tela descreve o piso de cada regra', () => {
  const text = (id: string) => describeFundedFloorRule(catalog(id))?.replace(/\s/g, ' ');
  assert.match(text(FTMO)!, /cada saque volta o piso a .*45\.000/);
  assert.match(text(PREMIER)!, /1º saque vai direto ao nível de trava .*50\.000/);
  assert.match(text(ELITE)!, /50\.100.* com .*2\.100.* de lucro realizado/);
  assert.match(text(APEX_25K)!, /sobe até .*25\.100.* e para/);
  assert.equal(text('bulenox-momentum-50k'), undefined);
});
