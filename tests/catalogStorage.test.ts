import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import type { PropFirmPreset } from '../src/types/quant.ts';
import {
  CURRENT_CATALOG_VERSION,
  migrateFirmsCatalog,
} from '../src/utils/catalogStorage.ts';

// ---------------------------------------------------------------------------
// B-11 — Migração do catálogo persistido (função pura extraída de App.tsx).
// ---------------------------------------------------------------------------

type StoredFirm = Partial<PropFirmPreset> & { id: string; name: string; model: string };

const OLD_VERSION = '2026-legacy-catalog-v1';

/** Fixture legada: preset oficial desatualizado + custom + user_assumed. */
function legacyStored(): StoredFirm[] {
  const official = DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'lucid-50k-flex');
  assert.ok(official);
  return [
    // Snapshot antigo: campos desatualizados que devem ser substituídos pelo
    // default atual do catálogo na migração.
    { ...official, name: 'Lucid Antigo' },
    {
      id: 'meu-firm-custom',
      name: 'Meu Firm Custom',
      model: 'none',
      accountSize: 10000,
      isCustom: true,
      verificationStatus: 'verified' as const,
    } as StoredFirm,
    {
      id: 'firm-assumido',
      name: 'Firm Assumido',
      model: 'none',
      accountSize: 20000,
      verificationStatus: 'user_assumed' as const,
    } as StoredFirm,
  ];
}

test('B-11: fixture legada migra vN→CURRENT — oficial vira default, custom/user_assumed preservados', () => {
  const { firms, migratedFrom } = migrateFirmsCatalog(legacyStored(), OLD_VERSION);

  assert.equal(migratedFrom, OLD_VERSION);

  // Preset oficial: substituído pelo default atual (não o snapshot antigo).
  const lucid = firms.find((firm) => firm.id === 'lucid-50k-flex');
  const defaultLucid = DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'lucid-50k-flex');
  assert.ok(lucid && defaultLucid);
  assert.deepEqual(lucid, defaultLucid);
  assert.equal(lucid.name, defaultLucid.name);

  // custom e user_assumed preservados com os dados do usuário.
  assert.ok(firms.some((firm) => firm.id === 'meu-firm-custom' && firm.isCustom));
  assert.ok(firms.some((firm) => firm.id === 'firm-assumido' && firm.verificationStatus === 'user_assumed'));

  // Ids novos do catálogo-base ausentes no stored são anexados — inclui os
  // presets materializados da Stage C (gate estrito) além dos 49 Stage 0.
  for (const def of BASE_CATALOG) {
    assert.ok(firms.some((firm) => firm.id === def.id), `base ${def.id} ausente`);
  }
  // Integridade: os 49 originais seguem presentes e únicos (golden Stage 0).
  assert.equal(new Set(firms.map((firm) => firm.id)).size, firms.length, 'ids duplicados na migração');
});

test('B-11: idempotência — migrar 2× = migrar 1×', () => {
  const first = migrateFirmsCatalog(legacyStored(), OLD_VERSION);
  const second = migrateFirmsCatalog(first.firms, OLD_VERSION);
  assert.deepEqual(second.firms, first.firms);
  assert.equal(second.migratedFrom, first.migratedFrom);

  // E com a versão já carimbada (caminho "versão igual") não regrava nada:
  const third = migrateFirmsCatalog(first.firms, CURRENT_CATALOG_VERSION);
  assert.deepEqual(third.firms, first.firms);
  assert.equal(third.migratedFrom, null);
});

test('B-11: id novo (fora do catálogo) com versão igual é mantido', () => {
  const custom = {
    id: 'novo-fora-do-catalogo',
    name: 'Novo',
    model: 'none',
    accountSize: 5000,
    isCustom: true,
    verificationStatus: 'verified' as const,
  } as StoredFirm;

  const { firms, migratedFrom } = migrateFirmsCatalog([custom], CURRENT_CATALOG_VERSION);
  assert.equal(migratedFrom, null);
  assert.equal(firms.length, 1);
  assert.equal(firms[0]!.id, 'novo-fora-do-catalogo');
});

test('B-11: id oficial removido do catálogo é descartado na migração', () => {
  const staleOfficial = {
    id: 'preset-oficial-que-saiu-do-catalogo',
    name: 'Descontinuado',
    model: 'none',
    accountSize: 50000,
    verificationStatus: 'verified' as const,
  } as StoredFirm;

  const { firms, migratedFrom } = migrateFirmsCatalog([staleOfficial], OLD_VERSION);
  assert.equal(migratedFrom, OLD_VERSION);
  assert.ok(!firms.some((firm) => firm.id === staleOfficial.id), 'id removido deveria ser descartado');
  // O resto do catálogo-base é preenchido normalmente.
  // Guarda atualizada na Stage C (motivo documentado): a base do catálogo
  // passou de 49 (Stage 0) para 49 + presets LucidPro materializados.
  assert.equal(firms.length, BASE_CATALOG.length);
  assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49, 'golden Stage 0 alterado');
});

test('B-11: versão igual repassa sem migrar; sem dados devolve o default', () => {
  const official = DEFAULT_PROP_FIRMS_2026.find((firm) => firm.id === 'lucid-50k-flex');
  assert.ok(official);
  const sameVersion = migrateFirmsCatalog([{ ...official, name: 'Nome do Usuário' }], CURRENT_CATALOG_VERSION);
  assert.equal(sameVersion.migratedFrom, null);
  assert.equal(sameVersion.firms.length, 1);
  assert.equal(sameVersion.firms[0]!.name, 'Nome do Usuário');

  const empty = migrateFirmsCatalog(null, null);
  assert.equal(empty.migratedFrom, null);
  assert.deepEqual(empty.firms, [...BASE_CATALOG]);
});
