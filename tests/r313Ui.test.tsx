/**
 * R3.13 · UI do histórico Striking no Monte Carlo: o painel só aparece para
 * FundingPips, divulga a regra (as duas tabelas) e trata ausência como
 * desconhecido — nunca como zero.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { calculateArbitrage } from '../src/utils/quant/arbitrage.ts';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant.ts';

const stub = () => {};
const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 10000,
  evaluationFeeUsd: 399,
  activationFeeUsd: 0,
  additionalProfitUsd: 150,
  totalTargetUsd: 13000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 80,
  refundOnFirstPayout: false,
  refundOnPayoutNumber: 4,
};
const funded101Inputs = {
  shortTargetUsd: 150,
  remainingDrawdownUsd: 1500,
  stopLossPoints: 100,
  activeDaysTarget: 5,
  statisticalWinRatePct: 92,
};

function render(firm: PropFirmPreset): string {
  return renderToStaticMarkup(
    <MonteCarloModule
      firm={firm}
      arbitrageInputs={arb}
      hedgeFactor={calculateArbitrage(arb).hedgeFactor}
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
      onConsultIntent={stub}
    />,
  );
}

test('R3.13 UI: painel Striking visível só para FundingPips, com as duas tabelas e ausência ≠ zero', () => {
  const fp = BASE_CATALOG.find((f) => f.id === 'funding-pips-std-100k')!;
  const html = render(fp);
  assert.ok(html.includes('data-testid="mc-fundingpips-history"'), 'painel presente');
  assert.ok(html.includes('Striking System'), 'regra divulgada');
  assert.ok(html.includes('07/12/2026'), 'as duas gerações da tabela são explicadas');
  assert.ok(html.includes('ausente ≠ zero'), 'ausência nunca vira zero');
  assert.ok(html.includes('mc-fp-strike-warnings'), 'campo de avisos presente');
  assert.ok(html.includes('não declarado'), 'estado inicial é desconhecido, não zero');

  const ftmo = BASE_CATALOG.find((f) => f.id === 'ftmo-1step-50k-cfd')!;
  assert.ok(!render(ftmo).includes('mc-fundingpips-history'), 'painel não aparece para outras firmas');
});
