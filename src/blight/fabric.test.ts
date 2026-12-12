// Step 47: the fabric library table (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { FABRICS, FABRIC_NAMES, fabricColor, fabricRepeat } from './fabric.ts'
import { TEXTURE_SETS } from './textures.ts'

// the plan's list: coarse undyed linen, bleached linen, wool broadcloth, felted wool, quilted gambeson (diamond and
// vertical), hessian, and dyed wool in madder red, woad blue and walnut brown
for (const n of ['linen_undyed', 'linen_bleached', 'wool_broadcloth', 'wool_felted', 'gambeson_diamond', 'gambeson_vertical', 'hessian', 'wool_madder', 'wool_woad', 'wool_walnut']) assert.ok(n in FABRICS, n)
for (const n of FABRIC_NAMES) {
  const f = FABRICS[n]
  assert.ok(f.set in TEXTURE_SETS, `${n}: set ${f.set} is not a texture set`)
  for (const tier of ['low', 'medium', 'high']) for (const k of ['col', 'nrm', 'orm']) for (const ext of ['ktx2', 'webp'])
    assert.ok(existsSync(`public/blight/textures/${tier}/${f.set}_${k}.${ext}`), `${n}: ${tier}/${f.set}_${k}.${ext} missing`)
  assert.ok(f.tile > 0.1 && f.tile < 0.5, `${n}: tile should be a real-world weave patch`)
  // the grey map averages 0.5: colour x 2 brings the fabric back to its tint
  const c = fabricColor(n)
  assert.ok(Math.abs(c.r / 2 - new (c.constructor as any)(f.tint).r) < 1e-6)
}
// real scale: a 27 cm patch is one repeat; a 1.35 m cloak five
assert.equal(fabricRepeat('linen_undyed', 0.27), 1)
assert.ok(Math.abs(fabricRepeat('wool_woad', 1.35) - 5) < 1e-9)
// dyes really differ: madder is red-dominant, woad blue-dominant
const rgb = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
const [mr, , mb] = rgb(FABRICS.wool_madder.tint), [wr, , wb] = rgb(FABRICS.wool_woad.tint)
assert.ok(mr > mb * 2 && wb > wr * 1.5)
// bleached linen is lighter than undyed
assert.ok(rgb(FABRICS.linen_bleached.tint)[1] > rgb(FABRICS.linen_undyed.tint)[1])
console.log('fabric tests passed')
