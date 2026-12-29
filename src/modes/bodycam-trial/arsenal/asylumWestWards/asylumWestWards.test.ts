import assert from 'node:assert/strict'
import { beds, bounds, cabinets, desks, entrance, floorAt, inView, isClear, origin, screens, tubs } from './plan.ts'
import { westModel } from './model.ts'

assert.equal(entrance.anchor, 'west-wards')
assert.equal(entrance.x, -5)
assert.equal(entrance.y, 0)
assert.ok(Math.abs(entrance.z + 33.52) < 1e-8)
assert.equal(floorAt(-5, 0, entrance.z), 0)
assert.equal(floorAt(-5, 3.8, entrance.z), undefined)
assert.equal(floorAt(-4.99, 0, entrance.z), undefined)
assert.ok(!isClear(-5, 0.3, entrance.z))
assert.ok(!isClear(-5, 0, entrance.z + 0.56))
assert.ok(!isClear(-5, 0, entrance.z, 0.9))
// Reception has a 1.6 m opening. A 0.34 m radius body must clear both
// jambs all the way past the connector's 0.38 m overlap into the wing.
const radius = 0.34
for (const side of [-1, 1]) {
  const z = entrance.z + side * (0.8 - radius)
  for (let cm = 0; cm <= 100; cm++) {
    const x = entrance.x - cm / 100
    assert.ok(isClear(x, 0, z, radius), `Blocked reception approach at ${x}, ${z}`)
    assert.ok(inView(x, 1.46, z, true))
  }
  assert.ok(!isClear(entrance.x, 0, entrance.z + side * 0.5, radius))
}
assert.ok(!inView(0, 0, 0, true))
assert.ok(inView(-1, 0, entrance.z, true))
assert.ok(!inView(-1, 3.8, entrance.z, true))
assert.ok(inView(-22, 0, -20, true))

function walk(...points: [number, number][]) {
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [u, v] = points[i]
    const count = Math.ceil(Math.hypot(x - u, z - v) / 0.05)
    for (let j = 0; j <= count; j++) {
      const a = origin.x + x + (u - x) * j / count, b = origin.z + z + (v - z) * j / count
      assert.ok(isClear(a, 0, b, 0.34), `Blocked at ${a}, ${b}`)
    }
  }
}
// Both station aisles and the route around its west end through the baths.
walk([18, 1.6], [3.75, 1.6], [3.75, 6.55], [16, 6.55], [16, 1.6], [18, 1.6])
walk([7, 1.6], [7, 6.55], [7, 4.1], [12, 4.1])
// Through both dorms, down each bed aisle and through the padded room door.
walk([8.2, 6.55], [8.2, 15.1], [8.2, 10], [2, 10], [2, 14], [2, 10],
  [14.8, 10], [14.8, 15.1], [14.8, 6.55], [8.2, 6.55])
for (const { x, z } of [...beds, ...screens, ...desks, ...tubs, ...cabinets]) {
  assert.ok(!isClear(origin.x + x, 0, origin.z + z, 0))
}
for (const [x, z] of [[5, 3.5], [11.5, 13], [6, 8], [0, 1], [18, 6]]) {
  assert.ok(!isClear(origin.x + x, 0, origin.z + z))
}

const { sheets, cloth, enamel, shades, signs } = westModel()
// The lower pads must sit directly on plaster on all four walls.
const timber = sheets.get('wood')!.position
for (let i = 0; i < timber.length; i += 3) {
  const x = timber[i], z = timber[i + 2]
  assert.ok(!(x < 4.8 && z > 8.2 && timber[i + 1] < 1.2))
}
const batches = [...sheets.values(), cloth, enamel, shades, signs]
let triangles = 0
for (const batch of batches) {
  const n = batch.position.length / 3
  assert.equal(batch.color.length, n * 3)
  assert.ok(batch.index.every(i => Number.isInteger(i) && i >= 0 && i < n))
  assert.ok(batch.color.every(Number.isFinite))
  assert.equal(batch.index.length % 3, 0)
  if (batch !== shades) assert.equal(batch.uv.length, n * 2)
  for (let i = 0; i < batch.position.length; i += 3) {
    const x = batch.position[i], y = batch.position[i + 1], z = batch.position[i + 2]
    assert.ok(x >= 0 && x <= bounds.x1 - origin.x && z >= 0 && z <= 16)
    assert.ok(y >= bounds.y0 && y <= bounds.y1)
    if (x > 17.78 && Math.abs(z - 1.6) < 0.7) assert.ok(y < 0.03 || y > 2.4)
  }
  triangles += batch.index.length / 3
}
assert.ok(batches.length <= 12)
assert.ok(triangles <= 60000)
