import assert from 'node:assert/strict'
import { terrainAt, TERRAIN } from './terrain.ts'

// flat in town
for (const [x, z] of [[0, 0], [50, -50], [-70, 70], [TERRAIN.flat, 0]]) assert.equal(terrainAt(x, z), 0)
// rising outside, within the cap, never below the valley floor
let hi = 0
for (let x = -330; x <= 330; x += 7) for (let z = -330; z <= 330; z += 7) {
  const h = terrainAt(x, z)
  assert.ok(h >= 0 && h <= TERRAIN.max + 0.001, `height ${h} at ${x},${z}`)
  hi = Math.max(hi, h)
}
assert.ok(hi > 8, 'real hills out there')
// gentle at the town's edge: no cliff in the first metres
assert.ok(terrainAt(TERRAIN.flat + 4, 0) < 0.25)
// continuous: small steps make small changes
for (let x = 70; x < 200; x += 0.5) assert.ok(Math.abs(terrainAt(x + 0.5, 33) - terrainAt(x, 33)) < 0.3)
console.log('terrain ok')
