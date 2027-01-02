import assert from 'node:assert/strict'
import { partnerBeamDisc, usePartnerBeamDiscs } from './phonePartnerBeamDiscs.ts'

for (const quality of ['auto', 'low', 'medium', 'high', 'unknown']) {
  assert.equal(usePartnerBeamDiscs(quality, false), false)
  assert.equal(usePartnerBeamDiscs(quality, true), quality === 'auto' || quality === 'low')
}

// Test the actual uploaded precision in the shader's disc coordinates.
const { position, index } = partnerBeamDisc()
const sides = 12
assert.equal(position.length, sides * 3)
assert.equal(index.length, (sides - 2) * 3)
const x = (i: number) => 2 * position[3 * i]
const y = (i: number) => 2 * position[3 * i + 1]
function cross(a: number, b: number, c: number) {
  return (x(b) - x(a)) * (y(c) - y(a)) - (y(b) - y(a)) * (x(c) - x(a))
}

for (let i = 0; i < sides; i++) {
  const j = (i + 1) % sides
  assert.equal(position[3 * i + 2], 0)
  assert.ok(Math.max(Math.abs(x(i)), Math.abs(y(i))) <= 1, 'stay inside the old billboard')
  assert.ok(cross(i, j, (j + 1) % sides) > 0, 'strictly convex CCW rim')

  // The signed distance to each supporting line bounds the entire circle,
  // including directions between sampled points. No inward epsilon allowed.
  const distance = (x(i) * y(j) - y(i) * x(j)) / Math.hypot(x(j) - x(i), y(j) - y(i))
  assert.ok(distance >= 1 && distance < 1 + 1e-7, `edge ${i} tangent outside the discard circle`)
}

// Cancel oppositely wound interior edges. Any missing triangle, split seam
// or doubled contribution would leave a different boundary or a duplicate.
const edges = new Set<string>()
let area = 0
for (let i = 0; i < index.length; i += 3) {
  const a = index[i], b = index[i + 1], c = index[i + 2]
  const twiceArea = cross(a, b, c)
  assert.ok(twiceArea > 0, 'every triangle faces the camera')
  area += twiceArea / 2
  for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    assert.ok(u < sides && v < sides)
    assert.ok(!edges.has(`${u}-${v}`))
    if (!edges.delete(`${v}-${u}`)) edges.add(`${u}-${v}`)
  }
}
assert.equal(edges.size, sides)
for (let i = 0; i < sides; i++) assert.ok(edges.has(`${i}-${(i + 1) % sides}`))

// An unclipped billboard has constant clip W, so the same XY area scale
// multiplies both shapes at any distance or instance radius.
const fraction = area / 4
assert.ok(Math.abs(fraction - 3 * Math.tan(Math.PI / 12)) < 1e-7)
assert.ok(1 - fraction >= 0.19)
console.log(`phonePartnerBeamDiscs: ${((1 - fraction) * 100).toFixed(3)}% less billboard area`)
