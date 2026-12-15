import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArbitrageModule } from '../src/components/ArbitrageModule.tsx';
import { DailySimulationModule } from '../src/components/DailySimulationModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs, DailyTradeEntry, FundedMethod101Inputs } from '../src/types/quant.ts';
import {
  calculateArbitrage,
  calculateFundedMethod101,
  runDailySimulation,
} from '../src/utils/quantEngine.ts';

// ---------------------------------------------------------------------------
// Ciclo B — testes de integração da interface: render server-side puro
// (react-dom/server, sem DOM) dos 4 módulos que exibem valores monetários.
// Cada teste monta o módulo com dados REAIS dos engines e afirma que strings
// críticas (rótulos + entradas novas) chegam ao markup final.
// ---------------------------------------------------------------------------

const firm = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(firm);

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 49,
  activationFeeUsd: 149,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};
const hedge = calculateArbitrage(arb).hedgeFactor;

const funded101Inputs: FundedMethod101Inputs = {
  shortTargetUsd: 150,
  remainingDrawdownUsd: 1500,
  stopLossPoints: 100,
  activeDaysTarget: 5,
  statisticalWinRatePct: 92,
};

const stub = () => {};
const consultStub = (_intent: string, _prompt: string) => {};

test('integração: MonteCarloModule renderiza config + nova entrada de excursão adversa', () => {
  const html = renderToStaticMarkup(
    <MonteCarloModule
      firm={firm}
      arbitrageInputs={arb}
      hedgeFactor={hedge}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={funded101Inputs}
      onChangeFunded101={stub}
      onConsultIntent={consultStub}
    />
  );
  // Campos de config essenciais + input B-02 (Ciclo A) presentes no markup.
  assert.ok(html.includes('Win Rate'), 'label Win Rate ausente');
  assert.ok(html.includes('mc-adverse-offset'), 'input de excursão adversa ausente');
  assert.ok(html.includes('Risco/Retorno'), 'label R:R ausente');
  // B-15 (Q-10): defaults expostos nos labels + nota de parâmetro estilizado.
  assert.ok(html.includes('padrão 58'), 'default do win rate exposto');
  assert.ok(html.includes('padrão 0,75'), 'default do R:R exposto');
  assert.ok(html.includes('Parâmetros estilizados'), 'nota de estilização ausente');
  // Ciclo F · B: sem rótulo de EV enganoso; população/denominador divulgados.
  assert.ok(!html.includes('Valor Esperado (EV'), 'rótulo EV enganoso ainda presente');
  // R1: o default passou a ser a JORNADA COMPLETA — o rótulo precisa nomear
  // a estimativa (incondicional, fim por stop ou horizonte) e divulgar o
  // horizonte; o modo legado '1º Pقيto' continua coberto no displayModel.test.
  assert.ok(html.includes('Resultado da Jornada'), 'rótulo da jornada ausente');
  assert.ok(html.includes('incondicional'), 'estimativa incondicional não divulgada');
  assert.ok(html.includes('Jornada Concluída'), 'linha de horizonte ausente');
  assert.ok(html.includes('todos os runs'), 'divulgação da contagem negativa ausente');
  // Ciclo G · B: o cone de percentis diários também divulga a população.
  // R1: o texto da população é por modo (lifecycle: 'incondicional sobre N de M
  // runs'; legado: 'N de M runs terminais') — o cone nunca fica sem denominador.
  assert.ok(html.includes('Percentis diários'), 'divulgação do cone ausente');
  assert.ok(
    html.includes('runs terminais') || html.includes('incondicional sobre'),
    'população do cone ausente'
  );
  assert.ok(html.includes('92%'), 'win rate funded default exposto');
});

test('integração: ArbitrageModule renderiza cenários com valores do engine', () => {
  const html = renderToStaticMarkup(
    <ArbitrageModule
      inputs={arb}
      outputs={calculateArbitrage(arb)}
      contractValidation={null}
      onChange={stub}
      onConsultIntent={consultStub}
    />
  );
  assert.ok(html.includes('Auditar Cenário com IA'), 'ação principal ausente');
  // Valor monetário formatado pelo displayModel (drawdown −$2.000,00).
  assert.ok(html.includes('-$2.000,00'), 'valor do drawdown formatado ausente');
  // B-13 (Q-06): aviso de hedge perfeito sempre visível.
  assert.ok(html.includes('Pressuposto de hedge perfeito'), 'aviso B-13 ausente');
  assert.ok(html.includes('sem slippage, basis risk'), 'descrição B-13 ausente');
});

test('integração: DailySimulationModule renderiza entries + inputs B-02', () => {
  const entries: DailyTradeEntry[] = [
    { id: 'd1', mesaPnlUsd: 500, intradayPeakOffsetUsd: 0, intradayAdverseOffsetUsd: 100 },
  ];
  const summary = runDailySimulation(entries, firm, arb, hedge, true);
  const outputs = calculateFundedMethod101(funded101Inputs, 'US100', 1, arb, hedge, true);
  const html = renderToStaticMarkup(
    <DailySimulationModule
      firm={firm}
      entries={entries}
      summary={summary}
      arbitrageInputs={arb}
      hedgeFactor={hedge}
      drawdownUsd={2000}
      desiredRiskUsd={100}
      hedgeDuringFunded={false}
      onToggleHedgeDuringFunded={stub}
      protectDoubleLoss
      onToggleProtectDoubleLoss={stub}
      requireHedgeCoverageForPayout={false}
      onToggleRequireHedgeCoverageForPayout={stub}
      funded101Enabled={false}
      onToggleFunded101={stub}
      funded101Inputs={funded101Inputs}
      funded101Outputs={outputs}
      onChangeFunded101={stub}
      instrumentId="US100"
      customPointValueUsd={1}
      onChangeInstrument={stub}
      onAddEntry={stub}
      onUpdateEntry={stub}
      onRemoveEntry={stub}
      onRunRandomSimulation={stub}
      onLoadApprovalPreset={stub}
      onLoadStopOutPreset={stub}
      onClearEntries={stub}
      onConsultIntent={consultStub}
    />
  );
  // Linha da entry + campo novo de excursão adversa (B-02/Ciclo A).
  assert.ok(html.includes('daily-adverse-input'), 'input de excursão adversa ausente');
  assert.ok(html.includes('Excursão Adversa Intradiária'), 'label da excursão ausente');
});

test('integração: PortfolioQuantModule renderiza cabeçalho e abas do portfólio', () => {
  const html = renderToStaticMarkup(
    <PortfolioQuantModule
      firms={DEFAULT_PROP_FIRMS_2026}
      activeFirm={firm}
      arbitrageInputs={arb}
      hedgeFactor={hedge}
      onConsultIntent={consultStub}
    />
  );
  assert.ok(
    html.includes('Portfólio Multi-Mesa, Sobrevivência e Otimização Contratual'),
    'cabeçalho do módulo ausente'
  );
  assert.ok(html.includes('Sobrevivência &amp; Liquidez'), 'aba de sobrevivência ausente');
  // B-17 (Q-12): toggle de encerrar fluxos ao breach.
  assert.ok(html.includes('stop-flows-on-breach'), 'toggle B-17 ausente');
  assert.ok(html.includes('Encerrar fluxos de caixa'), 'label B-17 ausente');
  // Ciclo G · B: KPIs da Fase 11 divulgam o denominador (iterações).
  assert.ok(
    html.includes('iterações do Monte Carlo de portfólio'),
    'denominador das iterações da Fase 11 ausente'
  );
});
