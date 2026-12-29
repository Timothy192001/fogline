import assert from 'node:assert/strict'
import {
  bounds, entrance, floorAt, isClear, nearby, south, trees, beds, altar, chapelWalls, pews, posts, naveX, vanX,
} from './layout.ts'
import { courtyardModel, fenceCentres } from './model.ts'

assert.equal(entrance.anchor, 'courtyard')
assert.ok(Math.abs(entrance.z + 46.12) < 1e-8)
assert.equal(entrance.z, bounds.maxZ)
assert.equal(floorAt(entrance.x, entrance.y, entrance.z), 0)
assert.equal(floorAt(0, 3.8, south - 1), undefined)
assert.equal(floorAt(0, 0, south + 0.01), undefined)
assert.equal(floorAt(1.8, 0, south - 1), undefined)
assert.equal(floorAt(0, 0, bounds.minZ - 0.01), undefined)
assert.equal(isClear(0, 0.25, south), false)
assert.ok(nearby(0, south + 11))
assert.ok(!nearby(0, 0))
assert.ok(!nearby(-24, south))

const clear = (x: number, z: number, radius = 0.34) => isClear(x, 0, south + z, radius)
for (const [x, z] of [...beds, altar, ...chapelWalls, ...pews, ...posts, ...trees, [vanX, -7.8]]) {
  assert.ok(!clear(x, z), 'solid at ' + x + ',' + z)
}
assert.ok(clear(0.72, -2))
assert.ok(!clear(0.72, -2, 0.44))
assert.ok(!clear(10.25, -12))
assert.ok(!clear(0, -21.24))
assert.ok(!clear(0, -21.6, 0))
assert.ok(!clear(0, -22.01))

// Sample the full capsule route up the drive, across to the chapel aisle
// and around the loading canopy on both sides of the ambulance.
function path(...points: [number, number][]) {
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [a, b] = points[i]
    for (let j = 0; j <= 200; j++) {
      const px = x + (a - x) * j / 200, pz = z + (b - z) * j / 200
      assert.ok(clear(px, pz), 'obstruction at ' + px + ',' + pz)
    }
  }
}
path([0, 0], [0, -20.88])
path([0, -10.25], [naveX, -10.25], [naveX, -18.43])
path([0, -11.95], [5.32, -11.95], [5.32, -4.45], [8.69, -4.45], [8.69, -11.95], [6.4, -11.95], [6.4, -20.56], [0, -20.56])

const model = courtyardModel()
let triangles = 10 // five faces of the sky enclosure
for (const sheet of [...model.masonry.values(), model.lamps, model.enamel, model.paving, model.tree, model.fence]) {
  const instances = sheet === model.tree ? trees.length : sheet === model.fence ? fenceCentres.length : 1
  assert.equal(sheet.index.length % 3, 0)
  assert.ok(sheet.index.length > 0)
  assert.equal(sheet.position.length, sheet.normal.length)
  assert.equal(sheet.position.length, sheet.color.length)
  assert.equal(sheet.position.length * 2, sheet.uv.length * 3)
  assert.ok(sheet.position.every(Number.isFinite))
  assert.ok(sheet.normal.every(Number.isFinite))
  assert.ok(sheet.index.every(i => i >= 0 && i * 3 < sheet.position.length))
  triangles += instances * sheet.index.length / 3
}
assert.ok(triangles <= 60000, 'phone triangle budget exceeded at ' + triangles)

// Check transformed instances as well as the static batches. In particular
// no branch may protrude through the sky enclosure into another area.
function inside(x: number, y: number, z: number) {
  assert.ok(x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY &&
    z + south >= bounds.minZ && z + south <= bounds.maxZ, 'vertex outside courtyard at ' + [x, y, z])
}
for (const sheet of [...model.masonry.values(), model.lamps, model.enamel, model.paving]) {
  const p = sheet.position
  for (let i = 0; i < p.length; i += 3) inside(p[i], p[i + 1], p[i + 2])
}
for (const [x, z, scale, yaw] of trees) {
  const p = model.tree.position, sin = Math.sin(yaw), cos = Math.cos(yaw)
  for (let i = 0; i < p.length; i += 3) {
    inside(x + scale * (cos * p[i] + sin * p[i + 2]), 0.04 + scale * p[i + 1], z + scale * (cos * p[i + 2] - sin * p[i]))
  }
}
for (const x of fenceCentres) {
  const p = model.fence.position
  for (let i = 0; i < p.length; i += 3) inside(x + p[i], p[i + 1], -21.56 + p[i + 2])
}
for (let i = 0; i < model.enamel.position.length; i += 3) {
  assert.ok(Math.abs(model.enamel.position[i] - vanX) < 1.2)
  assert.ok(Math.abs(model.enamel.position[i + 2] + 7.8) < 2.86)
}
console.log('Courtyard paths, clearance and ' + triangles + ' instanced and static triangles passed')
