import assert from 'node:assert/strict'
import { buildAsylum, FOOTPRINT, HALL, RIBS } from './asylum.ts'
import { WARD } from './wardWarningLamp.ts'
import { buildWardInstrumentTrolley, trolleyAttachment, trolleyBayFree } from './wardInstrumentTrolley.ts'
import type { Surface } from './stoneFigurePlacement.ts'

const mesh = buildWardInstrumentTrolley()
const { position, normal, color, index } = mesh
assert.equal(position.length, normal.length)
assert.equal(position.length, color.length)
assert.ok([...position, ...normal, ...color].every(Number.isFinite))
assert.ok(index.length % 3 === 0 && index.length / 3 < 6000)
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < position.length))

// Measure the rendered data, including the projecting brackets and rolled rim.
const rib = Math.min(...RIBS.filter(z => z > HALL.far))
const feet = new Map<string, number[]>()
let lip = 0, well = 0, shelf = 0, height = 0
for (let i = 0; i < position.length; i += 3) {
  const x = position[i], y = position[i + 1], z = position[i + 2]
  assert.ok(x > FOOTPRINT.x + 0.02 && x < HALL.wall - 0.056 - 0.01, 'aisle or baseboard')
  assert.ok(z > WARD.trimFront + 0.04 && z < rib - 0.135 - 0.06, 'trim or rib foot')
  assert.ok(y >= 0)
  height = Math.max(height, y)
  assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-6)
  if (y < 1e-8) {
    assert.ok(color[i] < 0.02 && normal[i + 1] < -0.99, 'only rubber tread on floor')
    const key = [x > 1.94, z > -7.415].join(',')
    const patch = feet.get(key) ?? []
    patch.push(i)
    feet.set(key, patch)
  }
  if (z > -7.03 && y > 0.709 && normal[i + 2] > 0.65 && color[i] > 0.25) lip++
  if (y > 0.68 && y < 0.694 && normal[i + 1] > 0.99 && color[i] < 0.03) well++
  if (y > 0.2 && y < 0.23 && normal[i + 1] > 0.99) shelf++
}
assert.ok(height > 0.68 && height < 0.78 && lip && well && shelf)
assert.equal(feet.size, 4)
for (const patch of feet.values()) {
  assert.equal(patch.length, 2)
  const [i, j] = patch
  assert.ok(Math.abs(Math.hypot(position[i] - position[j], position[i + 2] - position[j + 2]) - 0.014) < 1e-6)
  // Each tyre has a matching crown 68 mm above both ends of its contact line.
  for (const bottom of patch) {
    assert.ok(position.some((x, k) => k % 3 === 0 && Math.abs(x - position[bottom]) < 1e-6 &&
      Math.abs(position[k + 1] - 0.068) < 1e-6 && Math.abs(position[k + 2] - position[bottom + 2]) < 1e-6))
  }
}
// No apron or central panel between the decks, including quads whose
// corners could all be outside the opening.
for (let i = 0; i < index.length; i += 3) {
  const triangle = index.slice(i, i + 3).map(v => v * 3)
  assert.ok(triangle.every(j => position[j + 1] < 0.25) || triangle.every(j => position[j + 1] > 0.63) ||
    triangle.every(j => position[j] < 1.8) || triangle.every(j => position[j] > 2.08))
}

const hall = buildAsylum()
const surfaces: Surface[] = [...hall.values()].map(s => ({
  position: new Float32Array(s.position), index: new Uint32Array(s.index),
}))
assert.ok(trolleyBayFree(surfaces))
assert.ok(!trolleyBayFree([]))
for (const removed of ['floor', 'wall', 'wood']) {
  assert.ok(!trolleyBayFree([...hall].filter(([key]) => key !== removed).map(([, s]) => s)))
}
assert.ok(!trolleyBayFree([...surfaces, mesh]), 'indexed occupant')
const board = { position: [1.5, 0.4, -7.6, 2.2, 0.4, -7.6, 2.2, 0.4, -7.2] }
assert.ok(!trolleyBayFree([...surfaces, board]), 'unindexed occupant')
assert.ok(trolleyBayFree([...surfaces, { position: [1.8, 0.03, -7.5, 2, 0.03, -7.5, 2, 0.03, -7.25] }]))
const stone = { position: [1.74, 0.02, -7.08, 1.8, 0.02, -7.08, 1.77, 0.02, -7.03] }
assert.ok(!trolleyBayFree([...surfaces, stone]), 'plaster directly under caster')

// One owner across delayed load, overlapping halls, direct swap, occupied
// replacement, re-entry and repeated disposal. No rescans on unrelated adds.
const a = { name: 'Asylum corridor', surfaces }
const b = { ...a }, fallback = { ...a, name: 'Trial corridor' }
const occupied = { ...a, surfaces: [...surfaces, board] }
let mounts = 0, releases = 0, inspections = 0
let owner: typeof a | undefined
const sync = trolleyAttachment<typeof a>(h => { inspections++; return h.surfaces }, h => {
  assert.equal(owner, undefined)
  owner = h
  mounts++
  return () => {
    assert.equal(owner, h)
    owner = undefined
    releases++
  }
})
sync([fallback])
sync([a, fallback])
sync([a, b])
assert.equal(owner, a)
assert.equal(inspections, 1)
sync([b])
assert.equal(owner, b)
sync([occupied])
assert.equal(owner, undefined)
sync([fallback])
sync([a])
sync([])
sync([])
assert.deepEqual([owner, mounts, releases, inspections], [undefined, 3, 3, 4])
console.log(`ward instrument trolley: ok, ${index.length / 3} triangles`)
