import assert from 'node:assert/strict'
import { phoneSmokeEnabled, smokeOctagon } from './phoneSmoke.ts'

// A secondary touchscreen alone must leave the desktop path intact.
assert.equal(phoneSmokeEnabled(), false)
assert.equal(phoneSmokeEnabled(q => ({ matches: q === '(pointer: coarse)' })), true)
assert.equal(phoneSmokeEnabled(q => ({ matches: q === '(pointer: fine)' || q === '(any-pointer: coarse)' })), false)

const { positions, indices } = smokeOctagon()
assert.ok(positions instanceof Float32Array)
assert.equal(positions.length, 8 * 3)
assert.equal(indices.length, 6 * 3)
const x = (i: number) => positions[3 * i]
const y = (i: number) => positions[3 * i + 1]
const cross = (a: number, b: number, c: number) =>
  (x(b) - x(a)) * (y(c) - y(a)) - (y(b) - y(a)) * (x(c) - x(a))

// For a convex CCW ring, the signed distance from the origin to each
// supporting line proves coverage for the entire disc, including tangencies
// between samples. Check the actual float32 data sent to the GPU.
for (let i = 0; i < 8; i++) {
  const j = (i + 1) % 8
  assert.equal(positions[3 * i + 2], 0)
  assert.ok(Math.abs(x(i)) <= 1 && Math.abs(y(i)) <= 1)
  for (let k = 0; k < 8; k++) {
    if (k !== i && k !== j) assert.ok(cross(i, j, k) > 0, 'strictly convex outline')
  }
  const distance = (x(i) * y(j) - y(i) * x(j)) / Math.hypot(x(j) - x(i), y(j) - y(i))
  assert.ok(distance >= 1 && distance < 1 + 1e-7, `edge ${i} at radius ${distance}`)
}

// Internal edges cancel in opposite pairs. Only the eight outer edges
// should remain, ruling out holes or doubled faces with the right total area.
const edges = new Set<string>()
let area = 0
for (let i = 0; i < indices.length; i += 3) {
  const [a, b, c] = indices.slice(i, i + 3)
  const twiceArea = cross(a, b, c)
  assert.ok(twiceArea > 0, 'front-facing triangle')
  area += twiceArea / 2
  for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    if (!edges.delete(`${v}-${u}`)) edges.add(`${u}-${v}`)
  }
}
assert.deepEqual(edges, new Set(Array.from({ length: 8 }, (_, i) => `${i}-${(i + 1) % 8}`)))
assert.ok(1 - area / 4 >= 0.17, 'save at least 17% of the unclipped quad')
assert.ok(Math.abs(area - 8 * Math.tan(Math.PI / 8)) < 1e-7)
