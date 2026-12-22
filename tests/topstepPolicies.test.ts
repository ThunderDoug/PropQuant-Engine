import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContextToolbar } from '../src/components/ContextToolbar.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { formToPreset, presetToForm, PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import {
  getFirmPolicyAlert,
  getProgramAvailability,
  HEDGING_POLICIES,
  TOPSTEP_MODEL_COVERAGE,
} from '../src/data/firmPolicies.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';

// Disponibilidade, hedge, catálogo salvo e edição de presets.
// Ver docs/audit/topstep-2026-12-auditoria.md.

function preset(id: string): PropFirmPreset {
  const found = DEFAULT_PROP_FIRMS_2026.find((f) => f.id === id);
  assert.ok(found, `preset ausente: ${id}`);
  return found;
}

const standard = preset('topstep-50k');
const consistency = preset('topstep-combine-50k-xfa');
// Firma sem política de hedge registrada (a Lucid passou a ter uma).
const otherFirm = preset('tradeify-select-flex-50k');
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

const toolbar = (firm: PropFirmPreset) =>
  renderToStaticMarkup(
    createElement(ContextToolbar, {
      firms: [firm],
      selectedFirmId: firm.id,
      onSelectFirm: noop,
      theme: 'dark',
      onToggleTheme: noop,
      onSaveSimulation: noop,
      hedgeFactor: 1,
      propFirmLot: 1,
      brokerHedgeLot: 1,
      realDepositUsd: 0,
    })
  );

/** O que vai para o localStorage (sem chaves `undefined`). */
const persisted = (firm: PropFirmPreset) => JSON.parse(JSON.stringify(firm)) as PropFirmPreset;

test('Brasil: vale para novos clientes, não para os já ativos, e os presets continuam', () => {
  assert.equal(getProgramAvailability('topstep', 'BR', 'new'), 'unavailable');
  assert.equal(getProgramAvailability('topstep', 'BR', 'existing'), 'not_affected');
  // Não haver restrição registrada não confirma disponibilidade.
  assert.equal(getProgramAvailability('topstep', 'US', 'new'), 'no_known_restriction');
  assert.equal(getProgramAvailability(otherFirm.firmId, 'BR', 'new'), 'no_known_restriction');

  assert.deepEqual(
    DEFAULT_PROP_FIRMS_2026.filter((f) => f.firmId === 'topstep').map((f) => f.id),
    ['topstep-50k', 'topstep-combine-50k-xfa']
  );
  const alert = getFirmPolicyAlert('topstep')!;
  assert.match(alert, /desde 15\/12\/2026, novos clientes não podem comprar o Trading Combine/);
  assert.match(alert, /Clientes que já eram ativos não são afetados/);
});

test('hedge na Topstep nunca aparece como permitido', () => {
  for (const firm of [standard, consistency]) {
    assert.deepEqual(firm.evaluationRules.permittedStrategies, []);
    assert.doesNotMatch(JSON.stringify(firm), /hedge/i);
  }
  const policy = HEDGING_POLICIES.find((p) => p.firmId === 'topstep')!;
  assert.equal(policy.status, 'NOT_AUTHORIZED');
  assert.equal(policy.scopes.ownAccounts, 'PROHIBITED');
  assert.match(policy.openQuestion, /outside \(non-Topstep\) broker/);
  // O motor não aplica a proibição: continua calculando o hedge.
  assert.equal(
    TOPSTEP_MODEL_COVERAGE.find((c) => c.materialId === 'hedge_authorization')!.support,
    'not_implemented'
  );
  assert.match(getFirmPolicyAlert('topstep')!, /não está autorizado.*VPN.*confirmação escrita/);
  assert.equal(getFirmPolicyAlert(otherFirm.firmId), undefined);
  assert.equal(getFirmPolicyAlert(undefined), undefined);
});

test('os selos aparecem na tabela de mesas e no seletor do portfólio', () => {
  const table = renderToStaticMarkup(
    createElement(PropFirmsModule, {
      firms: [standard, otherFirm],
      selectedFirmId: standard.id,
      onApplyFirm: noop,
      onSaveFirm: noop,
      onDeleteFirm: noop,
      onResetFirms: noop,
      simulations: [],
      onLoadSimulation: noop,
      onDeleteSimulation: noop,
      onClearSimulations: noop,
      onConsultIntent: noop,
    })
  );
  assert.equal(table.split('>Hedge não autorizado<').length - 1, 1);
  assert.equal(table.split('>Indisponível p/ novos no Brasil<').length - 1, 1);

  const portfolio = renderToStaticMarkup(
    createElement(PortfolioQuantModule, {
      firms: [standard, otherFirm],
      activeFirm: standard,
      arbitrageInputs: arb,
      hedgeFactor: 1,
      onConsultIntent: noop,
    })
  );
  assert.match(portfolio, /<option[^>]*>Topstep — [^<]*Hedge não autorizado/);
});

test('barra de contexto: política, lacunas do modelo e preset editado', () => {
  // Catálogo salvo na mesma versão, com o texto antigo.
  const saved = structuredClone(standard);
  saved.operationalAlert = 'texto antigo';
  const { firms } = migrateFirmsCatalog([saved], CURRENT_CATALOG_VERSION);

  const html = toolbar(firms[0]!);
  assert.match(html, /Política Topstep:/);
  assert.match(html, /texto antigo/);
  assert.match(html, /Só em parte: .*Scaling Plan da XFA/);
  assert.doesNotMatch(html, /Preset oficial editado/);
  assert.match(html, /salvo com regras antigas/);
  assert.doesNotMatch(toolbar(standard), /salvo com regras antigas/);

  const edited = formToPreset({ ...presetToForm(standard), evaluationFeeUsd: 95 }, standard);
  assert.match(toolbar(edited), /Preset oficial editado por você/);
  assert.doesNotMatch(toolbar(otherFirm), /Política|Modelo parcial|Preset oficial editado/);
});

test('catálogo da versão anterior recebe as regras novas sem tocar no que é do usuário', () => {
  const outdated = structuredClone(standard);
  outdated.evaluationRules.consistency.pct.value = 50;
  delete outdated.fundedRules.requireCycleNetProfit;

  const edited = structuredClone(consistency);
  edited.verificationStatus = 'user_assumed';
  edited.rulesSummary = 'editado por mim';

  const custom: PropFirmPreset = {
    ...structuredClone(standard),
    id: 'custom-1',
    isCustom: true,
    verificationStatus: 'user_assumed',
  };

  const { firms, migratedFrom } = migrateFirmsCatalog(
    [outdated, edited, custom],
    '2026-nov-contractual-v3'
  );
  const byId = new Map(firms.map((f) => [f.id, f]));
  assert.equal(migratedFrom, '2026-nov-contractual-v3');
  assert.deepEqual(byId.get(standard.id), standard);
  assert.deepEqual(byId.get(consistency.id), edited);
  assert.deepEqual(byId.get('custom-1'), custom);
});

test('salvar o formulário sem mudanças devolve o próprio preset', () => {
  for (const firm of DEFAULT_PROP_FIRMS_2026) {
    assert.equal(formToPreset(presetToForm(firm), firm), firm, firm.id);
  }
});

test('editar a taxa muda só a taxa, em todos os presets do catálogo', () => {
  for (const firm of DEFAULT_PROP_FIRMS_2026) {
    const fee = (firm.pricing.evaluationFee.value ?? firm.evaluationFeeUsd) + 7;
    const saved = formToPreset({ ...presetToForm(firm), evaluationFeeUsd: fee }, firm);

    const expected = structuredClone(firm);
    expected.verificationStatus = 'user_assumed';
    expected.contractVersion = saved.contractVersion;
    expected.evaluationFeeUsd = fee;
    expected.pricing.evaluationFee = saved.pricing.evaluationFee;
    // Reset e mensalidade só acompanham a taxa quando já eram iguais a ela.
    if (firm.pricing.resetFee.value === firm.pricing.evaluationFee.value) {
      expected.pricing.resetFee = saved.pricing.resetFee;
    }
    const subscription = firm.pricing.monthlySubscription.value ?? 0;
    if (subscription > 0 && subscription === firm.pricing.evaluationFee.value) {
      expected.pricing.monthlySubscription = saved.pricing.monthlySubscription;
      assert.equal(saved.pricing.monthlySubscription.value, fee, firm.id);
    }
    assert.deepEqual(persisted(saved), persisted(expected), firm.id);
    assert.equal(saved.pricing.evaluationFee.status, 'user_assumed');
  }
});

test('editar DLL, drawdown ou nome preserva o que o formulário não mostra', () => {
  const dll = formToPreset({ ...presetToForm(standard), dailyLossLimitUsd: 1000 }, standard);
  for (const rules of [dll.evaluationRules, dll.fundedRules]) {
    assert.equal(rules.dailyLossLimit.methodology, 'balance_based');
    assert.equal(rules.dailyLossLimit.amountUsd.value, 1000);
    assert.equal(rules.dailyLossLimit.timezone, 'America/Chicago');
    assert.equal(rules.maxDrawdown.lockOffsetUsd, 0);
    assert.equal(rules.maxDrawdown.realTimeBreach, true);
  }
  assert.equal(dll.fundedRules.maxDrawdown.lockAfterFirstPayout, true);
  assert.equal(dll.fundedRules.requireCycleNetProfit, true);
  assert.equal(dll.fundedRules.maxWithdrawalPct.value, 50);
  assert.deepEqual(dll.sourceUrls, standard.sourceUrls);

  // Quem troca o método de drawdown deixa de herdar as regras do método antigo.
  const method = formToPreset(
    { ...presetToForm(standard), fundedDrawdownMethod: 'static' },
    standard
  );
  assert.equal(method.fundedRules.maxDrawdown.lockOffsetUsd, null);
  assert.equal(method.fundedRules.maxDrawdown.realTimeBreach, undefined);
  assert.equal(method.fundedRules.maxDrawdown.lockAfterFirstPayout, undefined);
  assert.equal(method.evaluationRules.maxDrawdown.lockOffsetUsd, 0);

  // Renomear não muda a firma: os avisos dela continuam.
  const renamed = formToPreset({ ...presetToForm(standard), name: 'Minha Topstep' }, standard);
  assert.equal(renamed.name, 'Minha Topstep');
  assert.equal(renamed.firmId, 'topstep');
});
