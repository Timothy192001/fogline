import assert from 'node:assert/strict'
import { mapPath, startTierFor, texTierFor, TEXTURE_SETS, MAP_KINDS } from './textures.ts'
import { colorSpaceFor, filesFor } from './assets.ts'
import { FILES } from './manifest.ts'

// tiers: phones load their own folder; high/ultra start on medium, then upgrade to high (ultra shares it)
assert.equal(texTierFor('low'), 'low')
assert.equal(texTierFor('medium'), 'medium')
assert.equal(texTierFor('ultra'), 'high')
assert.equal(startTierFor('high'), 'medium')
assert.equal(startTierFor('low'), 'low')
// colour maps sRGB, normal and ORM linear
assert.equal(colorSpaceFor(mapPath('mud', 'col', 'low', 'ktx2')), 'srgb')
assert.equal(colorSpaceFor(mapPath('mud', 'nrm', 'low', 'ktx2')), 'linear')
assert.equal(colorSpaceFor(mapPath('stone', 'orm', 'high', 'webp')), 'linear')
// every set has every map in every folder, KTX2 + WebP fallback, and the manifest knows them
for (const name of Object.keys(TEXTURE_SETS) as (keyof typeof TEXTURE_SETS)[]) {
  for (const tier of ['low', 'medium', 'high'] as const) {
    for (const k of MAP_KINDS) {
      const ktx = FILES.find((f) => f.path === mapPath(name, k, tier, 'ktx2'))
      const webp = FILES.find((f) => f.path === mapPath(name, k, tier, 'webp'))
      assert.ok(ktx && !ktx.fallback, `${tier}/${name}_${k}.ktx2 in manifest`)
      assert.ok(webp?.fallback, `${tier}/${name}_${k}.webp is a fallback`)
    }
  }
}
// first play: medium files only (high/ultra too: they start on medium); high set streams late; fallbacks never counted
const hi = filesFor('high')
assert.ok(hi.first.some((f) => f.path === mapPath('mud', 'col', 'medium', 'ktx2')))
assert.ok(hi.late.some((f) => f.path === mapPath('mud', 'col', 'high', 'ktx2')))
assert.ok(![...hi.first, ...hi.late].some((f) => f.fallback))
assert.ok(!filesFor('low').first.some((f) => f.path.includes('textures/medium/')))
console.log('textures tests passed')
