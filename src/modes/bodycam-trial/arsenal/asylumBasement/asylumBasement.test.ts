import assert from 'node:assert/strict'
import { Batch } from './batch.ts'
import { equipment } from './equipment.ts'
import { bounds, entrance, floorAt, isClear, nearby, origin, stairs } from './layout.ts'
import { structure } from './structure.ts'

assert.ok(Math.abs(entrance.z + 22.92) < 1e-9)
assert.equal(entrance.x, 5.4)
assert.equal(entrance.anchor, 'basement')
assert.equal(floorAt(entrance.x, 0, entrance.z), 0)
assert.equal(floorAt(bounds.minX - .01, 0, entrance.z), undefined)
assert.equal(floorAt(bounds.maxX, 0, bounds.maxZ + .01), undefined)
assert.ok(!nearby(0, 0, 0))
assert.ok(nearby(4.2, 0, entrance.z))
assert.ok(!nearby(4.2, 3.8, entrance.z))

// A player brushing either jamb of the 1.6 m opening must still have
// a continuous route between the rails, including the final half-step.
for (const side of [-1, 1]) {
  const z = entrance.z + side * (.8 - .34)
  for (let i = 0; i <= 150; i++) {
    const distance = i * .05
    const x = entrance.x + distance
    const expected = -Math.min(3.6, Math.max(0, distance - 1.2) * .6)
    assert.ok(isClear(x, expected, z, .34))
    assert.ok(Math.abs(floorAt(x, expected, z)! - expected) < 1e-9)
  }
}

// Walk each leg at the gallery solver's substep, then retrace it uphill.
// Include both directions through the laundry shortcut and both shop entries.
const route = [
  [0, stairs.centre], [7.5, stairs.centre], [11.5, 14.5], [11.5, 10.6],
  [7.5, 10.6], [3.68, 10.6], [3.68, 2.8], [7.5, 2.8], [7.5, 5.5],
  [11.1, 5.5], [11.1, 3.36], [11.1, 5.5], [7.5, 5.5], [7.5, 1.33],
]
let height = 0, x = 0, z = stairs.centre
for (const [tx, tz] of [...route, ...route.slice().reverse()]) {
  const n = Math.ceil(Math.hypot(tx - x, tz - z) / .06)
  for (let k = 1; k <= n; k++) {
    const u = origin.x + x + (tx - x) * k / n, v = origin.z + z + (tz - z) * k / n
    assert.ok(isClear(u, height, v, .36), `blocked at ${u}, ${height}, ${v}`)
    const next = floorAt(u, height, v)!
    assert.ok(Math.abs(next - height) <= .03601)
    if (u > origin.x + stairs.foot) assert.equal(next, -3.6)
    height = next
  }
  x = tx
  z = tz
}
assert.equal(height, 0)
for (const [u, v] of [[.1, 7], [6, 6.5], [9, 8.1], [1.5, 10.85], [1.5, 2.75],
  [9.8, 3.47], [12.25, 5.25], [13.57, 12], [3.8, 13.66], [6, 15.48]]) {
  const x = origin.x + u, z = origin.z + v
  assert.ok(!isClear(x, floorAt(x, 0, z)!, z), `missed solid at ${u}, ${v}`)
}
assert.ok(!isClear(origin.x + 7.5, 0, origin.z + 7.5))
assert.ok(!isClear(origin.x + 6, -3.6, origin.z + 10.5, .86))

const batch = new Batch()
structure(batch)
equipment(batch)
let triangles = 0
for (const [kind, sheet] of batch.sheets()) {
  triangles += sheet.index.length / 3
  assert.equal(sheet.position.length, sheet.color.length)
  assert.equal(sheet.normal.length, sheet.position.length)
  assert.equal(sheet.uv.length * 3, sheet.position.length * 2)
  assert.ok(sheet.index.every(i => i >= 0 && i * 3 < sheet.position.length))
  assert.ok(sheet.position.every(Number.isFinite), kind)
  for (let i = 0; i < sheet.position.length; i += 3) {
    const [x, y, z] = sheet.position.slice(i, i + 3)
    assert.ok(x >= -1e-5 && x <= 14.00001 && z >= -1e-5 && z <= 16.00001, `${kind} outside bounds ${x},${y},${z}`)
  }
}
assert.ok(triangles + 64 < 60000, `${triangles} triangles`)
console.log(`Basement: ${triangles} static triangles, ${batch.sheets().size} batches`)

// Check the built stair as well as its movement plane. Sample vertically
// through the tread centres, clear of the narrow anti-slip strips.
const concrete = batch.sheets().get('ceiling')!
for (let i = 0; i < stairs.count; i++) {
  const x = stairs.top + (i + .5) * (stairs.foot - stairs.top) / stairs.count
  const y = floorAt(x + origin.x, 0, entrance.z)! - origin.y
  const hits: number[] = []
  const p = concrete.position
  for (let j = 0; j < concrete.index.length; j += 3) {
    const [a, b, c] = concrete.index.slice(j, j + 3).map(k => k * 3)
    const dx = x - p[a], dz = stairs.centre - p[a + 2]
    const bx = p[b] - p[a], bz = p[b + 2] - p[a + 2]
    const cx = p[c] - p[a], cz = p[c + 2] - p[a + 2]
    const det = bx * cz - bz * cx
    if (Math.abs(det) < 1e-8) continue
    const u = (dx * cz - dz * cx) / det, v = (bx * dz - bz * dx) / det
    if (u < 0 || v < 0 || u + v > 1) continue
    hits.push(p[a + 1] * (1 - u - v) + p[b + 1] * u + p[c + 1] * v)
  }
  assert.ok(hits.some(h => Math.abs(h - y) < 1e-5))
  assert.ok(hits.some(h => h >= y + 2.35))
  assert.ok(hits.every(h => h < y + .01 || h >= y + 2.35))
}
