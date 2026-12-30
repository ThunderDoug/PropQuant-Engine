/**
 * O que o produto diz saber sobre UProfit DAY 50K, FXIFY Expert 50K e Apex 25K:
 * regra conferida, versão da conta e premissa do motor ficam separadas e chegam aos
 * avisos, ao cenário salvo e à comparação. Nenhum resultado pode depender disso.
 * Fontes: docs/audit/post-payout-drawdown-contractual-verification.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecordDetail } from '../src/components/HistoryModule.tsx';
import { MonteCarloModule } from '../src/components/MonteCarloModule.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { formToPreset, presetToForm, PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { HistoryRecord } from '../src/types/history.ts';
import type { ArbitrageInputs, PropFirmPreset, SavedSimulation } from '../src/types/quant.ts';
import { migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { buildHistoryCsv } from '../src/utils/history.ts';
import { buildScenarioEvidence, cloneWithProvenance, collectContractEvidence } from '../src/utils/quant/provenance.ts';
import {
  ENGINE_VERSION,
  getScenarioComparisonNotice,
  joinRuleCaveats,
  normalizeSavedSimulation,
} from '../src/utils/quant/savedScenarioEvidence.ts';
import {
  describeFundedFloorRule,
  evaluatePayoutEligibility,
  exportSimulationsToCsv,
  runDailySimulation,
  runMonteCarloSimulation,
} from '../src/utils/quantEngine.ts';

const UPROFIT = 'uprofit-day-eod-50k';
const FXIFY = 'fxify-futures-expert-50k';
const APEX = 'apex-25k-eod';
const AFFECTED = [UPROFIT, FXIFY, APEX];

const stub = () => {};
const catalog = (id: string): PropFirmPreset => structuredClone(BASE_CATALOG.find((f) => f.id === id)!);
const caveats = (firm: PropFirmPreset) => validateFirmContract(firm).ruleCaveats;
const evidenceOf = (firm: PropFirmPreset, path: string) =>
  collectContractEvidence(firm).find((item) => item.id === `${firm.id}.${path}`)!;
const arbitrage = (firm: PropFirmPreset): ArbitrageInputs => ({
  hedgeFactorMode: 'fee_only', drawdownUsd: firm.maxDrawdownUsd, evaluationFeeUsd: 0, activationFeeUsd: 0,
  additionalProfitUsd: 0, totalTargetUsd: 0, payoutGrossProfitUsd: 100,
  profitSplitPct: firm.fundedRules.profitSplitPct.value!, refundOnFirstPayout: false,
});
/** O snapshot que `scenario_save`, `mc_run` e `daily_run` gravam, só com o que a comparação lê. */
const saved = (firm: PropFirmPreset, engineVersion = ENGINE_VERSION) => ({
  snapshot: { ruleCaveats: joinRuleCaveats(caveats(firm)), evidence: { engineVersion } } as Record<string, unknown>,
});

test('UProfit DAY 50K: o piso de 2025 é evidência histórica, não regra verificada da DAY 2.0', () => {
  const firm = catalog(UPROFIT);
  const { maxDrawdown, profitBufferUsd } = firm.fundedRules;
  // A regra e a fonte continuam no preset, com os mesmos valores.
  assert.equal(maxDrawdown.amountUsd.value, 2000);
  assert.equal(maxDrawdown.methodology, 'trailing_eod_locked');
  assert.equal(maxDrawdown.lockOffsetUsd, 0);
  assert.match(maxDrawdown.amountUsd.sourceUrl!, /cuentas-day-38280041407892$/);
  assert.equal(profitBufferUsd.value, 2500);

  assert.equal(maxDrawdown.amountUsd.status, 'historical');
  assert.equal(profitBufferUsd.status, 'unverified');
  assert.notEqual(firm.verificationStatus, 'verified');
  assert.equal(maxDrawdown.amountUsd.uncertainApplicability!.earliestSourceDate, '2025-06-09');
  assert.equal(profitBufferUsd.uncertainApplicability!.earliestSourceDate, '2025-07-03');
  for (const item of collectContractEvidence(firm).filter((e) => e.sourceUrl?.includes('uprofit.com'))) {
    assert.notEqual(item.status, 'verified', item.id);
    assert.match(item.limitations!, /DAY de 2025 .* DAY 2\.0/, item.id);
  }

  assert.equal(caveats(firm).length, 1);
  assert.match(caveats(firm)[0]!, /^Versão da conta não confirmada: .*DAY 2\.0.*Drawdown Máximo \(Funded\).*Buffer de Lucro/);
  assert.match(describeFundedFloorRule(firm)!, /e para \(versão da conta não confirmada\)$/);
});

test('FXIFY Expert 50K: o teto é verificado; somar o bruto é premissa à parte', () => {
  const firm = catalog(FXIFY);
  const { maxTotalPayoutsUsd, maxTotalPayoutsBasis, maxWithdrawalPct, withdrawalPctSchedule } = firm.fundedRules;
  assert.deepEqual([maxTotalPayoutsUsd!.value, maxTotalPayoutsUsd!.status], [5000, 'verified']);
  assert.deepEqual([maxTotalPayoutsBasis!.value, maxTotalPayoutsBasis!.status], ['gross', 'unverified']);
  assert.deepEqual(
    [maxWithdrawalPct, ...withdrawalPctSchedule!.map((tier) => tier.pct)].map((pct) => [pct.value, pct.status]),
    [60, 70, 80, 90, 100].map((pct) => [pct, 'verified']),
  );
  assert.match(firm.operationalAlert!, /^LEGADO/);
  assert.equal(evidenceOf(firm, 'fundedRules.maxTotalPayoutsUsd').status, 'verified');
  assert.match(evidenceOf(firm, 'fundedRules.maxTotalPayoutsBasis').limitations!, /antes ou depois do split/);

  // Um preset editado antes desta versão não tem o campo da base: a premissa vale igual.
  const withoutBasis = catalog(FXIFY);
  delete withoutBasis.fundedRules.maxTotalPayoutsBasis;
  for (const f of [firm, withoutBasis]) {
    assert.equal(caveats(f).length, 1);
    assert.match(caveats(f)[0]!, /^Premissa operacional: .*brutos.*não diz se o teto é bruto ou líquido$/);
  }
  const confirmed = catalog(FXIFY);
  confirmed.fundedRules.maxTotalPayoutsBasis!.status = 'verified';
  assert.deepEqual(caveats(confirmed), []);

  // O motor segue no bruto: com $4.500 brutos já sacados ($4.050 líquidos) sobram $500.
  const steps = Array.from({ length: 14 }, () => ({ netMesaPnlUsd: 500 }));
  const payout = evaluatePayoutEligibility(57_000, steps, { ...firm, evaluationType: 'Instant' }, undefined, undefined, {
    brokerCumulativePnlUsd: 0, feesPaidCumulativeUsd: 0, feeRefundUsd: 0,
    payoutsReceivedCumulativeUsd: 4050, payoutsCompletedCount: 4, payoutsGrossDebitedCumulativeUsd: 4500,
  });
  assert.equal(payout.grossEligibleWithdrawalUsd, 500);
});

test('Apex 25K: valores verificados, com a data da fonte e sem data de vigência', () => {
  const firm = catalog(APEX);
  const fields = {
    'evaluationRules.maxDrawdown.amountUsd': [firm.evaluationRules.maxDrawdown.amountUsd, 1000, '2026-03-25'],
    'fundedRules.maxDrawdown.amountUsd': [firm.fundedRules.maxDrawdown.amountUsd, 1000, '2026-03-25'],
    'fundedRules.profitBufferUsd': [firm.fundedRules.profitBufferUsd, 1100, '2026-05-04'],
  } as const;
  for (const [path, [field, value, earliest]] of Object.entries(fields)) {
    assert.deepEqual([field.value, field.status], [value, 'verified'], path);
    assert.equal(field.uncertainApplicability!.earliestSourceDate, earliest, path);
    assert.equal(field.uncertainApplicability!.effectiveFrom, null, path);
    // A data de referência do catálogo não aparece como vigência da regra.
    const evidence = evidenceOf(firm, path);
    assert.deepEqual([evidence.status, evidence.effectiveDate], ['verified', undefined], path);
    assert.match(evidence.limitations!, /conta 25K mais antiga pode ter outros/, path);
  }
  assert.equal(caveats(firm).length, 1);
  assert.match(caveats(firm)[0]!, /^Versão da conta não confirmada: .*Avaliação.*Funded.*Buffer de Lucro/);
});

test('as ressalvas chegam ao preset, à simulação e ao portfólio; os outros 57 presets não têm nenhuma', () => {
  assert.deepEqual(BASE_CATALOG.filter((f) => caveats(f).length > 0).map((f) => f.id), AFFECTED);
  for (const id of AFFECTED) {
    const firm = catalog(id);
    const [text] = caveats(firm);
    const shown = {
      preset: renderToStaticMarkup(
        <PropFirmsModule
          firms={[firm]} selectedFirmId={firm.id} onApplyFirm={stub} onSaveFirm={stub} onDeleteFirm={stub} onResetFirms={stub}
          simulations={[]} onLoadSimulation={stub} onDeleteSimulation={stub} onClearSimulations={stub} onConsultIntent={stub}
        />,
      ),
      monteCarlo: renderToStaticMarkup(
        <MonteCarloModule
          firm={firm} arbitrageInputs={arbitrage(firm)} hedgeFactor={1} desiredRiskUsd={100}
          hedgeDuringFunded={false} onToggleHedgeDuringFunded={stub} protectDoubleLoss onToggleProtectDoubleLoss={stub}
          requireHedgeCoverageForPayout={false} onToggleRequireHedgeCoverageForPayout={stub}
          funded101Enabled={false} onToggleFunded101={stub} onChangeFunded101={stub} onConsultIntent={stub}
          funded101Inputs={{ remainingDrawdownUsd: firm.maxDrawdownUsd, shortTargetUsd: 100, stopLossPoints: 50, activeDaysTarget: 5, statisticalWinRatePct: 92 }}
        />,
      ),
      portfolio: renderToStaticMarkup(
        <PortfolioQuantModule firms={[...BASE_CATALOG]} activeFirm={firm} arbitrageInputs={arbitrage(firm)} hedgeFactor={1} onConsultIntent={stub} />,
      ),
    };
    for (const [screen, html] of Object.entries(shown)) assert.ok(html.includes(text!), `${id}: ${screen}`);

    if (!validateFirmContract(firm).isCompleteForSimulation) {
      assert.throws(() => runDailySimulation([], firm, arbitrage(firm), 1, false), /Taxa de Ativação Funded/, `${id}: diária bloqueada`);
    } else {
      const daily = runDailySimulation([], firm, arbitrage(firm), 1, false);
      assert.ok(daily.contractValidation.unverifiedWarnings.includes(text!), `${id}: diária`);
    }
  }
});

test('cenário salvo guarda as ressalvas; o registro antigo não ganha nenhuma', () => {
  for (const id of AFFECTED) {
    const firm = catalog(id);
    const sim = {
      id: 's1', createdAt: '2026-12-23T12:00:00.000Z', firmName: firm.name, firmModel: firm.model,
      arbitrageInputs: arbitrage(firm), hedgeFactor: 1, scenarioANet: 0, scenarioBFirstNet: 0, instrumentId: 'US100',
      propFirmLot: 1, brokerHedgeLot: 1, requiredEquityUsd: 0, realDepositUsd: 0, bonusPct: 0,
      engineVersion: ENGINE_VERSION, evidenceSnapshot: buildScenarioEvidence(firm),
    } satisfies SavedSimulation;
    const restored = normalizeSavedSimulation(cloneWithProvenance(sim)) as unknown as SavedSimulation;
    assert.deepEqual(restored.evidenceSnapshot!.ruleCaveats, caveats(firm));
    const csv = exportSimulationsToCsv([restored]);
    assert.match(csv.split('\n')[0]!, /Ressalvas_Regras"?$/);
    assert.ok(csv.includes(caveats(firm)[0]!), id);
    const list = renderToStaticMarkup(
      <PropFirmsModule
        firms={[catalog('lucid-50k-flex')]} selectedFirmId="lucid-50k-flex" onApplyFirm={stub} onSaveFirm={stub} onDeleteFirm={stub} onResetFirms={stub}
        simulations={[restored]} onLoadSimulation={stub} onDeleteSimulation={stub} onClearSimulations={stub} onConsultIntent={stub}
      />,
    );
    assert.ok(list.includes(caveats(firm)[0]!), id);

    const record = {
      id: 'h1', type: 'mc_run', categories: ['simulation'], timestamp: '2026-12-23T12:00:00.000Z', status: 'completed',
      version: { recordSchema: 1, app: '1.0.0' }, snapshot: { firmName: firm.name, plan: firm.model, ...saved(firm).snapshot },
    } as unknown as HistoryRecord;
    assert.ok(buildHistoryCsv([record]).includes(caveats(firm)[0]!), id);
    assert.ok(renderToStaticMarkup(<RecordDetail record={record} simulations={[]} onJumpTo={stub} />).includes(caveats(firm)[0]!), id);
  }

  // Apex salvo antes da correção: os $1.500 ficam, sem ressalva inventada nem valor novo.
  const { evidenceSnapshot, arbitrageInputs } = normalizeSavedSimulation({
    id: 'old', firmName: 'Apex Trader Funding', firmModel: '25K EOD PA', engineVersion: 'r9-2026-12-23',
    arbitrageInputs: { ...arbitrage(catalog(APEX)), drawdownUsd: 1500 }, evidenceSnapshot: { label: 'antigo' },
  }) as unknown as SavedSimulation;
  assert.equal(arbitrageInputs.drawdownUsd, 1500);
  assert.equal(evidenceSnapshot!.ruleCaveats, undefined);
});

test('comparar cenários com regras de certeza diferente mostra o aviso', () => {
  const lucid = catalog('lucid-50k-flex');
  for (const id of AFFECTED) {
    const firm = catalog(id);
    assert.equal(getScenarioComparisonNotice(saved(firm), saved(firm)), null, id);
    const notice = getScenarioComparisonNotice(saved(firm), saved(lucid))!;
    assert.ok(notice.includes(`A: ${caveats(firm)[0]}. B: sem ressalvas.`), id);
    assert.doesNotMatch(notice, /Motor/);
    // Registro anterior ao campo: diz que não sabe, em vez de "sem ressalvas".
    const old = { snapshot: { evidence: { engineVersion: 'r9-2026-12-23' } } };
    const both = getScenarioComparisonNotice(old, saved(firm))!;
    assert.match(both, /Motor r9-2026-12-23 × .*não são comparáveis.* A: ressalvas não registradas\. B: /);
  }
  assert.match(getScenarioComparisonNotice(saved(catalog(UPROFIT)), saved(catalog(APEX)))!, /A: .*DAY 2\.0.* B: .*25K mais antiga/);
  assert.equal(getScenarioComparisonNotice(saved(lucid), { snapshot: { evidence: { engineVersion: ENGINE_VERSION } } }), null);
});

test('catálogo salvo na v5: o preset oficial recebe a evidência nova; o editado e o próprio ficam', () => {
  const stored = AFFECTED.map((id) => {
    const firm = catalog(id);
    firm.verificationStatus = 'verified';
    delete firm.fundedRules.maxDrawdown.amountUsd.uncertainApplicability;
    delete firm.fundedRules.maxTotalPayoutsBasis;
    return firm;
  });
  const migrated = migrateFirmsCatalog(JSON.parse(JSON.stringify(stored)), '2026-nov-contractual-v5');
  assert.equal(migrated.migratedFrom, '2026-nov-contractual-v5');
  for (const id of AFFECTED) assert.deepEqual(migrated.firms.find((f) => f.id === id), catalog(id), id);

  const mine = [
    { ...stored[2]!, verificationStatus: 'user_assumed' as const, maxDrawdownUsd: 1500 },
    { ...stored[0]!, id: 'custom-1', isCustom: true },
  ];
  const kept = migrateFirmsCatalog(JSON.parse(JSON.stringify(mine)), '2026-nov-contractual-v5').firms;
  for (const firm of mine) assert.deepEqual(kept.find((f) => f.id === firm.id), JSON.parse(JSON.stringify(firm)), firm.id);
});

test('editar o preset: o valor digitado perde a ressalva dele, o resto continua com a sua', () => {
  const firm = catalog(APEX);
  const feeOnly = formToPreset({ ...presetToForm(firm), evaluationFeeUsd: 321 }, firm);
  assert.deepEqual(caveats(feeOnly), caveats(firm));
  const buffer = formToPreset({ ...presetToForm(firm), profitBufferUsd: 1600 }, firm);
  assert.equal(buffer.fundedRules.profitBufferUsd.value, 1600);
  assert.equal(buffer.fundedRules.profitBufferUsd.uncertainApplicability, undefined);
  assert.match(caveats(buffer)[0]!, /Drawdown Máximo \(Funded\), fonte de 2026-03-25\)$/);
});

test('a evidência não entra na conta: com tudo "verified", os resultados são os mesmos', () => {
  // Apex 25K está incompletamente precificado; ele é testado como bloqueado,
  // não com uma taxa inventada para contornar o gate.
  for (const id of AFFECTED.filter((id) => id !== APEX)) {
    const firm = catalog(id);
    const plain = catalog(id);
    plain.verificationStatus = 'verified';
    delete plain.fundedRules.maxTotalPayoutsBasis;
    for (const field of [plain.evaluationRules.maxDrawdown.amountUsd, plain.fundedRules.maxDrawdown.amountUsd, plain.fundedRules.profitBufferUsd]) {
      field.status = 'verified';
      delete field.uncertainApplicability;
    }
    const run = (preset: PropFirmPreset, evaluationType: PropFirmPreset['evaluationType']) => {
      const { runLedgers, runNets, expectedNetUsd } = runMonteCarloSimulation(
        { ...preset, evaluationType }, arbitrage(preset), 0,
        {
          numRuns: 100, seed: 7, maxDays: 60, runSeedStrategy: 'per_run', collectRunLedgers: true, collectRunNets: true,
          protectDoubleLoss: false, funded101Enabled: false, sizingMode: 'fixed_risk',
          baseRiskUsd: preset.maxDrawdownUsd * 0.15, rewardToRisk: 1.2, winRatePct: 60,
        },
      );
      return { runLedgers, runNets, expectedNetUsd };
    };
    for (const type of ['Instant', firm.evaluationType] as const) assert.deepEqual(run(firm, type), run(plain, type), `${id} ${type}`);
  }
});
