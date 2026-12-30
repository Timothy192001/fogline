import assert from 'node:assert/strict'
import { PARTNER_BEAM, partnerPattern, partnerSpot } from './partnerBeam.ts'

/** Mean, lowest and highest level round the circle at one radius. */
function around(r: number) {
  const levels = Array.from({ length: 90 }, (_, i) => partnerSpot(r * Math.cos(i * Math.PI / 45), r * Math.sin(i * Math.PI / 45)))
  return { mean: levels.reduce((a, b) => a + b) / 90, low: Math.min(...levels), high: Math.max(...levels) }
}

// Aimed at a chest, the light is stronger than without the pattern, but not
// so much that the lens would lose the zombie in it.
assert.ok(partnerSpot(0, 0) > 1.2 && partnerSpot(0, 0) < 1.7)
// A hot spot, not a flat disc. A little off centre is still well lit: the
// wrist lags behind a charge.
assert.ok(around(0.3).low > 0.7)
assert.ok(around(0.55).high < 0.5)
assert.ok(around(0.85).high < 0.1)

const { spill, side } = PARTNER_BEAM
// Dark at the bezel all the way round, with no step to draw a hard circle.
assert.equal(around(spill.to).high, 0)
for (let a = 0; a < 2 * Math.PI; a += 0.4) {
  let last = partnerSpot(0, 0)
  for (let r = 0; r <= 1; r += 0.01) {
    const now = partnerSpot(r * Math.cos(a), r * Math.sin(a))
    assert.ok(now >= 0)
    assert.ok(Math.abs(now - last) < 0.05, `step at ${r}`)
    if (r > 0.8) assert.ok(now <= last, `rim at ${r}`)
    last = now
  }
}

// The texture's border texels are clamped outwards, so they must all be dark.
const pattern = partnerPattern()
assert.equal(pattern.length, side * side)
for (let i = 0; i < side; i++) {
  for (const edge of [i, (side - 1) * side + i, i * side, i * side + side - 1]) assert.equal(pattern[edge], 0)
}
assert.ok(Math.max(...pattern) > 1.2)
