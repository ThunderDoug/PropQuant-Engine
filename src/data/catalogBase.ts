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
