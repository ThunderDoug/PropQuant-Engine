import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog } from '../src/utils/catalogStorage.ts';
import {
  assessEconomicCompatibility,
  compatibilityConsistencyIssues,
} from '../src/utils/integration/compatibility.ts';

// Topstep sobre a integração v4.
const TOPSTEP = DEFAULT_PROP_FIRMS_2026.filter((f) => f.firmId === 'topstep');

test('compatibilidade não declara a Topstep como totalmente simulável', () => {
  assert.equal(TOPSTEP.length, 2);
  for (const firm of TOPSTEP) {
    const report = assessEconomicCompatibility(firm);
    assert.equal(report.overall, 'compatible_with_limitations', firm.id);
    assert.deepEqual(report.materialGaps, ['lifecycle.xfa_scaling', 'lifecycle.contract_limits']);
    assert.match(
      report.domains.find((d) => d.capability === 'hwm_post_payout_floor')!.reason,
      /nível de trava/
    );
    assert.deepEqual(compatibilityConsistencyIssues(firm, report), []);
  }
});

test('catálogo v3 ou v3.1 salvo passa ao v4 já com as regras da Topstep', () => {
  for (const stored of ['2026-nov-contractual-v3', '2026-dec-contractual-v3.1']) {
    const outdated = structuredClone(TOPSTEP[0]!);
    outdated.evaluationRules.consistency.pct.value = 50;
    const { firms, migratedFrom } = migrateFirmsCatalog([outdated], stored);
    assert.equal(migratedFrom, stored);
    assert.notEqual(CURRENT_CATALOG_VERSION, stored);
    assert.deepEqual(
      firms.find((f) => f.id === outdated.id),
      BASE_CATALOG.find((f) => f.id === outdated.id)
    );
  }
});
