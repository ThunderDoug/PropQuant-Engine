/**
 * Base do catálogo SELECIONÁVEL — Stage C.
 *
 * - `DEFAULT_PROP_FIRMS_2026`: os 49 presets Stage 0, IMUTÁVEIS (golden).
 * - Presets Stage C: materializados via catálogo contratual com o gate
 *   estrito `buildStrictFirmPreset` — só entram aqui os que passam.
 *
 * O guard `total === 49` de `positionLimits.test.ts` continua valendo porque
 * ele mede `DEFAULT_PROP_FIRMS_2026` (Stage 0), não esta base composta.
 */
import type { PropFirmPreset } from '../types/quant';
import { DEFAULT_PROP_FIRMS_2026 } from './propFirms2026';
import { LUCID_PRO_PRESETS } from './stageC/lucidTrading';
import { LUCID_FLEX_PRESETS } from './stageC/lucidFlex';
import { LUCID_DAILY_PRESETS } from './stageC/luciddaily';
import { LUCID_DIRECT_PRESETS } from './stageC/lucidDirect';

export const BASE_CATALOG: readonly PropFirmPreset[] = [
  ...DEFAULT_PROP_FIRMS_2026,
  ...LUCID_PRO_PRESETS,
  ...LUCID_FLEX_PRESETS,
  // LucidDaily (3/4): presets bloqueados pelo conflito oficial de
  // consistência da avaliação — array vazio por design (gate estrito).
  ...LUCID_DAILY_PRESETS,
  // LucidDirect (4/4): presets da conta Instant (sem avaliação) — gate
  // estrito de completude decide a materialização.
  ...LUCID_DIRECT_PRESETS,
];

/**
 * Preset com que o app abre. É o registro oficial atual do LucidFlex 50K: o
 * primeiro do catálogo (`lucid-50k-flex`) é um registro legado, mais permissivo
 * que as regras publicadas, mantido só para reproduzir resultados antigos.
 */
export const DEFAULT_PRESET_ID = 'lucid-trading-lucidflex-50k';

export function getDefaultPreset(firms: readonly PropFirmPreset[] = BASE_CATALOG): PropFirmPreset {
  const preset = firms.find((f) => f.id === DEFAULT_PRESET_ID);
  const fallback = firms.find((f) => f.id !== 'lucid-50k-flex') ?? firms[0];
  return (preset ?? fallback)!;
}

/**
 * O catálogo fica salvo no navegador e, na mesma versão, não recebe correções de
 * regra. Compara o preset oficial salvo com o atual e avisa quando diferem.
 */
export function getStalePresetNotice(firm: PropFirmPreset): string | undefined {
  const current = BASE_CATALOG.find((f) => f.id === firm.id);
  if (!current || firm.isCustom || firm.verificationStatus === 'user_assumed') return undefined;
  if (canonicalJson(firm) === canonicalJson(current)) return undefined;
  return 'Preset salvo com regras antigas. Em Mesas & Histórico, "Restaurar 2026" traz as regras atuais; isso apaga presets criados ou editados por você.';
}

/** JSON sem depender da ordem das chaves. */
const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v
  );
