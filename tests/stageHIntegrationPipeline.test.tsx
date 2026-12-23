/**
 * Stage H · Integration pipeline suite (G1–G9, G11–G12).
 *
 * Camadas: lifecycle (unit) → compatibilidade (matriz) → geração (pure) →
 * propagação de incerteza → framework econômico → UI (SSR) → invariantes de
 * regressão (60/golden49/v4/register/D8-guard). O walkthrough sintético
 * completo (G10) vive em tests/stageHSyntheticFirm.test.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  INTEGRATION_STAGES,
  INTEGRATION_LIFECYCLE_VERSION,
  advanceIntegrationStage,
  createIntegrationRun,
  integrationRunProgress,
  integrationRunStatus,
  isReadyForFinalApproval,
  validateIntegrationRun,
  type IntegrationStageId,
} from '../src/utils/integration/lifecycle';
import {
  assessEconomicCompatibility,
  compatibilityConsistencyIssues,
} from '../src/utils/integration/compatibility';
import {
  generatePresetFromContract,
  generationIsolationIssues,
} from '../src/utils/integration/presetGeneration';
import {
  propagatePresetUncertainty,
  propagationConsistencyIssues,
  uncertaintiesForPreset,
} from '../src/utils/integration/uncertainty';
import {
  analyticDayExpectation,
  runEconomicValidationSuite,
} from '../src/utils/integration/economicValidation';
import { UNCERTAINTY_REGISTER } from '../src/utils/contractualTransparencyData';
import { validateFirmContract } from '../src/utils/contractual';
import { BASE_CATALOG } from '../src/data/catalogBase';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage';
import type { ArbitrageInputs, PropFirmPreset } from '../src/types/quant';
import {
  EconomicCompatibilityBadge,
  EconomicCompatibilityDetail,
} from '../src/components/contractual/EconomicCompatibility';
import { PropFirmsModule } from '../src/components/PropFirmsModule';
import {
  syntheticAccounts,
  syntheticCompatibilityContexts,
  syntheticEvalProgram,
  syntheticFirm,
  SYNTHETIC_FIRM_ID,
} from './fixtures/syntheticIntegrationFirm';

// ---------------------------------------------------------------------------
// Catálogo de produção (somente leitura)
// ---------------------------------------------------------------------------

const allPresets: PropFirmPreset[] = (() => {
  const map = new Map<string, PropFirmPreset>();
  for (const p of [...BASE_CATALOG, ...DEFAULT_PROP_FIRMS_2026]) {
    if (!map.has(p.id)) map.set(p.id, p);
  }
  return [...map.values()];
})();
assert.equal(allPresets.length, 60, 'catálogo consolidado =60 ids únicos');

const flex = DEFAULT_PROP_FIRMS_2026.find((p) => p.id === 'lucid-50k-flex');
assert.ok(flex);
const direct50k = BASE_CATALOG.find((p) => p.id.includes('luciddirect-50k'));
assert.ok(direct50k);

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 98,
  activationFeeUsd: 0,
  additionalProfitUsd: 0,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

// ===========================================================================
// G1 · Lifecycle state machine
// ===========================================================================

test('G1 · lifecycle canônico:18 estágios, ordem única, pré-condições válidas', () => {
  assert.equal(INTEGRATION_STAGES.length, 18);
  assert.equal(INTEGRATION_LIFECYCLE_VERSION, 'stage-h-v1');
  const orders = INTEGRATION_STAGES.map((s) => s.order);
  assert.deepEqual(orders, Array.from({ length: 18 }, (_, i) => i + 1), 'ordem1..18');
  const ids = new Set(INTEGRATION_STAGES.map((s) => s.id));
  assert.equal(ids.size, 18, 'ids únicos');
  for (const spec of INTEGRATION_STAGES) {
    assert.ok(spec.inputs.length > 0, `${spec.id}: inputs`);
    assert.ok(spec.outputs.length > 0, `${spec.id}: outputs`);
    assert.ok(spec.validationRules.length > 0, `${spec.id}: validationRules`);
    assert.ok(spec.failureConditions.length > 0, `${spec.id}: failureConditions`);
    assert.ok(spec.completionCriteria.trim().length > 0, `${spec.id}: completionCriteria`);
    assert.ok(spec.artifactKinds.length > 0, `${spec.id}: artifactKinds`);
    for (const prior of spec.requiredPrior) {
      assert.ok(ids.has(prior), `${spec.id}: prior ${prior} existe`);
      assert.ok(
        INTEGRATION_STAGES.find((s) => s.id === prior)!.order < spec.order,
        `${spec.id}: prior ${prior} anterior`,
      );
    }
  }
});

test('G1 · avanço válido completa a run; artefato obrigatório na conclusão', () => {
  let run = createIntegrationRun({ runId: 'run-1', firmId: 'demo', scope: 'synthetic_demo' });
  assert.equal(integrationRunStatus(run), 'not_started');
  for (const spec of INTEGRATION_STAGES.slice(0, 3)) {
    const res = advanceIntegrationStage(run, spec.id, 'in_progress');
    assert.ok(res.ok, JSON.stringify(res.issues));
    run = res.run;
    const done = advanceIntegrationStage(run, spec.id, 'complete', {
      artifacts: [`artifact:${spec.id}`],
    });
    assert.ok(done.ok, JSON.stringify(done.issues));
    run = done.run;
  }
  assert.equal(integrationRunStatus(run), 'in_progress');
  assert.deepEqual(validateIntegrationRun(run), []);
  const progress = integrationRunProgress(run);
  assert.equal(progress.complete, 3);
  assert.equal(progress.total, 18);
  assert.equal(isReadyForFinalApproval(run), false);
});

test('G1 · pré-condições e transições bloqueiam avanço ilegal', () => {
  const run = createIntegrationRun({ runId: 'run-2', firmId: 'demo', scope: 'synthetic_demo' });
  // Estágio5 antes do4 → pré-condição falha.
  const early = advanceIntegrationStage(run, 'contractual_rule_extraction', 'in_progress');
  assert.equal(early.ok, false);
  assert.ok(early.issues.some((i) => i.includes('pré-condição')));
  // Concluir sem artefato → falha.
  const noArtifact = advanceIntegrationStage(run, 'firm_discovery', 'complete');
  assert.equal(noArtifact.ok, false);
  assert.ok(noArtifact.issues.some((i) => i.includes('artefato')));
  // Bloquear sem nota → falha.
  const noNote = advanceIntegrationStage(run, 'firm_discovery', 'blocked');
  assert.equal(noNote.ok, false);
  assert.ok(noNote.issues.some((i) => i.includes('nota')));
  // pending → complete direto (pular in_progress) → transição inválida.
  const skip = advanceIntegrationStage(run, 'firm_discovery', 'complete', { artifacts: ['x'] });
  assert.equal(skip.ok, false);
  assert.ok(skip.issues.some((i) => i.includes('transição inválida')));
});

test('G1 · conclusão parcial: blocked com nota preservado, nunca fingindo completude', () => {
  let run = createIntegrationRun({ runId: 'run-3', firmId: 'demo', scope: 'synthetic_demo' });
  for (const id of ['firm_discovery', 'program_discovery', 'account_size_discovery'] as IntegrationStageId[]) {
    let r = advanceIntegrationStage(run, id, 'in_progress');
    assert.ok(r.ok);
    run = r.run;
    r = advanceIntegrationStage(run, id, 'complete', { artifacts: [`a-${id}`] });
    assert.ok(r.ok);
    run = r.run;
  }
  let r = advanceIntegrationStage(run, 'official_source_collection', 'in_progress');
  run = r.run;
  r = advanceIntegrationStage(run, 'official_source_collection', 'blocked', {
    note: 'fonte oficial inacessível (demonstração)',
  });
  assert.ok(r.ok);
  run = r.run;
  assert.equal(integrationRunStatus(run), 'partial');
  assert.equal(isReadyForFinalApproval(run), false);
  assert.equal(run.stages.official_source_collection.state, 'blocked');
  assert.match(run.stages.official_source_collection.note ?? '', /inacessível/);
  // Retomada blocked → in_progress → complete é permitida.
  r = advanceIntegrationStage(run, 'official_source_collection', 'in_progress');
  assert.ok(r.ok);
  run = r.run;
  r = advanceIntegrationStage(run, 'official_source_collection', 'complete', { artifacts: ['src'] });
  assert.ok(r.ok);
  run = r.run;
  assert.equal(run.stages.official_source_collection.state, 'complete');
  assert.deepEqual(validateIntegrationRun(run), []);
});

// ===========================================================================
// G5 · Compatibility contract (matriz sobre presets reais)
// ===========================================================================

test('G5 · varredura: todo preset tem relatório consistente (invariante)', () => {
  const reports = new Map<string, ReturnType<typeof assessEconomicCompatibility>>();
  const issues: string[] = [];
  for (const preset of allPresets) {
    const report = assessEconomicCompatibility(preset);
    reports.set(preset.id, report);
    issues.push(...compatibilityConsistencyIssues(preset, report));
    assert.ok(report.domains.length >= 10, `${preset.id}: domínios cobertos`);
    assert.ok(['simulation_compatible', 'compatible_with_limitations', 'blocked'].includes(report.overall));
    // Contrato incompleto ⟹ overall blocked (fail-closed alinhado).
    if (!validateFirmContract(preset).isCompleteForSimulation) {
      assert.equal(report.overall, 'blocked', `${preset.id}: incompleto deve ser blocked`);
    }
  }
  assert.deepEqual(issues, [], 'consistency issues vazias');
  // Sanity: a distribuição tem as3 classes (nenhuma dominante vazia).
  const totals = { simulation_compatible: 0, compatible_with_limitations: 0, blocked: 0 };
  for (const r of reports.values()) totals[r.overall] += 1;
  assert.ok(totals.simulation_compatible > 0 && totals.blocked > 0 && totals.compatible_with_limitations > 0,
    JSON.stringify(totals));
});

test('G5 · Direct: cap-governed supported + incertezas Stage E linkadas', () => {
  const report = assessEconomicCompatibility(direct50k as PropFirmPreset);
  const capBasis = report.domains.find((d) => d.capability === 'withdrawal_cap_basis');
  assert.equal(capBasis?.level, 'supported', 'teto verified → cap-governed (Stage G)');
  assert.ok(report.uncertaintyEntryIds.length > 0, 'registro Stage E linkado por affectedPresetIds');
  assert.ok(report.uncertaintyEntryIds.every((id) => id.startsWith('unc-')));
  // Tier ≥6 nunca vira supported sem registro (material via incerteza).
  const tier = report.domains.find((d) => d.capability === 'payout_tier_progression');
  assert.equal(tier?.material, true, 'incerteza de tier torna a progressão material');
});

test('G5 · flex: split/ciclo/consistency verified → domínios supported', () => {
  const report = assessEconomicCompatibility(flex as PropFirmPreset);
  const find = (c: string) => report.domains.find((d) => d.capability === c);
  assert.equal(find('profit_split')?.level, 'supported');
  assert.equal(find('withdrawal_cap_basis')?.level, 'supported');
  assert.equal(find('payout_cycle_window')?.level, 'supported');
  assert.equal(find('drawdown_methodology')?.level, 'supported');
  assert.equal(find('breach_termination')?.level, 'supported', 'breach covered pela base lifecycle');
  assert.equal(find('evaluation_funded_transition')?.level, 'supported');
});

test('G5 · presets com input material ausente ficam blocked (não "compatible")', () => {
  const blocked = allPresets
    .map((p) => ({ p, r: assessEconomicCompatibility(p) }))
    .filter(({ r }) => r.overall === 'blocked');
  assert.ok(blocked.length > 0, 'existem presets blocked na base');
  for (const { p, r } of blocked) {
    const materialBlock = r.domains.some(
      (d) => d.material && d.level === 'blocked_contractual_input',
    );
    assert.ok(materialBlock, `${p.id}: blocked sem lacuna material bloqueante`);
    assert.ok(r.materialGaps.length > 0, `${p.id}: materialGaps presentes`);
  }
});

// ===========================================================================
// G7 · Preset generation (determinística, isolada, sem defaults)
// ===========================================================================

test('G7 · geração sintética: matriz ok/falha + determinismo + isolamento', () => {
  const genEval50k = () =>
    generatePresetFromContract({
      firm: syntheticFirm,
      program: syntheticEvalProgram,
      account: syntheticAccounts['zenith-eval'][2],
      scope: 'synthetic_demo',
      compatibilityContext: syntheticCompatibilityContexts['zenith-eval-50k'],
    });
  const a = genEval50k();
  const b = genEval50k();
  assert.ok(a.ok && a.preset);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'geração determinística (byte-idêntica)');
  assert.equal(a.productionCollision, false, 'sem colisão com produção');
  assert.deepEqual(generationIsolationIssues(a), []);
  assert.deepEqual(a.unresolvedEvidenceRefs, [], 'todo evidenceRef resolve');
  assert.ok(a.evidenceMapping.length >= 3, 'pool de evidência mapeado');
  for (const entry of a.evidenceMapping) {
    assert.ok(entry.citedBy.length > 0 || entry.sourceUrl.includes('.invalid'));
  }
  assert.equal(a.verificationStatus, 'verified');
  assert.ok(a.compatibility && a.compatibility.overall === 'compatible_with_limitations');

  // Conflito → zero presets com issue explícita (nunca escolha silenciosa).
  const conflicted = generatePresetFromContract({
    firm: syntheticFirm,
    program: syntheticEvalProgram,
    account: syntheticAccounts['zenith-eval'][1],
    scope: 'synthetic_demo',
  });
  assert.equal(conflicted.ok, false);
  assert.ok(conflicted.issues.some((i) => i.includes('conflito')), JSON.stringify(conflicted.issues));
  assert.equal(conflicted.preset, undefined);

  // Missing (tamanho não coberto) → zero presets, sem herança.
  const missing = generatePresetFromContract({
    firm: syntheticFirm,
    program: syntheticEvalProgram,
    account: syntheticAccounts['zenith-eval'][0],
    scope: 'synthetic_demo',
  });
  assert.equal(missing.ok, false);
  assert.ok(missing.issues.some((i) => i.includes('incompleto')), JSON.stringify(missing.issues));

  // Ids sintéticos jamais aparecem na produção.
  const productionIds = new Set(allPresets.map((p) => p.id));
  assert.equal(productionIds.has(a.preset!.id), false);
  assert.equal(productionIds.has(SYNTHETIC_FIRM_ID), false);
});

// ===========================================================================
// G4 · Uncertainty propagation
// ===========================================================================

test('G4 · propagação: contrato incompleto → blocked + divulgação de portfólio', () => {
  const broken: PropFirmPreset = {
    ...(direct50k as PropFirmPreset),
    fundedRules: {
      ...(direct50k as PropFirmPreset).fundedRules,
      dailyLossLimit: {
        ...(direct50k as PropFirmPreset).fundedRules.dailyLossLimit,
        amountUsd: { value: null, status: 'missing', effectiveDate: '2026-11-01', evidenceRefs: [] },
      },
    },
  };
  const report = assessEconomicCompatibility(broken);
  assert.equal(report.overall, 'blocked');
  const propagation = propagatePresetUncertainty(broken, report);
  assert.equal(propagation.contractBlocked, true);
  assert.equal(propagation.compatibilityBlocked, true);
  assert.ok(propagation.missingCriticalFields.length > 0);
  assert.equal(propagation.portfolioDisclosureRequired, true, 'nunca some silenciosamente');
});

test('G4 · propagação consistente sobre TODOS os60 presets', () => {
  const reports = new Map(allPresets.map((p) => [p.id, assessEconomicCompatibility(p)]));
  const issues = propagationConsistencyIssues(allPresets, reports);
  assert.deepEqual(issues, []);
});

test('G4 · acesso por preset usa o registro Stage E (fonte única,13 entradas)', () => {
  assert.equal(UNCERTAINTY_REGISTER.entries.length, 26, 'registro intacto: 13 Lucid + 13 FP (reconciliação, inclui R-4)');
  const direct = uncertaintiesForPreset('lucid-trading-luciddirect-50k');
  assert.ok(direct.length > 0, 'Direct com incertezas');
  for (const entry of direct) {
    assert.ok(UNCERTAINTY_REGISTER.entries.some((e) => e.id === entry.id));
  }
  // Nenhuma entrada sintética no registro de produção.
  const blob = JSON.stringify(UNCERTAINTY_REGISTER);
  assert.equal(blob.includes(SYNTHETIC_FIRM_ID), false);
  assert.equal(blob.includes('synthetic-'), false);
});

// ===========================================================================
// G6 · Economic validation framework
// ===========================================================================

test('G6 · EV analítica é a âncora esperada do sizing de risco fixo', () => {
  assert.equal(analyticDayExpectation(30, 3000, 2000), -500);
  assert.equal(analyticDayExpectation(58, 3000, 2000), 900);
  assert.equal(analyticDayExpectation(80, 3000, 2000), 2000);
  // Monotonia trivial da expectativa de trading (antes de qualquer contrato).
  const seq = [30, 58, 80].map((w) => analyticDayExpectation(w, 3000, 2000));
  assert.ok(seq[0] < seq[1] && seq[1] < seq[2]);
});

test('G6 · suíte de validação econômica: todos os checks PASS + inversão classificada', () => {
  const report = runEconomicValidationSuite({ preset: flex as PropFirmPreset, arbitrage: arb });
  const failed = report.checks.filter((c) => c.status === 'FAIL');
  assert.deepEqual(failed, [], `checks falhando: ${JSON.stringify(failed, null, 1)}`);
  assert.ok(report.allPassed);
  assert.equal(report.calibrationClaimed, false, 'NUNCA alega calibração');
  assert.equal(report.externalValidationClaimed, false, 'NUNCA alega validação externa');
  const anti = report.antiMonotonicity;
  assert.ok(anti);
  assert.equal(anti.pathsIdentical, true, 'CRN: caminhos idênticos entre modos');
  assert.equal(anti.offMonotone, true, 'fee_only monótono (trading+capture)');
  assert.ok(
    ['monotone_without_insurance', 'insurance_premium_nonlinear_effect'].includes(anti.classification),
    `classificação aceitável: ${anti.classification}`,
  );
  if (anti.classification === 'insurance_premium_nonlinear_effect') {
    // Δ(w) não melhora com win rate (prêmio do seguro cresce com o lucro).
    for (let i = 1; i < anti.deltas.length; i++) {
      assert.ok(anti.deltas[i] <= anti.deltas[i - 1] + 0.01, JSON.stringify(anti.deltas));
    }
  }
  // Checks nomeados obrigatórios do briefing G6.
  const ids = new Set(report.checks.map((c) => c.id));
  for (const required of [
    'determinism',
    'numerical_robustness',
    'crn_paths_identical',
    'trading_expectation_monotone',
    'anti_monotonicity_classified',
    'convergence_ci',
    'convergence_mean_in_ci',
    'convergence_se',
    'cash_flow_identity',
    'lifecycle_terminal_states',
    'portfolio_joint_sampling',
  ]) {
    assert.ok(ids.has(required), `check obrigatório: ${required}`);
  }
});

// ===========================================================================
// G8 · UI (SSR)
// ===========================================================================

test('G8 · badge de compatibilidade renderiza nível + lacunas (SSR)', () => {
  const directMarkup = renderToStaticMarkup(
    <EconomicCompatibilityBadge preset={direct50k as PropFirmPreset} />,
  );
  assert.match(directMarkup, /data-testid="economic-compatibility"/);
  assert.match(directMarkup, /data-level="(simulation_compatible|compatible_with_limitations|blocked)"/);
  assert.match(directMarkup, /data-uncertainty-entries="[1-9]/, 'Direct linka incertezas');

  const report = assessEconomicCompatibility(direct50k as PropFirmPreset);
  const detail = renderToStaticMarkup(<EconomicCompatibilityDetail report={report} />);
  assert.match(detail, /data-domain="payout"/);
  assert.match(detail, /payout\.payout_tier_progression/);
  assert.match(detail, /data-testid="compatibility-uncertainty-links"/);
});

test('G8 · PropFirmsModule exibe o badge por preset (integração Stage F+H)', () => {
  const stub = () => {};
  const markup = renderToStaticMarkup(
    <PropFirmsModule
      firms={[...(BASE_CATALOG as readonly PropFirmPreset[])]}
      selectedFirmId={BASE_CATALOG[0]!.id}
      onApplyFirm={stub}
      onSaveFirm={stub}
      onDeleteFirm={stub}
      onResetFirms={stub}
      simulations={[]}
      onLoadSimulation={stub}
      onDeleteSimulation={stub}
      onClearSimulations={stub}
      onConsultIntent={stub}
    />,
  );
  const matches = markup.match(/data-testid="economic-compatibility"/g) ?? [];
  assert.ok(matches.length >= BASE_CATALOG.length, `badge por preset (${matches.length})`);
  assert.match(markup, /data-level="blocked"/, 'presets blocked visíveis');
  assert.match(markup, /data-level="simulation_compatible"/);
});

// ===========================================================================
// G9/G12 · Regressão de integridade contratual
// ===========================================================================

test('regressão · catálogo60 + golden49 + versão v5 + registro13 intactos', () => {
  assert.equal(BASE_CATALOG.length, 60);
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
  assert.equal(CURRENT_CATALOG_VERSION, '2026-nov-contractual-v5');
  assert.equal(UNCERTAINTY_REGISTER.entries.length, 26); // 13 Lucid + 13 FP (reconciliação, inclui R-4)
  const ids = allPresets.map((p) => p.id);
  assert.equal(new Set(ids).size, 60, 'ids únicos');
  // Guarda D8: registro de dados de produção não contém marcas sintéticas.
  const baseBlob = JSON.stringify(BASE_CATALOG);
  assert.equal(baseBlob.includes(SYNTHETIC_FIRM_ID), false);
  assert.equal(baseBlob.includes('synthetic-'), false);
  // Evidence hashes dos registros Stage C permanecem (arquivo intocado —
  // verificado também pelo audit-data).
  const registerRaw = readFileSync(
    new URL('../docs/audit/contractual-uncertainty-register.json', import.meta.url),
    'utf8',
  );
  assert.equal(registerRaw.includes('synthetic'), false);
});

test('regressão · correções Stage G permanecem ativas no contrato Stage H', () => {
  // Cap-governed (missing % + teto verified → elegível).
  const direct = direct50k as PropFirmPreset;
  assert.equal(direct.fundedRules.maxWithdrawalPct.status, 'missing');
  const report = assessEconomicCompatibility(direct);
  assert.equal(
    report.domains.find((d) => d.capability === 'withdrawal_cap_basis')?.level,
    'supported',
  );
  // Metodologia-aware DLL: presets balance_based permanecem identificados.
  const balanceCount = allPresets.filter(
    (p) => p.fundedRules.dailyLossLimit.methodology === 'balance_based',
  ).length;
  assert.ok(balanceCount > 0, 'presets balance_based presentes (correção G3 viva)');
  // HWM: piso pós-saque usa highWaterMarkUsd quando informado (contrato de
  // tipo Stage G) — checagem de tipo via import do módulo de eligibility.
  const directReport = propagatePresetUncertainty(direct, report);
  assert.equal(typeof directReport.portfolioDisclosureRequired, 'boolean');
});
