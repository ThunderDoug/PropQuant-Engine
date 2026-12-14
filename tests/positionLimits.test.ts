import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026'

/**
 * positionLimits em TODOS os presets — pesquisa dez/2026.
 *
 * Ficar sem `positionLimits` só é permitido quando a firma NÃO publica teto
 * (allowlist explícita abaixo, fail-closed). Preset novo sem dado deve ser
 * pesquisado ou adicionado ao allowlist conscientemente.
 */
const SEM_TETO_PUBLICADO = new Set([
  // FTMO: não publica teto de lote fixo (risco via % de drawdown)
  'ftmo-std-10k',
  'ftmo-std-25k',
  'ftmo-std-100k',
  'ftmo-1step-50k-cfd',
  // The5ers: não publica teto de lote (limites % de perda diária/máxima)
  'the5ers-high-stakes-10k',
  'the5ers-high-stakes-20k',
  'the5ers-high-stakes-100k',
  // Blue Guardian CFD: sem teto publicado (regra por alavancagem)
  'blue-guardian-50k',
])

test('todo preset tem positionLimits ou está no allowlist de não-publicado', () => {
  const missing = DEFAULT_PROP_FIRMS_2026.filter(
    (p) => !p.positionLimits && !SEM_TETO_PUBLICADO.has(p.id),
  ).map((p) => p.id)
  assert.deepEqual(
    missing,
    [],
    `presets sem positionLimits fora do allowlist: ${missing.join(', ')}`,
  )
})

test('positionLimits presentes têm valores coerentes e notes de proveniência', () => {
  for (const p of DEFAULT_PROP_FIRMS_2026) {
    const pl = p.positionLimits
    if (!pl) continue
    const temMini = pl.maxMiniLots != null
    const temMicro = pl.maxMicroLots != null
    const temLots = pl.maxLots !== undefined
    assert.ok(temMini || temMicro || temLots, `${p.id}: positionLimits vazio`)
    if (temMini) assert.ok(pl.maxMiniLots! > 0, `${p.id}: maxMiniLots <= 0`)
    if (temMicro) assert.ok(pl.maxMicroLots! > 0, `${p.id}: maxMicroLots <= 0`)
    if (temLots && pl.maxLots != null) {
      assert.ok(pl.maxLots > 0, `${p.id}: maxLots <= 0`)
    }
    if (temMini && temMicro) {
      assert.ok(
        pl.maxMicroLots! >= pl.maxMiniLots!,
        `${p.id}: maxMicroLots < maxMiniLots`,
      )
    }
    assert.ok(
      typeof pl.notes === 'string' && pl.notes.length > 0,
      `${p.id}: notes de proveniência ausente`,
    )
  }
})

test('goat preserva o limite 4 mini / 40 micro', () => {
  const goat = DEFAULT_PROP_FIRMS_2026.find(
    (p) => p.id === 'goat-funded-futures-daily-50k',
  )
  assert.ok(goat?.positionLimits, 'goat sem positionLimits')
  assert.equal(goat.positionLimits!.maxMiniLots, 4)
  assert.equal(goat.positionLimits!.maxMicroLots, 40)
})

test('cobertura: maioria absoluta dos presets com limite publicado', () => {
  const com = DEFAULT_PROP_FIRMS_2026.filter((p) => p.positionLimits).length
  const total = DEFAULT_PROP_FIRMS_2026.length
  assert.ok(com >= 40, `apenas ${com}/${total} presets com positionLimits (esperado >= 40)`)
  assert.ok(total === 49, `catálogo mudou: ${total} presets (atualize o allowlist se necessário)`)
})
