/**
 * Stage H · G9 — Auditoria de integridade do pipeline unificado de
 * integração de prop firms. Rodar com:
 *   node_modules/.bin/tsx scripts/audit-integration-pipeline.ts
 *
 * Camadas auditadas:
 *  1 dados (catálogo60 + golden49 + v6 + registro13 + evidência)
 *  2 contrato (validateFirmContract fail-closed em todos os presets)
 *  3 compatibilidade econômica (invariante consistency por preset)
 *  4 incerteza (propagação consistente; sem fonte duplicada)
 *  5 geração (determinismo + isolamento sintético)
 *  6 lifecycle (pré-condições/ordem dos18 estágios)
 *  7 UI (badge por preset — render SSR)
 *  8 regressão Stage G (cap-governed, DLL methodology-aware, HWM, caps,
 *    refunds, D8)
 *
 * Exit code0 = sem issues;1 = issues listadas (fail-closed).
 */
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';

import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { CURRENT_CATALOG_VERSION } from '../src/utils/catalogStorage.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';
import { UNCERTAINTY_REGISTER } from '../src/utils/contractualTransparencyData.ts';
import {
  assessEconomicCompatibility,
  compatibilityConsistencyIssues,
} from '../src/utils/integration/compatibility.ts';
import { propagationConsistencyIssues } from '../src/utils/integration/uncertainty.ts';
import { generatePresetFromContract, generationIsolationIssues } from '../src/utils/integration/presetGeneration.ts';
import {
  INTEGRATION_STAGES,
  INTEGRATION_LIFECYCLE_VERSION,
  createIntegrationRun,
  advanceIntegrationStage,
  validateIntegrationRun,
} from '../src/utils/integration/lifecycle.ts';
import { EconomicCompatibilityBadge } from '../src/components/contractual/EconomicCompatibility.tsx';
import {
  SYNTHETIC_FIRM_ID,
  syntheticAccounts,
  syntheticCompatibilityContexts,
  syntheticEvalProgram,
  syntheticFirm,
} from '../tests/fixtures/syntheticIntegrationFirm.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';

const issues: string[] = [];
const note = (msg: string) => issues.push(msg);

// ---------------------------------------------------------------- 1 · dados
const production: PropFirmPreset[] = (() => {
  const map = new Map<string, PropFirmPreset>();
  for (const p of [...BASE_CATALOG, ...DEFAULT_PROP_FIRMS_2026]) {
    if (!map.has(p.id)) map.set(p.id, p);
  }
  return [...map.values()];
})();

if (BASE_CATALOG.length !== 60) note(`BASE_CATALOG = ${BASE_CATALOG.length} (esperado60)`);
if (DEFAULT_PROP_FIRMS_2026.length !== 49) note(`DEFAULT_PROP_FIRMS_2026 = ${DEFAULT_PROP_FIRMS_2026.length} (esperado49)`);
if (CURRENT_CATALOG_VERSION !== '2026-nov-contractual-v6') note(`versão catálogo = ${CURRENT_CATALOG_VERSION}`);
if (UNCERTAINTY_REGISTER.entries.length !== 26) note(`registro Stage E+FP = ${UNCERTAINTY_REGISTER.entries.length} (esperado26: 13 Lucid + 13 FP — reconciliação 2026-12-21)`);
if (production.length !== 60) note(`consolidado = ${production.length} ids únicos (esperado60)`);

const registerRaw = readFileSync(
  new URL('../docs/audit/contractual-uncertainty-register.json', import.meta.url),
  'utf8',
);
if (registerRaw.includes(SYNTHETIC_FIRM_ID) || registerRaw.includes('synthetic-')) {
  note('D8: registro de produção contém marca sintética');
}

// ----------------------------------------------------------- 2 · contrato
for (const preset of production) {
  const v = validateFirmContract(preset);
  if (!v.isCompleteForSimulation) {
    note(`contrato incompleto em produção: ${preset.id} → ${v.missingCriticalFields.join('; ')}`);
  }
}

// ---------------------------------------------------- 3+4 · compat/incerteza
const compatIssues: string[] = [];
const reports = new Map<string, ReturnType<typeof assessEconomicCompatibility>>();
for (const preset of production) {
  const report = assessEconomicCompatibility(preset);
  reports.set(preset.id, report);
  compatIssues.push(...compatibilityConsistencyIssues(preset, report));
  if (!['simulation_compatible', 'compatible_with_limitations', 'blocked'].includes(report.overall)) {
    note(`overall inválido: ${preset.id} → ${report.overall}`);
  }
}
compatIssues.forEach((i) => note(`compat: ${i}`));
propagationConsistencyIssues(production, reports).forEach((i) => note(`propagação: ${i}`));

// Nenhum domínio "supported" com lacuna material (contradição).
for (const [id, report] of reports) {
  for (const gap of report.materialGaps) {
    const domain = report.domains.find(
      (d) => `${d.domain}.${d.capability}` === gap,
    );
    if (!domain) {
      note(`gap sem domínio: ${id} → ${gap}`);
    } else if (domain.level === 'supported') {
      note(`gap em domínio supported: ${id} → ${gap}`);
    }
  }
}

// ------------------------------------------------------- 5 · geração (G7)
const syntheticGen = generatePresetFromContract({
  firm: syntheticFirm,
  program: syntheticEvalProgram,
  account: syntheticAccounts['zenith-eval'][2],
  scope: 'synthetic_demo',
  compatibilityContext: syntheticCompatibilityContexts['zenith-eval-50k'],
});
if (!syntheticGen.ok || !syntheticGen.preset) {
  note(`geração sintética falhou: ${syntheticGen.issues.join(' | ')}`);
} else {
  const again = generatePresetFromContract({
    firm: syntheticFirm,
    program: syntheticEvalProgram,
    account: syntheticAccounts['zenith-eval'][2],
    scope: 'synthetic_demo',
    compatibilityContext: syntheticCompatibilityContexts['zenith-eval-50k'],
  });
  if (JSON.stringify(syntheticGen) !== JSON.stringify(again)) note('geração não-determinística');
  generationIsolationIssues(syntheticGen).forEach((i) => note(`isolamento: ${i}`));
  if (syntheticGen.productionCollision) note('colisão de id sintético × produção');
  if (production.some((p) => p.id === syntheticGen.preset!.id)) note('preset sintético no catálogo');
}

// --------------------------------------------------------- 6 · lifecycle
if (INTEGRATION_STAGES.length !== 18) note(`estágios = ${INTEGRATION_STAGES.length} (esperado18)`);
if (INTEGRATION_LIFECYCLE_VERSION !== 'stage-h-v1') note(`lifecycle version = ${INTEGRATION_LIFECYCLE_VERSION}`);
{
  let run = createIntegrationRun({ runId: 'audit', firmId: 'audit', scope: 'synthetic_demo' });
  for (const spec of INTEGRATION_STAGES) {
    const r1 = advanceIntegrationStage(run, spec.id, 'in_progress');
    if (!r1.ok) { note(`lifecycle in_progress ${spec.id}: ${r1.issues.join('; ')}`); break; }
    run = r1.run;
    const r2 = advanceIntegrationStage(run, spec.id, 'complete', { artifacts: [`a-${spec.id}`] });
    if (!r2.ok) { note(`lifecycle complete ${spec.id}: ${r2.issues.join('; ')}`); break; }
    run = r2.run;
  }
  validateIntegrationRun(run).forEach((i) => note(`lifecycle run: ${i}`));
  // Pré-condição negativa: pular estágio5 sem4 falha.
  const early = advanceIntegrationStage(
    createIntegrationRun({ runId: 'audit2', firmId: 'audit', scope: 'synthetic_demo' }),
    'contractual_rule_extraction',
    'in_progress',
  );
  if (early.ok) note('lifecycle permitiu pular pré-condição');
}

// ---------------------------------------------------------------- 7 · UI
{
  let badgeCount = 0;
  for (const preset of production) {
    const markup = renderToStaticMarkup(<EconomicCompatibilityBadge preset={preset} />);
    if (!markup.includes('data-testid="economic-compatibility"')) {
      note(`badge ausente: ${preset.id}`);
      continue;
    }
    if (!/data-level="(simulation_compatible|compatible_with_limitations|blocked)"/.test(markup)) {
      note(`badge sem data-level: ${preset.id}`);
    }
    badgeCount += 1;
  }
  if (badgeCount !== production.length) note(`badges renderizados ${badgeCount}/${production.length}`);
}

// ------------------------------------------------------- 8 · regressão G
const direct = production.find((p) => p.id.includes('luciddirect-50k'));
if (direct) {
  const report = reports.get(direct.id)!;
  const cap = report.domains.find((d) => d.capability === 'withdrawal_cap_basis');
  if (cap?.level !== 'supported') note(`cap-governed regrediu: ${direct.id} → ${cap?.level}`);
  if (report.uncertaintyEntryIds.length === 0) note(`registro Stage E não linkado: ${direct.id}`);
}
const balanceCount = production.filter(
  (p) => p.fundedRules.dailyLossLimit.methodology === 'balance_based',
).length;
if (balanceCount === 0) note('DLL methodology-aware: nenhum preset balance_based (regressão G3)');

// ----------------------------------------------------------------- relatório
const compatStats = { simulation_compatible: 0, compatible_with_limitations: 0, blocked: 0 };
for (const r of reports.values()) compatStats[r.overall] += 1;

console.log('── audit-integration-pipeline (Stage H G9) ─────────────────────');
console.log(`presets produção: ${production.length} | registro E: ${UNCERTAINTY_REGISTER.entries.length} | versão: ${CURRENT_CATALOG_VERSION}`);
console.log(`compatibilidade: ${JSON.stringify(compatStats)}`);
console.log(`estágios lifecycle: ${INTEGRATION_STAGES.length} (${INTEGRATION_LIFECYCLE_VERSION})`);
console.log(`geração sintética: ok=${syntheticGen.ok} collision=${syntheticGen.productionCollision}`);
if (issues.length === 0) {
  console.log('ISSUES: 0 ✅');
  process.exit(0);
}
console.log(`ISSUES: ${issues.length} ❌`);
for (const i of issues) console.log(` - ${i}`);
process.exit(1);
