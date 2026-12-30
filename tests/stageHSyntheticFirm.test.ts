/**
 * Stage H · G10 — Teste de readiness com FICHA SINTÉTICA ("Zenith Futures").
 *
 * Demonstração ponta-a-ponta do pipeline UNIFIED em uma firma inexistente:
 *   1. lifecycle (run completa até portfolio_ready com artefatos)
 *   2. geração de presets por conta/tamanho (ok / conflito / não coberto)
 *   3. incompatibilidade material declarada (blocked, nunca "compatible")
 *   4. incerteza unificada propagada + contradição fail-closed
 *   5. validação econômica dos presets gerados (sem alegação de calibração)
 *   6. evidência completa: sources oficiais (rotuladas .invalid) + excerpts
 *      marcados hipotético + evidenceRefs resolvidos
 *   7. zero exportação de dados sintéticos ao catálogo/registro de produção
 *   8. zero colisão de id com produção
 *   9. determinismo byte-a-byte da geração
 *
 * NUNCA mistura firmas fictícias com produzidas.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INTEGRATION_STAGES,
  advanceIntegrationStage,
  createIntegrationRun,
  integrationRunStatus,
  isReadyForFinalApproval,
} from '../src/utils/integration/lifecycle';
import { generatePresetFromContract, generationIsolationIssues } from '../src/utils/integration/presetGeneration';
import { assessEconomicCompatibility, compatibilityConsistencyIssues } from '../src/utils/integration/compatibility';
import { propagatePresetUncertainty, propagationConsistencyIssues } from '../src/utils/integration/uncertainty';
import { runEconomicValidationSuite } from '../src/utils/integration/economicValidation';
import { UNCERTAINTY_REGISTER } from '../src/utils/contractualTransparencyData';
import { validateFirmContract } from '../src/utils/contractual';
import { BASE_CATALOG } from '../src/data/catalogBase';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import type { ArbitrageInputs } from '../src/types/quant';
import {
  SYNTHETIC_CONTRACT_VERSION,
  SYNTHETIC_FIRM_ID,
  syntheticAccounts,
  syntheticCompatibilityContexts,
  syntheticEvalProgram,
  syntheticEvidence,
  syntheticFirm,
  syntheticInstantProgram,
} from './fixtures/syntheticIntegrationFirm';

const productionIds = new Set<string>([
  ...BASE_CATALOG.map((p) => p.id),
  ...DEFAULT_PROP_FIRMS_2026.map((p) => p.id),
]);

const EVAL_ACCOUNT_INDEX = { '10k': 0, '25k': 1, '50k': 2 } as const;

const genEval = (size: keyof typeof EVAL_ACCOUNT_INDEX) =>
  generatePresetFromContract({
    firm: syntheticFirm,
    program: syntheticEvalProgram,
    account: syntheticAccounts['zenith-eval'][EVAL_ACCOUNT_INDEX[size]],
    scope: 'synthetic_demo',
    compatibilityContext: syntheticCompatibilityContexts['zenith-eval-50k'],
  });

const genInstant = () =>
  generatePresetFromContract({
    firm: syntheticFirm,
    program: syntheticInstantProgram,
    account: syntheticAccounts['zenith-instant'][0],
    scope: 'synthetic_demo',
  });

test('G10-1 · lifecycle da run sintética completa os18 estágios com artefatos', () => {
  let run = createIntegrationRun({
    runId: 'h-synthetic-readiness',
    firmId: SYNTHETIC_FIRM_ID,
    scope: 'synthetic_demo',
  });
  for (const spec of INTEGRATION_STAGES) {
    let r = advanceIntegrationStage(run, spec.id, 'in_progress');
    assert.ok(r.ok, `${spec.id}: ${JSON.stringify(r.issues)}`);
    run = r.run;
    r = advanceIntegrationStage(run, spec.id, 'complete', {
      artifacts: [`${spec.id}:artifact`],
    });
    assert.ok(r.ok, `${spec.id}: ${JSON.stringify(r.issues)}`);
    run = r.run;
  }
  assert.equal(integrationRunStatus(run), 'complete');
  assert.equal(isReadyForFinalApproval(run), true, '9 passos do briefing alcançados');
});

test('G10-2 · matrizes ok/falha: missing → zero presets; conflito → zero presets', () => {
  const missing = genEval('10k');
  assert.equal(missing.ok, false, 'tamanho não coberto não gera preset');
  assert.ok(missing.issues.some((i) => i.includes('incompleto')));
  assert.equal(missing.preset, undefined);

  const conflicted = genEval('25k');
  assert.equal(conflicted.ok, false, 'conflito (DLL override unverified) bloqueia');
  assert.ok(conflicted.issues.some((i) => i.includes('conflito')));
  assert.equal(conflicted.preset, undefined);

  const instant = genInstant();
  assert.ok(instant.ok, instant.issues.join(' | '));
  assert.ok(instant.preset);
});

test('G10-3 · preset gerado: compatibilidade honesta (limitações materiais, nunca "compatible" forçado)', () => {
  const eval50k = genEval('50k');
  assert.ok(eval50k.ok && eval50k.preset);
  const compat = eval50k.compatibility!;
  assert.ok(compat.domains.some((d) => d.level === 'supported'), 'programa base suportado');
  assert.ok(compat.overall === 'compatible_with_limitations', 'lacuna material de payout tageada');
  assert.ok(compat.materialGaps.length > 0);
  assert.deepEqual(compatibilityConsistencyIssues(eval50k.preset!, compat), []);

  const instant = genInstant();
  assert.ok(instant.ok && instant.preset);
  const iCompat = instant.compatibility!;
  assert.equal(iCompat.overall, 'blocked', 'cap ausente → blocked');
  assert.ok(
    iCompat.materialGaps.some((g) => g.endsWith('withdrawal_cap_basis')),
    JSON.stringify(iCompat.materialGaps),
  );
  // Sem contexto declarado NÃO se herda scaling/tiers do programa eval
  // (nunca inferir regra cross-programa).
  assert.equal(
    iCompat.materialGaps.some((g) => g.includes('scaling')),
    false,
    'sem declaração → sem lacuna de scaling',
  );
  const blockedReport = propagatePresetUncertainty(instant.preset!, iCompat);
  assert.equal(blockedReport.contractBlocked, false, 'contrato completo o bastante p/ sim');
  assert.equal(blockedReport.compatibilityBlocked, true);
  assert.equal(blockedReport.portfolioDisclosureRequired, true, 'bloqueio divulgado, não silencioso');
});

test('G10-4 · incerteza unificada: lacunas do preset + registro Stage E intacto', () => {
  const eval50k = genEval('50k');
  assert.ok(eval50k.preset);
  const evalPropagation = propagatePresetUncertainty(eval50k.preset!, eval50k.compatibility!);
  assert.ok(evalPropagation.materialGaps.length > 0, 'lacuna material (payout tag) divulgada');
  assert.ok(evalPropagation.notices.length >= 0);
  assert.deepEqual(evalPropagation.registerEntryIds, [], 'nenhuma entrada do registro é fabricada p/ sintético');
  assert.equal(UNCERTAINTY_REGISTER.entries.length, 26, 'registro de produção intacto: 13 Lucid + 13 FP (reconciliação, inclui R-4)');
  // O preset sintético NÃO altera o registro nem é inferido a partir dele.
  const registryBlob = JSON.stringify(UNCERTAINTY_REGISTER);
  assert.equal(registryBlob.includes(SYNTHETIC_FIRM_ID), false);
  // Propagação consistente na base de produção permanece zero-issues.
  const production = [...BASE_CATALOG, ...DEFAULT_PROP_FIRMS_2026];
  const reports = new Map(production.map((p) => [p.id, assessEconomicCompatibility(p)]));
  assert.deepEqual(propagationConsistencyIssues(production, reports), []);
});

test('G10-5 · validação econômica dos presets sintéticos (sem alegação de calibração)', () => {
  const eval50k = genEval('50k');
  assert.ok(eval50k.preset);
  const arb: ArbitrageInputs = {
    hedgeFactorMode: 'include_dd',
    drawdownUsd: 2000,
    evaluationFeeUsd: 99,
    activationFeeUsd: 0,
    additionalProfitUsd: 0,
    totalTargetUsd: 3000,
    payoutGrossProfitUsd: 1500,
    profitSplitPct: 80,
    refundOnFirstPayout: false,
  };
  const report = runEconomicValidationSuite({ preset: eval50k.preset!, arbitrage: arb });
  // Invariantes estatísticas/contratuais da suíte (independentes do preset).
  const byId = new Map(report.checks.map((c) => [c.id, c]));
  for (const required of [
    'determinism',
    'numerical_robustness',
    'crn_paths_identical',
    'convergence_ci',
    'convergence_mean_in_ci',
    'convergence_se',
    'cash_flow_identity',
    'lifecycle_terminal_states',
    'portfolio_joint_sampling',
  ]) {
    assert.equal(byId.get(required)?.status, 'PASS', `${required}: ${byId.get(required)?.detail}`);
  }
  assert.equal(report.calibrationClaimed, false);
  assert.equal(report.externalValidationClaimed, false);
  // Decomposição anti-monotonicidade honesta: CRN íntegro e qualquer inversão
  // não classificável SAI COMO FAIL (nunca assumida correta). O preset de
  // ficção pode produzir inversão não classificável — isso é reportado.
  const anti = report.antiMonotonicity!;
  assert.equal(anti.pathsIdentical, true, 'CRN sintético idêntico');
  if (anti.classification === 'unexplained') {
    assert.equal(byId.get('anti_monotonicity_classified')?.status, 'FAIL',
      'inversão não classificável deve falhar o check, não ser silenciosamente aceita');
  } else {
    assert.equal(byId.get('anti_monotonicity_classified')?.status, 'PASS');
  }
});

test('G10-6 · evidência: fontes oficiais rotuladas .invalid + excerpts hipotéticos marcados', () => {
  const evidenceList = [
    syntheticEvidence.firmTerms,
    syntheticEvidence.evalProgram,
    syntheticEvidence.instantProgram,
    syntheticEvidence.size25k,
    syntheticEvidence.size50k,
  ];
  assert.ok(evidenceList.length >= 3);
  for (const evidence of evidenceList) {
    assert.ok(evidence.sourceUrl.includes('.invalid'), evidence.sourceUrl);
    assert.ok(
      evidence.sourceType.startsWith('official_'),
      `fonte oficial DA ficha sintética: ${evidence.sourceType}`,
    );
    assert.ok((evidence.sourceExcerpt ?? '').includes('hypothetical'), 'excerpt marcado hipotético');
  }
  // Presets gerados resolvem TODO evidenceRef.
  const eval50k = genEval('50k');
  assert.ok(eval50k.ok);
  assert.deepEqual(eval50k!.unresolvedEvidenceRefs, []);
  assert.ok(eval50k!.evidenceMapping.every((m) => m.sourceUrl.includes('.invalid')));
  const instant = genInstant();
  assert.ok(instant.ok);
  assert.deepEqual(instant.unresolvedEvidenceRefs, []);
});

test('G10-7 · isolamento: zero exportação de dados sintéticos à produção', () => {
  // Catálogo e registro não contêm a firma sintética.
  const productionBlob = JSON.stringify([...BASE_CATALOG, ...DEFAULT_PROP_FIRMS_2026]);
  assert.equal(productionBlob.includes(SYNTHETIC_FIRM_ID), false);
  assert.equal(productionBlob.includes(SYNTHETIC_CONTRACT_VERSION), false);
  assert.equal(productionBlob.includes('synthetic-'), false);
  assert.equal(JSON.stringify(UNCERTAINTY_REGISTER).includes('synthetic-'), false);
  // Nenhum preset gerado colide com ids de produção.
  for (const gen of [genEval('50k'), genInstant()]) {
    assert.ok(gen.preset);
    assert.equal(productionIds.has(gen.preset!.id), false, gen.preset!.id);
    assert.equal(productionIds.has(gen.preset!.firmId), false);
    assert.deepEqual(generationIsolationIssues(gen), []);
    assert.equal(gen.productionCollision, false);
  }
});

test('G10-8 · determinismo: mesma entrada → JSON byte-idêntico', () => {
  const a = genEval('50k');
  const b = genEval('50k');
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const c = genInstant();
  const d = genInstant();
  assert.equal(JSON.stringify(c), JSON.stringify(d));
});

test('G10-9 · contrato sintético passa/ falha nos gates Stage G sem tratar hipotético como contratual', () => {
  // Conta limpa → contrato completo.
  const clean = genEval('50k');
  assert.ok(clean.preset);
  const v = validateFirmContract(clean.preset!);
  assert.equal(v.isCompleteForSimulation, true, JSON.stringify(v.missingCriticalFields.slice(0, 4)));
  // Conta com cap faltando → contrato completo (cap não-crítico) mas
  // compatibilidade blocked — os dois gates são independentes e honestos.
  const instant = genInstant();
  assert.ok(instant.preset);
  assert.equal(validateFirmContract(instant.preset!).isCompleteForSimulation, true);
  assert.equal(instant.compatibility!.overall, 'blocked');
  // Conta conflitada NUNCA vira preset (não é "tratada como contratual").
  assert.equal(genEval('25k').preset, undefined);
});
