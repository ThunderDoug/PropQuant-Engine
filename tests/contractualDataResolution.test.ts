/**
 * Resolução contratual Apex/UProfit (2026-12-30) · as três incógnitas seguem
 * fail-closed porque a evidência oficial não publica um valor utilizável:
 *
 * - Apex 50K/25K EOD (produtos novos pós-2026-03-01): a documentação oficial
 *   confirma taxa de ativação de PA única (não é mensalidade), paga em até
 *   7 dias após o "Passed", separada do preço promocional da avaliação, e a
 *   existência da variante "No Activation Fee" ($0). Porém o valor da variante
 *   Standard só aparece no configurador de checkout (não acessível como
 *   documento) e os snapshots de terceiros conflitam ($119–$149 no 50K).
 *   Logo: `missing`, nunca zero nem valor copiado.
 * - UProfit 25K: nenhum catálogo oficial DAY/DAY 2.0 lista um plano 25K
 *   (DAY: 50/100/150K; DAY 2.0: 10/50/100/150K). O único 25K oficial é o
 *   legado "Drawdown Killer" (estático $2,000, meta $2,500, indisponível),
 *   com termos diferentes do preset. Logo: DD funded `null/unverified`.
 *
 * Relatório completo: docs/audit/contractual-data-resolution-apex-uprofit.md
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

const catalog = (id: string): PropFirmPreset => structuredClone(BASE_CATALOG.find((f) => f.id === id)!);

test('Apex 50K/25K: activationFee segue missing (null), nunca zero nem verificado', () => {
  for (const id of ['apex-50k-eod-pa', 'apex-25k-eod'] as const) {
    const fee = catalog(id).pricing.activationFee;
    assert.equal(fee.value, null, `${id}: valor deve permanecer null`);
    assert.equal(fee.status, 'missing', `${id}: status deve permanecer missing`);
    assert.ok(fee.missingReason && fee.missingReason.length > 0, `${id}: missingReason obrigatório`);
    assert.notEqual(fee.value, 0, `${id}: ausência não pode virar zero`);
  }
});

test('UProfit 25K: funded DD segue null/unverified (sem plano DAY 25K oficial)', () => {
  const rule = catalog('uprofit-25k-eod').fundedRules.maxDrawdown;
  assert.equal(rule.amountUsd.value, null);
  assert.equal(rule.amountUsd.status, 'unverified');
  assert.notEqual(rule.amountUsd.value, 2000, 'Drawdown Killer legado não é o plano do preset');
  assert.equal(catalog('uprofit-25k-eod').evaluationRules.phase1TargetUsd.value, 1500,
    'meta do preset deve permanecer distinta dos $2,500 do Drawdown Killer legado');
  assert.match(catalog('uprofit-25k-eod').positionLimits?.notes ?? '', /legado 25K/i,
    'o preset deve continuar identificado como possível linha legada');
});

test('nenhum dos três campos foi marcado verified sem evidência de campo', () => {
  assert.notEqual(catalog('apex-50k-eod-pa').pricing.activationFee.status, 'verified');
  assert.notEqual(catalog('apex-25k-eod').pricing.activationFee.status, 'verified');
  assert.notEqual(catalog('uprofit-25k-eod').fundedRules.maxDrawdown.amountUsd.status, 'verified');
});
