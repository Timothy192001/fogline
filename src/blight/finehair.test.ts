import assert from 'node:assert/strict'
import { strandTexture, scatter, weightedArea, HAIR } from './finehair.ts'

// strand texture: thin strands (most of the card clear), opaque at the root, fading to the tips
const px = strandTexture(64, 4)
let on = 0
for (let i = 3; i < px.length; i += 4) if (px[i] > 128) on++
const share = on / (64 * 64)
assert.ok(share > 0.03 && share < 0.25, `coverage ${share}`)
const rowAlpha = (y: number) => { let s = 0; for (let x = 0; x < 64; x++) s += px[(y * 64 + x) * 4 + 3]; return s }
assert.ok(rowAlpha(2) > rowAlpha(50), 'tapers toward the tips')

// scatter: two triangles, one weighted 0: every point lands on the other, inside it
const P = [0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 0, 6, 5, 0, 5, 6, 0]
const idx = [0, 1, 2, 3, 4, 5]
const pts = scatter(P, idx, (t) => (t === 0 ? 1 : 0), 200)
assert.equal(pts.length, 200)
for (const p of pts) {
  assert.equal(p.tri, 0)
  assert.ok(p.b.every((v) => v >= 0) && Math.abs(p.b[0] + p.b[1] + p.b[2] - 1) < 1e-9)
}
// deterministic, and area-weighted when both count
assert.deepEqual(scatter(P, idx, () => 1, 20, 5), scatter(P, idx, () => 1, 20, 5))
const both = scatter(P, idx, (t) => (t === 0 ? 3 : 1), 4000)
const first = both.filter((p) => p.tri === 0).length / 4000
assert.ok(Math.abs(first - 0.75) < 0.03, `weighted ${first}`)
assert.equal(weightedArea(P, idx, () => 1), 1)
assert.equal(scatter(P, idx, () => 0, 10).length, 0)

// a forearm's worth of skin (~0.03 m^2 of the outer side) stays under the card cap
assert.ok(0.03 * HAIR.armDensity <= HAIR.armMax * 1.5)

console.log('finehair tests passed')
