import assert from 'node:assert/strict'
import { bounds, entrances, floorAt, furniture, galleryY, hasReturnLanding, isClear, south } from './layout.ts'
import { buildUpperWard } from './model.ts'

assert.equal(galleryY, 3.8)
assert.ok(Math.abs(south + 35.12) < 1e-10)
assert.equal(bounds.maxX - bounds.minX, 16)
assert.equal(bounds.maxZ - bounds.minZ, 14)
const clear = (x: number, z: number) => isClear(x, galleryY, z + south)
assert.equal(floorAt(2, galleryY, south), galleryY)
assert.equal(floorAt(0, 0, south - 6), undefined)
assert.equal(floorAt(0, 1.46, south - 6), undefined)
assert.equal(floorAt(0, galleryY, south + 0.01), undefined)
assert.equal(floorAt(2, galleryY, bounds.minZ - 0.01), undefined)
assert.equal(isClear(2, 3.5, south - 1), false)
assert.equal(clear(2, 0), true)
assert.equal(clear(1, 0), false)
assert.equal(clear(9.3, -7), true)
const stair = entrances[1]
assert.equal(stair.x, 10)
assert.equal(stair.y, galleryY)
assert.ok(Math.abs(stair.z + 42.12) < 1e-10)
assert.equal(hasReturnLanding(), false)
assert.equal(hasReturnLanding({ step: floorAt }), false)
assert.equal(hasReturnLanding({ step: x => x <= stair.x + 0.68 ? galleryY : undefined }), false)
assert.equal(hasReturnLanding({ step: () => 0 }), false)
const landed = hasReturnLanding({
  step: (x, y, z) => x > stair.x && x < stair.x + 1.6 && z === stair.z && y === galleryY ? galleryY : undefined,
})
assert.ok(landed)
for (let i = 0; i <= 10; i++) {
  assert.ok(isClear(stair.x - i / 10, galleryY, stair.z, 0.34, !landed))
}
assert.equal(isClear(stair.x, stair.y, stair.z), false)
assert.equal(isClear(stair.x, stair.y, stair.z, 0.34, false), true)
assert.equal(isClear(stair.x, stair.y, stair.z + 1, 0.34, false), false)
for (const [x0, x1, z0, z1] of Object.values(furniture)) assert.ok(!clear((x0 + x1) / 2, (z0 + z1) / 2))
for (let i = 0; i < 50; i++) {
  assert.ok(!clear(3.35, -8.4 - i / 10))
  assert.ok(!clear(3.55 + i / 10, -8.05))
  assert.equal(floorAt(4 + i / 10, galleryY, south - 10), undefined)
}
assert.ok(!clear(3.32, -8.17)) // radius meets the corner

const model = buildUpperWard()
let triangles = 2 * model.cards.length
for (const set of [model.solid, model.lamps, model.gate]) {
  for (const [kind, s] of set) {
    const vertices = s.position.length / 3
    assert.equal(s.normal.length, vertices * 3)
    assert.equal(s.color.length, vertices * 3)
    assert.equal(s.uv.length, vertices * 2)
    assert.ok(s.index.every(i => i >= 0 && i < vertices), kind)
    assert.ok([s.position, s.uv, s.color, s.normal].every(list => list.every(Number.isFinite)), kind)
    for (let i = 0; i < s.position.length; i += 3) {
      const [x, y, z] = s.position.slice(i, i + 3)
      if (y >= 0.08 && y <= 1.7 && floorAt(x, galleryY, south + z) !== undefined) {
        assert.ok(!isClear(x, galleryY, south + z, 0.001), `${kind} protrudes at ${x},${y},${z}`)
      }
      assert.ok(x >= -6.001 && x <= 10.001 && y >= -0.241 && y <= 3.801 && z >= -14.001 && z <= 0.001,
        `${kind} outside ward at ${x},${y},${z}`)
    }
    triangles += s.index.length / 3
  }
}
assert.ok(triangles < 60000, `${triangles} triangles`)

// Test the actual built floor against the connected component of the gallery.
// Sample in 10 cm increments, smaller than either rail or the wall thickness.
const floor = model.solid.get('floor')!
function supported(x: number, z: number) {
  for (let i = 0; i < floor.index.length; i += 3) {
    const a = floor.index[i] * 3
    if (floor.normal[a + 1] < 0.99 || Math.abs(floor.position[a + 1]) > 0.005) continue
    let inside = true
    for (let j = 0; j < 3; j++) {
      const p = floor.index[i + j] * 3, q = floor.index[i + (j + 1) % 3] * 3
      const dx = floor.position[q] - floor.position[p], dz = floor.position[q + 2] - floor.position[p + 2]
      if (dx * (z - floor.position[p + 2]) - dz * (x - floor.position[p]) > 1e-6) inside = false
    }
    if (inside) return true
  }
  return false
}
const reached = new Set<string>()
const queue = [[20, 0]]
for (let i = 0; i < queue.length; i++) {
  const [a, b] = queue[i], key = a + ',' + b
  if (reached.has(key) || !clear(a / 10, b / 10)) continue
  reached.add(key)
  assert.ok(supported(a / 10, b / 10), key)
  queue.push([a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1])
}
for (const key of ['-10,-30', '-10,-110', '50,-30', '93,-70', '-45,-70', '20,-130']) assert.ok(reached.has(key), key)
for (let a = -60; a <= 100; a++) for (let b = -140; b <= 0; b++) {
  if (clear(a / 10, b / 10)) assert.ok(reached.has(a + ',' + b), 'isolated floor ' + a + ',' + b)
}
console.log(`Upper ward: ${triangles} triangles, ${reached.size} reachable samples`)
