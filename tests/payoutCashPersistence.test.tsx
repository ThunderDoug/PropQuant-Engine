/**
 * Saques e caixa em registros salvos, telas e exportações: o que um registro
 * antigo não gravou continua desconhecido, e as quatro grandezas (débito bruto,
 * recebimento líquido, caixa externo, equity de trading) nunca se misturam.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailySimulationModule } from '../src/components/DailySimulationModule.tsx';
import { RecordDetail } from '../src/components/HistoryModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { BASE_CATALOG, getDefaultPreset } from '../src/data/catalogBase.ts';
import type { HistoryRecord } from '../src/types/history.ts';
import type { ArbitrageInputs, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog, STORAGE_KEYS } from '../src/utils/catalogStorage.ts';
import { classifySimulations } from '../src/utils/contractualExports.ts';
import { appendHistoryRecord, buildHistoryCsv, buildHistoryJson, loadHistory } from '../src/utils/history.ts';
import {
  PAYOUT_CASH_DISCLOSURE,
  payoutCashFromDaily,
  payoutCashFromKeyOutputs,
  payoutCashFromMonteCarlo,
  payoutCashFromRecord,
  PORTFOLIO_CASH_DISCLOSURE,
} from '../src/utils/payoutCash.ts';
import { captureSavedEvidence, ENGINE_VERSION, restoreSavedSimulations } from '../src/utils/quant/savedScenarioEvidence.ts';
import {
  calculateArbitrage,
  calculateFundedMethod101,
  evaluatePayoutEligibility,
  exportSimulationsToCsv,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
}

const firm = getDefaultPreset();
const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: firm.maxDrawdownUsd,
  evaluationFeeUsd: firm.evaluationFeeUsd,
  activationFeeUsd: firm.activationFeeUsd,
  additionalProfitUsd: 150,
  totalTargetUsd: firm.phase1TargetUsd + firm.phase2TargetUsd,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: firm.profitSplitPct,
  refundOnFirstPayout: firm.refundOnFirstPayout,
};
const hedge = calculateArbitrage(arb).hedgeFactor;
const mc = runMonteCarloSimulation(firm, arb, hedge, { numRuns: 200, seed: 7, fundedWinRatePct: 95 });
// Meta da avaliação em 4 dias e, na Funded, 5 dias qualificados para o 1º saque.
const entries = [...Array(4).fill(1000), ...Array(5).fill(300)].map((mesaPnlUsd: number, i) => ({
  id: `d${i}`,
  mesaPnlUsd,
  intradayPeakOffsetUsd: 0,
}));
const daily = runDailySimulation(entries, firm, arb, hedge, false);

/** Linhas do CSV sem as aspas de cada célula. */
const parseCsv = (csv: string) => csv.trim().split('\n').map((line) => line.replace(/^"|"$/g, '').split('","'));

const record = (type: HistoryRecord['type'], snapshot: Record<string, unknown>): HistoryRecord => ({
  id: `h-${type}`,
  type,
  categories: ['simulation'],
  timestamp: '2026-01-01T00:00:00.000Z',
  status: 'completed',
  version: { app: '1.0.0', recordSchema: 1 },
  snapshot: { firmName: 'Mesa X', plan: 'Flex', ...snapshot },
});

const legacySim: SavedSimulation = {
  id: 'sim-old',
  createdAt: '2025-11-01T00:00:00.000Z',
  firmName: 'Mesa X',
  firmModel: 'Flex 50k',
  arbitrageInputs: { drawdownUsd: 2000, evaluationFeeUsd: 100, additionalProfitUsd: 150, totalTargetUsd: 3000 } as ArbitrageInputs,
  hedgeFactor: 1.1,
  scenarioANet: 150,
  scenarioBFirstNet: -20,
  instrumentId: 'US100',
  propFirmLot: 1,
  brokerHedgeLot: 2,
  requiredEquityUsd: 1000,
  realDepositUsd: 500,
  bonusPct: 10,
};
const savedNow: SavedSimulation = {
  ...legacySim,
  id: 'sim-new',
  keyOutputs: captureSavedEvidence({ summary: mc }).keyOutputs as unknown as Record<string, number>,
};

test('leitura: as quatro grandezas vêm dos campos canônicos do motor', () => {
  assert.ok(mc.avgAssumedPaidNetPayoutUsd > 0 && daily.payoutsCount === 1);
  assert.deepEqual(payoutCashFromMonteCarlo(mc), {
    scope: 'mc_mean_per_run',
    grossAccountDebitUsd: mc.avgGrossAccountDebitUsd,
    netPayoutReceiptUsd: mc.avgAssumedPaidNetPayoutUsd,
    externalCashNetUsd: mc.expectedExternalCashNetUsd,
    endingTradingEquityUsd: mc.avgEndingTradingEquityUsd,
  });
  const cash = payoutCashFromDaily(daily);
  // O saque tira o bruto do equity; só o líquido chega ao trader.
  const fundedPnl = daily.steps.filter((s) => s.phase === 'Funded').reduce((sum, s) => sum + s.netMesaPnlUsd, 0);
  assert.equal(cash.endingTradingEquityUsd, firm.accountSize + fundedPnl - cash.grossAccountDebitUsd!);
  assert.equal(cash.netPayoutReceiptUsd, cash.grossAccountDebitUsd! * (firm.profitSplitPct / 100));
  assert.equal(cash.externalCashNetUsd, daily.externalCashNetUsd);
  assert.equal(
    cash.externalCashNetUsd,
    Math.round((cash.netPayoutReceiptUsd! + daily.brokerCumulativePnlUsd - daily.feesPaidTotalUsd) * 100) / 100,
  );
});

test('registro antigo: o líquido é lido pelo nome antigo e o que falta fica nulo', () => {
  const old = record('mc_run', { result: { expectedNetUsd: -100, avgGrossPayoutsReceivedUsd: 321 } });
  assert.deepEqual(payoutCashFromRecord(old), {
    scope: 'mc_mean_per_run',
    grossAccountDebitUsd: null,
    netPayoutReceiptUsd: 321,
    externalCashNetUsd: null,
    endingTradingEquityUsd: null,
  });
  // Sem nenhum campo de saque, nenhum recebimento é inventado: nulo, não zero.
  assert.equal(payoutCashFromRecord(record('mc_run', { result: { expectedNetUsd: 5 } }))!.netPayoutReceiptUsd, null);
  assert.equal(payoutCashFromRecord(record('daily_run', { result: { finalNetOutcomeUsd: 5 } }))!.netPayoutReceiptUsd, null);
  assert.equal(payoutCashFromRecord(record('daily_run', { error: 'x' })), null);
  assert.equal(payoutCashFromRecord(record('scenario_save', { outputs: { scenarioANet: 1 } })), null);
  assert.equal(payoutCashFromRecord(record('config_change', {})), null);
  assert.equal(payoutCashFromKeyOutputs(undefined), null);
});

test('histórico: carregar e acrescentar não altera os registros antigos', () => {
  const storage = new MemoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = storage;
  const old = record('mc_run', { result: { expectedNetUsd: -100, avgGrossPayoutsReceivedUsd: 321 } });
  storage.setItem(STORAGE_KEYS.history, JSON.stringify({ version: 1, records: [old] }));
  appendHistoryRecord({ type: 'mc_run', status: 'completed', snapshot: { result: payoutCashFromMonteCarlo(mc) } });
  const [first, second] = loadHistory();
  assert.deepEqual(first!.snapshot, old.snapshot);
  assert.ok(second);
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

test('exportação do histórico: colunas separadas e vazio para o que não foi gravado', () => {
  const old = record('mc_run', { result: { expectedNetUsd: -100, avgGrossPayoutsReceivedUsd: 321 } });
  const now = record('daily_run', { source: 'approval_preset', result: { ...daily, steps: undefined } });
  const [header, oldRow, nowRow, otherRow] = parseCsv(buildHistoryCsv([old, now, record('config_change', {})]));
  const cell = (row: string[], name: string) => row[header!.indexOf(name)];
  assert.equal(cell(oldRow!, 'payoutCashScope'), 'mc_mean_per_run');
  assert.equal(cell(oldRow!, 'grossAccountDebitUsd'), '');
  assert.equal(cell(oldRow!, 'netPayoutReceiptUsd'), '321');
  assert.equal(cell(oldRow!, 'externalCashNetUsd'), '');
  assert.equal(cell(oldRow!, 'endingTradingEquityUsd'), '');
  assert.equal(cell(nowRow!, 'grossAccountDebitUsd'), String(daily.payoutsGrossDebitedTotalUsd));
  assert.equal(cell(nowRow!, 'netPayoutReceiptUsd'), String(daily.payoutsReceivedTotalUsd));
  // O CSV prefixa valores negativos com apóstrofo (proteção contra fórmulas, já existente).
  assert.equal(cell(nowRow!, 'externalCashNetUsd')!.replace(/^'/, ''), String(daily.externalCashNetUsd));
  assert.equal(cell(nowRow!, 'endingTradingEquityUsd'), String(daily.endingTradingEquityUsd));
  assert.equal(cell(otherRow!, 'payoutCashScope'), '');

  const json = JSON.parse(buildHistoryJson([old]));
  assert.equal(json.payoutCashDisclosure, PAYOUT_CASH_DISCLOSURE);
  assert.deepEqual(json.records[0].snapshot, old.snapshot);
});

test('cenários salvos: CSV e JSON trazem as quatro grandezas ou nada', () => {
  const [header, oldRow, newRow] = parseCsv(exportSimulationsToCsv([legacySim, savedNow]));
  const cell = (row: string[], name: string) => row[header!.indexOf(name)];
  for (const name of ['MC_Debito_Bruto_Conta_Mesa_USD', 'MC_Recebimento_Liquido_Trader_USD', 'MC_Resultado_Caixa_Externo_USD', 'MC_Equity_Trading_Final_USD']) {
    assert.equal(cell(oldRow!, name), '', name);
  }
  assert.equal(cell(newRow!, 'MC_Debito_Bruto_Conta_Mesa_USD'), mc.avgGrossAccountDebitUsd.toFixed(2));
  assert.equal(cell(newRow!, 'MC_Recebimento_Liquido_Trader_USD'), mc.avgAssumedPaidNetPayoutUsd.toFixed(2));
  assert.equal(cell(newRow!, 'MC_Resultado_Caixa_Externo_USD')!.replace(/^'/, ''), mc.expectedExternalCashNetUsd!.toFixed(2));
  assert.equal(cell(newRow!, 'MC_Equity_Trading_Final_USD'), mc.avgEndingTradingEquityUsd.toFixed(2));

  const [oldJson, newJson] = classifySimulations([legacySim, savedNow]);
  assert.equal(oldJson!.payoutCash, null);
  assert.deepEqual(newJson!.payoutCash, payoutCashFromMonteCarlo(mc));
  assert.equal(newJson!.payoutCashDisclosure, PAYOUT_CASH_DISCLOSURE);
});

test('restauração: cenário antigo volta sem campos novos; o ilegível vai para o backup', () => {
  const storage = new MemoryStorage();
  const noId = { ...legacySim, id: undefined };
  const nullNumber = { ...legacySim, id: 'sim-null', hedgeFactor: null };
  const noInputs = { ...legacySim, id: 'sim-no-inputs', arbitrageInputs: null };
  storage.setItem(STORAGE_KEYS.simulations, JSON.stringify([legacySim, noId, nullNumber, noInputs, null, savedNow]));
  const restored = restoreSavedSimulations(storage);
  assert.deepEqual(restored, [
    { ...legacySim, evidenceStatus: 'unknown_legacy' },
    { ...JSON.parse(JSON.stringify(savedNow)), evidenceStatus: 'unknown_legacy' },
  ]);
  assert.doesNotThrow(() => exportSimulationsToCsv(restored));

  storage.setItem(STORAGE_KEYS.simulations, '[{"id": quebrado');
  assert.deepEqual(restoreSavedSimulations(storage), []);
  storage.setItem(STORAGE_KEYS.simulations, '{"id":"não é lista"}');
  assert.deepEqual(restoreSavedSimulations(storage), []);
  const backups = storage.getItem(STORAGE_KEYS.simulationsCorruptBackup)!.split('\n').map((l) => JSON.parse(l).rejected);
  assert.deepEqual(backups, [
    [JSON.parse(JSON.stringify(noId)), nullNumber, noInputs, null],
    ['[{"id": quebrado'],
    ['{"id":"não é lista"}'],
  ]);

  const clean = new MemoryStorage();
  assert.deepEqual(restoreSavedSimulations(clean), []);
  clean.setItem(STORAGE_KEYS.simulations, JSON.stringify([legacySim]));
  assert.equal(restoreSavedSimulations(clean).length, 1);
  assert.equal(clean.getItem(STORAGE_KEYS.simulationsCorruptBackup), null);
});

test('catálogo salvo: preset da Funding Pips sem perfil de ciclo ou sem teto fica bloqueado', () => {
  const current = BASE_CATALOG.find((f) => f.id === 'funding-pips-std-100k')!;
  const { payoutCycleProfileId: _omitted, ...rulesWithoutProfile } = current.fundedRules;
  const stored = JSON.parse(JSON.stringify({ ...current, fundedRules: rulesWithoutProfile })) as PropFirmPreset;
  const eligible = (preset: PropFirmPreset) =>
    evaluatePayoutEligibility(110_000, Array(20).fill({ netMesaPnlUsd: 500 }), preset).isEligible;

  // Mesma versão do catálogo: o preset salvo é mantido, e bloqueia.
  const same = migrateFirmsCatalog([stored], CURRENT_CATALOG_VERSION).firms[0]!;
  assert.equal(same.fundedRules.payoutCycleProfileId, undefined);
  assert.equal(eligible(same), false);
  // Versão anterior: volta ao preset atual, que tem perfil mas não tem teto conhecido.
  const migrated = migrateFirmsCatalog([stored], '2026-nov-contractual-v3').firms[0]!;
  assert.equal(migrated.fundedRules.payoutCycleProfileId, 'fp-std-bi-weekly');
  assert.equal(migrated.fundedRules.maxPayoutUsd.value, null);
  assert.equal(eligible(migrated), false);
  // Um On Demand salvo à mão não vem com histórico: bloqueia mesmo com teto.
  const onDemand = JSON.parse(JSON.stringify(current)) as PropFirmPreset;
  onDemand.fundedRules.payoutCycleProfileId = 'fp-on-demand';
  onDemand.fundedRules.maxPayoutUsd = { ...onDemand.fundedRules.maxPayoutUsd, value: 1e6, status: 'verified' };
  assert.equal(eligible(migrateFirmsCatalog([onDemand], CURRENT_CATALOG_VERSION).firms[0]!), false);
  // Controle: com perfil Bi-Weekly e teto conhecido, os mesmos dias liberam o saque.
  onDemand.fundedRules.payoutCycleProfileId = 'fp-std-bi-weekly';
  assert.equal(eligible(onDemand), true);
});

// ---------------------------------------------------------------------------
// Telas
// ---------------------------------------------------------------------------

const stub = () => {};
const funded101Inputs = {
  shortTargetUsd: 150, remainingDrawdownUsd: 1500, stopLossPoints: 100, activeDaysTarget: 5, statisticalWinRatePct: 92,
};
const escaped = (text: string) => text.replaceAll('"', '&quot;');
const LABELS = ['Débito bruto na conta da mesa', 'Recebimento líquido do trader', 'Resultado no caixa externo', 'Equity de trading final'];

function assertPanel(html: string) {
  const start = html.indexOf('payout-cash-panel');
  assert.ok(start >= 0, 'painel ausente');
  const panel = html.slice(start, html.indexOf('</section>', start));
  for (const text of [...LABELS, PAYOUT_CASH_DISCLOSURE]) assert.ok(panel.includes(text), text);
  assert.ok(!panel.includes('sr-only'));
  return panel;
}

const monteCarloScreen = (preset: PropFirmPreset, inputs: ArbitrageInputs) => renderToStaticMarkup(
  <MonteCarloModule
    firm={preset} arbitrageInputs={inputs} hedgeFactor={hedge} desiredRiskUsd={100}
    hedgeDuringFunded={false} onToggleHedgeDuringFunded={stub}
    protectDoubleLoss onToggleProtectDoubleLoss={stub}
    requireHedgeCoverageForPayout={false} onToggleRequireHedgeCoverageForPayout={stub}
    funded101Enabled={false} onToggleFunded101={stub}
    funded101Inputs={funded101Inputs} onChangeFunded101={stub} onConsultIntent={stub}
  />,
);

test('tela Monte Carlo mostra as quatro grandezas e o aviso', () => {
  assertPanel(monteCarloScreen(firm, arb));
});

test('tela Monte Carlo separa as contas que o próprio saque encerrou', () => {
  const note = /(\d+) de (\d+) porque o próprio saque levou a conta ao piso/;
  assert.doesNotMatch(monteCarloScreen(firm, arb), note);
  // Drawdown pequeno, sem trava, e saque de todo o lucro: receber encerra a conta.
  const strict = structuredClone(BASE_CATALOG.find((f) => f.id === 'fff-prime-50k')!);
  strict.fundedRules.maxDrawdown.methodology = 'trailing_eod';
  const shown = note.exec(monteCarloScreen(strict, { ...arb, drawdownUsd: strict.maxDrawdownUsd, payoutGrossProfitUsd: 4000 }));
  assert.ok(shown);
  assert.ok(Number(shown[1]) > 0 && Number(shown[1]) <= Number(shown[2]));
});

test('tela Diária mostra as quatro grandezas com ou sem saque', () => {
  for (const [summary, days] of [[daily, entries], [runDailySimulation(entries.slice(0, 2), firm, arb, hedge, false), entries.slice(0, 2)]] as const) {
    const html = renderToStaticMarkup(
      <DailySimulationModule
        firm={firm} arbitrageInputs={arb} hedgeFactor={hedge} entries={[...days]} summary={summary}
        hedgeDuringFunded={false} onToggleHedgeDuringFunded={stub}
        protectDoubleLoss onToggleProtectDoubleLoss={stub}
        requireHedgeCoverageForPayout={false} onToggleRequireHedgeCoverageForPayout={stub}
        funded101Enabled={false} onToggleFunded101={stub}
        funded101Inputs={funded101Inputs} funded101Outputs={calculateFundedMethod101(funded101Inputs, 'US100', 1, arb, hedge, true)}
        drawdownUsd={2000} desiredRiskUsd={100} instrumentId="US100" customPointValueUsd={1} onChangeInstrument={stub}
        onChangeFunded101={stub} onAddEntry={stub} onUpdateEntry={stub} onRemoveEntry={stub} onClearEntries={stub}
        onLoadApprovalPreset={stub} onLoadStopOutPreset={stub} onRunRandomSimulation={stub} onConsultIntent={stub}
      />,
    );
    assertPanel(html);
    assert.equal(html.includes('debitado da conta)'), summary.payoutsCount > 0);
  }
});

test('tela Portfólio separa P&L da conta, débito bruto, recebimento e caixa externo', () => {
  const html = renderToStaticMarkup(
    <PortfolioQuantModule firms={[...BASE_CATALOG]} activeFirm={firm} arbitrageInputs={arb} hedgeFactor={hedge} onConsultIntent={stub} />,
  );
  for (const text of ['Débito bruto nas contas das mesas', 'Recebimento líquido de saques', 'Caixa externo final (P50)', escaped(PORTFOLIO_CASH_DISCLOSURE)]) {
    assert.ok(html.includes(text), text);
  }
});

test('tela de cenários salvos: valores do Monte Carlo ou "não registrado"', () => {
  const html = (simulations: SavedSimulation[]) => renderToStaticMarkup(
    <PropFirmsModule
      firms={[firm]} selectedFirmId={firm.id} onApplyFirm={stub} onSaveFirm={stub} onDeleteFirm={stub} onResetFirms={stub}
      simulations={simulations} onLoadSimulation={stub} onDeleteSimulation={stub} onClearSimulations={stub} onConsultIntent={stub}
    />,
  );
  const old = html([legacySim]);
  assert.ok(old.includes(PAYOUT_CASH_DISCLOSURE));
  for (const text of ['bruto debitado: não registrado', 'líquido recebido: não registrado', 'equity de trading final: não registrado']) {
    assert.ok(old.includes(text), text);
  }
  assert.ok(!html([savedNow]).includes('não registrado'));
  // Só o cenário com resultado de Monte Carlo de outro motor leva o aviso.
  const notice = 'não são comparáveis';
  assert.ok(html([{ ...savedNow, engineVersion: 'r9-2026-12-23' }]).includes(notice));
  assert.ok(!html([{ ...savedNow, engineVersion: ENGINE_VERSION }]).includes(notice));
  assert.ok(!old.includes(notice));
});

test('detalhe do histórico: painel nos registros de execução, "não registrado" nos antigos', () => {
  const detail = (r: HistoryRecord) => renderToStaticMarkup(<RecordDetail record={r} simulations={[]} onJumpTo={stub} />);
  const old = assertPanel(detail(record('mc_run', { result: { expectedNetUsd: -100, avgGrossPayoutsReceivedUsd: 321 } })));
  assert.equal(old.split('não registrado').length - 1, 3);
  assert.ok(old.includes('$321,00'));
  assert.ok(!assertPanel(detail(record('daily_run', { source: 'approval_preset', result: { ...daily, steps: undefined } }))).includes('não registrado'));
  assert.ok(!detail(record('config_change', {})).includes('payout-cash-panel'));
});
