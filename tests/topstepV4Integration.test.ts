import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { getEditedPresetNotice } from '../src/data/firmPolicies.ts';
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
    assert.deepEqual(report.materialGaps, [
      'drawdown.realtime_mll',
      'lifecycle.xfa_scaling',
      'lifecycle.contract_limits',
      'payout.payout_processing_fee',
      'lifecycle.hedge_authorization',
    ]);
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

test('preset oficial editado no v3 fica com as regras do usuário, com aviso e sem hedge permitido', () => {
  const edited = structuredClone(TOPSTEP[0]!);
  edited.verificationStatus = 'user_assumed';
  // Como no main: MLL sem trava e hedge externo listado como estratégia.
  edited.evaluationRules.permittedStrategies = ['Hedge externo de futuros'];
  edited.fundedRules.maxDrawdown = {
    ...edited.fundedRules.maxDrawdown,
    methodology: 'trailing_eod',
    lockOffsetUsd: null,
    realTimeBreach: undefined,
    lockAfterFirstPayout: undefined,
  };
  const stored = JSON.parse(JSON.stringify([edited]));
  const { firms } = migrateFirmsCatalog(stored, '2026-nov-contractual-v3');
  const kept = firms.find((f) => f.id === edited.id)!;
  assert.equal(kept.fundedRules.maxDrawdown.methodology, 'trailing_eod');
  assert.deepEqual(kept.evaluationRules.permittedStrategies, []);
  assert.match(getEditedPresetNotice(kept)!, /não são aplicadas/);
  assert.equal(assessEconomicCompatibility(kept).overall, 'compatible_with_limitations');
});
