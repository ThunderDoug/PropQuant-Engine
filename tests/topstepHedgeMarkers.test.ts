import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArbitrageModule } from '../src/components/ArbitrageModule.tsx';
import { CapitalBonusModule } from '../src/components/CapitalBonusModule.tsx';
import { ContextToolbar } from '../src/components/ContextToolbar.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { TradeSizingModule } from '../src/components/TradeSizingModule.tsx';
import {
  getFirmPolicyAlert,
  getModelGapsNotice,
  getPolicyBadges,
} from '../src/data/firmPolicies.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import { classifySimulations } from '../src/utils/contractualExports.ts';
import type { HistoryRecord } from '../src/types/history.ts';
import { buildHistoryCsv, buildHistoryJson } from '../src/utils/history.ts';
import { assessEconomicCompatibility } from '../src/utils/integration/compatibility.ts';
import {
  calculateArbitrage,
  calculateCapitalBonus,
  calculateTradeSizing,
  exportSimulationsToCsv,
} from '../src/utils/quantEngine.ts';

// Hedge sem autorização: os números continuam, mas sempre marcados.

const preset = (id: string) => DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id)!;
const topstep = preset('topstep-50k');
// Firma sem política de hedge registrada (a Lucid passou a ter uma).
const other = preset('tradeify-select-flex-50k');
const noop = () => {};

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 49,
  activationFeeUsd: 149,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 1000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};
const hedge = calculateArbitrage(arb).hedgeFactor;
const sizing = { instrumentId: 'US100' as const, customPointValueUsd: 1, desiredRiskUsd: 500, stopLossPoints: 25 };
const capital = { basis: 'dd_buffer_15' as const, phase1TargetUsd: 3000, bonusType: 'bonus_100' as const, customBonusPct: 50 };

const savedSimulation = (firmName: string): SavedSimulation => ({
  id: 's1',
  createdAt: '2026-12-22T00:00:00.000Z',
  firmName,
  firmModel: 'XFA',
  arbitrageInputs: arb,
  hedgeFactor: hedge,
  scenarioANet: 0,
  scenarioBFirstNet: 0,
  instrumentId: 'US100',
  propFirmLot: 1,
  brokerHedgeLot: 1,
  requiredEquityUsd: 0,
  realDepositUsd: 0,
  bonusPct: 100,
});

const html = <P extends object>(component: (props: P) => unknown, props: P) =>
  renderToStaticMarkup(createElement(component as never, props as never));

function screens(firm: PropFirmPreset): Record<string, string> {
  const firms: ComponentProps<typeof PropFirmsModule> = {
    firms: [firm],
    selectedFirmId: firm.id,
    onApplyFirm: noop,
    onSaveFirm: noop,
    onDeleteFirm: noop,
    onResetFirms: noop,
    simulations: [savedSimulation(firm.name)],
    onLoadSimulation: noop,
    onDeleteSimulation: noop,
    onClearSimulations: noop,
    onConsultIntent: noop,
  };
  return {
    barra: html(ContextToolbar, {
      firms: [firm],
      selectedFirmId: firm.id,
      onSelectFirm: noop,
      theme: 'dark' as const,
      onToggleTheme: noop,
      onSaveSimulation: noop,
      hedgeFactor: hedge,
      propFirmLot: 1,
      brokerHedgeLot: 1,
      realDepositUsd: 0,
    }),
    arbitragem: html(ArbitrageModule, {
      inputs: arb,
      outputs: calculateArbitrage(arb),
      firmId: firm.firmId,
      onChange: noop,
      onConsultIntent: noop,
    }),
    lotes: html(TradeSizingModule, {
      inputs: sizing,
      outputs: calculateTradeSizing(sizing, hedge),
      hedgeFactor: hedge,
      firmId: firm.firmId,
      onChange: noop,
      onConsultIntent: noop,
    }),
    capital: html(CapitalBonusModule, {
      inputs: capital,
      outputs: calculateCapitalBonus(capital, 2000, hedge),
      drawdownUsd: 2000,
      hedgeFactor: hedge,
      firmId: firm.firmId,
      onChange: noop,
      onConsultIntent: noop,
    }),
    monteCarlo: html(MonteCarloModule, {
      firm,
      arbitrageInputs: arb,
      hedgeFactor: hedge,
      desiredRiskUsd: 100,
      hedgeDuringFunded: false,
      onToggleHedgeDuringFunded: noop,
      protectDoubleLoss: true,
      onToggleProtectDoubleLoss: noop,
      requireHedgeCoverageForPayout: false,
      onToggleRequireHedgeCoverageForPayout: noop,
      funded101Enabled: false,
      onToggleFunded101: noop,
      funded101Inputs: {
        shortTargetUsd: 150,
        remainingDrawdownUsd: 1500,
        stopLossPoints: 100,
        activeDaysTarget: 5,
        statisticalWinRatePct: 92,
      },
      onChangeFunded101: noop,
      onConsultIntent: noop,
    }),
    simulacoesSalvas: html(PropFirmsModule, firms),
  };
}

test('cada tela com números de hedge marca a Topstep como sem autorização', () => {
  const marker = 'data-testid="hedge-unauthorized"';
  for (const [screen, markup] of Object.entries(screens(topstep))) {
    assert.ok(markup.includes(marker), `sem marca: ${screen}`);
  }
  for (const [screen, markup] of Object.entries(screens(other))) {
    assert.ok(!markup.includes(marker), `marca indevida: ${screen}`);
  }
});

test('preset personalizado com nome da Topstep mantém avisos e lacunas', () => {
  const custom: PropFirmPreset = {
    ...structuredClone(topstep),
    id: 'custom-1',
    isCustom: true,
    name: 'Minha TopStep XFA',
    firmId: 'minha-topstep-xfa',
  };
  assert.ok(getPolicyBadges(custom.firmId).length === 2);
  assert.match(getFirmPolicyAlert(custom.firmId)!, /não tem autorização/);
  assert.match(getModelGapsNotice(custom.firmId)!, /Só em parte: MLL em tempo real/);
  assert.equal(assessEconomicCompatibility(custom).overall, 'compatible_with_limitations');
  assert.equal(getPolicyBadges('stop-step-capital').length, 0);
});

test('catálogo salvo legado não mantém hedge como estratégia permitida na Topstep', () => {
  // Formato plano anterior aos campos contratuais: a normalização lista hedge.
  const legacy = (name: string) => ({ id: `custom-${name}`, name, model: 'XFA', isCustom: true });
  for (const stored of ['2026-nov-contractual-v3', CURRENT_CATALOG_VERSION]) {
    const { firms } = migrateFirmsCatalog([legacy('Topstep'), legacy('Outra Mesa')], stored);
    const strategies = (name: string) =>
      firms.find((f) => f.id === `custom-${name}`)!.evaluationRules.permittedStrategies;
    assert.deepEqual(strategies('Topstep'), [], stored);
    assert.match(strategies('Outra Mesa').join(), /Hedge/, stored);
  }
});

test('exportações levam a marca junto, só para a Topstep', () => {
  const sims = [savedSimulation('Topstep'), savedSimulation('Tradeify')];
  const csv = exportSimulationsToCsv(sims).split('\n');
  assert.ok(csv[0]!.includes('Hedge_Sem_Autorizacao'));
  assert.deepEqual(csv.slice(1).map((row) => row.endsWith('sim"')), [true, false]);
  assert.deepEqual(classifySimulations(sims).map((s) => s.hedgeSemAutorizacao), [true, undefined]);

  const records = sims.map(
    (sim) =>
      ({
        id: sim.firmName,
        type: 'scenario_save',
        categories: [],
        status: 'completed',
        snapshot: { firmName: sim.firmName },
        version: { app: 'x', recordSchema: 1 },
      }) as unknown as HistoryRecord,
  );
  const rows = buildHistoryCsv(records).trim().split('\n');
  assert.deepEqual(rows.slice(1).map((row) => row.endsWith('sim"')), [true, false]);
  // A redação de segredos não pode engolir a marca.
  const exported = JSON.parse(buildHistoryJson(records)) as { records: Record<string, unknown>[] };
  assert.deepEqual(exported.records.map((r) => r.hedgeSemAutorizacao), [true, undefined]);
});
