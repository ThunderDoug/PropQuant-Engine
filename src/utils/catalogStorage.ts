import { DEFAULT_PROP_FIRMS_2026 } from '../data/propFirms2026';
import type { PropFirmPreset } from '../types/quant';
import { normalizePropFirmPreset } from './contractual';

// ---------------------------------------------------------------------------
// B-11 — Persistência do catálogo de prop firms (extraído de App.tsx L48–97).
// `migrateFirmsCatalog` é PURA: recebe o JSON bruto + a versão persistida e
// devolve o catálogo normalizado. O App só lê/escreve o localStorage e chama.
// ---------------------------------------------------------------------------

export const STORAGE_KEYS = {
  theme: 'propquant_theme_v1',
  firms: 'propquant_firms_2026_v1',
  firmsCatalogVersion: 'propquant_firms_catalog_v2',
  simulations: 'propquant_simulations_v1',
} as const;

// v3.1: regras da Topstep (dez/2026). O ramo da integração v4 já usa o sufixo
// -v4: ao integrar os dois, escolha uma string nova para que ambas as mudanças
// cheguem a quem tem catálogo salvo.
export const CURRENT_CATALOG_VERSION = '2026-dec-contractual-v3.1';

export interface CatalogMigrationResult {
  firms: PropFirmPreset[];
  /** Versão antiga do catálogo quando uma migração ocorreu; null caso contrário. */
  migratedFrom: string | null;
}

type StoredFirm = Partial<PropFirmPreset> & { id: string; name: string; model: string };

/**
 * Migra o catálogo persistido para `CURRENT_CATALOG_VERSION`:
 * - sem dados → catálogo padrão (migratedFrom null);
 * - versão igual → repassa normalizado, sem tocar nos presets (null);
 * - versão diferente/ausente → preserva custom/user_assumed, aplica os
 *   defaults do catálogo para ids oficiais conhecidos, descarta ids oficiais
 *   removidos do catálogo e anexa ids novos do default ausentes no stored.
 */
export function migrateFirmsCatalog(
  raw: unknown,
  storedVersion: string | null
): CatalogMigrationResult {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { firms: DEFAULT_PROP_FIRMS_2026, migratedFrom: null };
  }

  const stored = raw as StoredFirm[];
  if (storedVersion === CURRENT_CATALOG_VERSION) {
    return { firms: stored.map((item) => normalizePropFirmPreset(item)), migratedFrom: null };
  }

  const defaultsMap = new Map(DEFAULT_PROP_FIRMS_2026.map((firm) => [firm.id, firm]));
  const migrated: PropFirmPreset[] = [];
  const seenIds = new Set<string>();

  for (const item of stored) {
    const normalized = normalizePropFirmPreset(item);
    seenIds.add(normalized.id);
    if (normalized.isCustom || normalized.verificationStatus === 'user_assumed') {
      migrated.push(normalized);
      continue;
    }
    // Preset oficial: usa a versão atual do catálogo. Ids oficiais que saíram
    // do catálogo são descartados (critério de aceite de B-11).
    const fallback = defaultsMap.get(normalized.id);
    if (fallback) migrated.push(fallback);
  }

  for (const def of DEFAULT_PROP_FIRMS_2026) {
    if (!seenIds.has(def.id)) migrated.push(def);
  }

  return { firms: migrated, migratedFrom: storedVersion ?? 'unknown' };
}
