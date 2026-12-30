import { BASE_CATALOG } from '../data/catalogBase';
import { withoutUnauthorizedHedge } from '../data/firmPolicies';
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
  /** Cenários salvos ilegíveis, um JSON por linha (não descarta). */
  simulationsCorruptBackup: 'propquant_simulations_v1_corrupt',
  /** aba History — envelope versionado `{version, records[]}`. */
  history: 'propquant_history_v1',
  /** Backup do bruto quando o JSON do histórico está corrompido (não descarta). */
  historyCorruptBackup: 'propquant_history_v1_corrupt',
} as const;

// Stage C consumiu a v4 (presets LucidPro entram no catálogo base). A v5 troca as
// regras de piso, saque e DD de 10 presets oficiais; sem ela, quem já salvou a v4
// (prévias) seguiria com as regras antigas. A v6 não muda nenhum valor: troca a
// evidência de UProfit DAY 50K, FXIFY Expert 50K e Apex 25K. Nenhuma foi liberada.
export const CURRENT_CATALOG_VERSION = '2026-nov-contractual-v6';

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
    return { firms: [...BASE_CATALOG], migratedFrom: null };
  }

  const stored = raw as StoredFirm[];
  const normalize = (item: StoredFirm) => withoutUnauthorizedHedge(normalizePropFirmPreset(item));
  if (storedVersion === CURRENT_CATALOG_VERSION) {
    return { firms: stored.map(normalize), migratedFrom: null };
  }

  const defaultsMap = new Map(BASE_CATALOG.map((firm) => [firm.id, firm]));
  const migrated: PropFirmPreset[] = [];
  const seenIds = new Set<string>();

  for (const item of stored) {
    const normalized = normalize(item);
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

  for (const def of BASE_CATALOG) {
    if (!seenIds.has(def.id)) migrated.push(def);
  }

  return { firms: migrated, migratedFrom: storedVersion ?? 'unknown' };
}
