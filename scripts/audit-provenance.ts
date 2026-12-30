/**
 * R3 · Auditoria de proveniência de cenário (espelha audit-data/audit-viability).
 *
 * 1. Valida a estrutura de TODO input material (registro + campos
 *    contratuais) com `validateProvenance` — violações estruturais falham
 *    (exit 1, fail-closed).
 * 2. Relata a cobertura de evidência por firmante: contagens por status,
 *    fontes registradas (sourceUrls), campos verified sem fonte rastreável,
 *    regras histórias (nunca misturar com vigentes).
 * 3. `--matrix` emite a tabela markdown da matriz de evidências
 *    (docs/audit/r3-scenario-evidence-matrix.md) — regenerável.
 *
 * Uso: node_modules/.bin/tsx scripts/audit-provenance.ts [--matrix]
 */
import {
  SCENARIO_INPUTS,
  validateProvenance,
  collectContractEvidence,
  summarizeEvidence,
  PROVENANCE_REGISTRY_VERSION,
} from '../src/utils/quant/provenance';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import type { ParameterProvenance } from '../src/utils/quant/provenance';
import { validateFirmContract } from '../src/utils/contractual';

const emitMatrix = process.argv.includes('--matrix');

const violations: string[] = [];
const traceabilityGaps: string[] = [];
const check = (items: readonly ParameterProvenance[], scope: string) => {
  for (const item of items) {
    for (const v of validateProvenance(item)) {
      // Dois níveis (R3 §5): violação ESTRUTURAL falha; a lacuna de
      // rastreabilidade de campo 'verified' sem source é o caso de
      // re-verificação manual — reportada, não mascarada nem fatal
      // (o valor é preservado e rotulado honestamente na matriz).
      if (item.origin === 'preset_contract' && v.includes('verified exige source')) {
        traceabilityGaps.push(`${item.id}: ${v}`);
      } else {
        violations.push(`[${scope}] ${item.id}: ${v}`);
      }
    }
  }
};

check(SCENARIO_INPUTS, 'registry');

const perFirm: Array<{
  firmId: string;
  name: string;
  overall: string;
  hasSource: boolean;
  counts: Record<string, number>;
  verifiedWithoutSource: number;
  historical: number;
  fieldLevelUrls: number;
  evidence: ReturnType<typeof summarizeEvidence>;
}> = [];

for (const firm of DEFAULT_PROP_FIRMS_2026) {
  const items = collectContractEvidence(firm);
  check(items, firm.id);
  const counts: Record<string, number> = {};
  let verifiedWithoutSource = 0;
  let historical = 0;
  let fieldLevelUrls = 0;
  for (const it of items) {
    counts[it.status] = (counts[it.status] ?? 0) + 1;
    if (it.status === 'verified' && !it.source) verifiedWithoutSource += 1;
    if (it.status === 'historical') historical += 1;
    if (it.sourceUrl) fieldLevelUrls += 1;
  }
  perFirm.push({
    firmId: firm.id,
    name: `${firm.name} · ${firm.model}`,
    overall: firm.verificationStatus,
    hasSource: (firm.sourceUrls?.length ?? 0) > 0,
    counts,
    verifiedWithoutSource,
    historical,
    fieldLevelUrls,
    evidence: summarizeEvidence(items),
  });
}

if (violations.length > 0) {
  console.error('PROVENANCE AUDIT: violações estruturais (fail-closed):');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

const totals: Record<string, number> = {};
for (const f of perFirm) {
  for (const [k, v] of Object.entries(f.counts)) totals[k] = (totals[k] ?? 0) + v;
}
const withoutSource = perFirm.filter((f) => !f.hasSource);
const verifiedNoSourceFields = perFirm.reduce((a, f) => a + f.verifiedWithoutSource, 0);
const fieldLevelUrlTotal = perFirm.reduce((a, f) => a + f.fieldLevelUrls, 0);

if (emitMatrix) {
  // Cabeçalho da matriz (seção de cobertura por firmante — regenerável).
  console.log(`<!-- gerado por scripts/audit-provenance.ts --matrix · registro ${PROVENANCE_REGISTRY_VERSION} -->`);
  console.log('');
  console.log('| Firmante (preset) | Status geral | Fonte (sourceUrls) | Campos por status | Verified s/ fonte | URLs por campo |');
  console.log('|---|---|---|---|---|---|');
  for (const f of perFirm) {
    const c = Object.entries(f.counts)
      .map(([k, v]) => `${k}:${v}`)
      .join(' ');
    console.log(
      `| ${f.firmId} | ${f.overall} | ${f.hasSource ? 'sim' : 'NÃO'} | ${c} | ${f.verifiedWithoutSource || '—'} | ${f.fieldLevelUrls || '—'} |`
    );
  }
} else {
  console.log(`PROVENANCE AUDIT OK (registro ${PROVENANCE_REGISTRY_VERSION})`);
  console.log(`  inputs de simulação no registro: ${SCENARIO_INPUTS.length}`);
  console.log(`  firmantes auditados: ${perFirm.length}`);
  console.log(`  campos contratuais: ${Object.values(totals).reduce((a, b) => a + b, 0)} (${Object.entries(totals).map(([k, v]) => `${k}=${v}`).join(', ')})`);
  console.log(`  presets SEM sourceUrls (lacuna de rastreabilidade): ${withoutSource.length}/${perFirm.length}`);
  console.log(`  campos verified SEM fonte por campo: ${verifiedNoSourceFields} (lacunas de rastreabilidade listadas no modo --matrix)`);
  console.log(`  campos com sourceUrl POR CAMPO (evidência nível-campo): ${fieldLevelUrlTotal}`);
  const historical = perFirm.reduce((a, f) => a + f.historical, 0);
  console.log(`  campos históricos em presets vigentes: ${historical} (devem ser listados à parte, nunca misturados)`);
  console.log('  versão da conta não confirmada ou premissa operacional:');
  for (const firm of DEFAULT_PROP_FIRMS_2026) {
    for (const caveat of validateFirmContract(firm).ruleCaveats) console.log(`    - ${firm.id}: ${caveat}`);
  }
  if (withoutSource.length > 0) {
    console.log('  → re-verificação manual pendente para: ' + withoutSource.map((f) => f.firmId).join(', '));
  }
}
