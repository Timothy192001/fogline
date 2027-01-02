import assert from 'node:assert/strict'
import { HALL, RIBS } from './asylum.ts'
import { CEILING_LAMPS } from './ceilingLamps.ts'
import { SEAM, dampPlaster } from './ceilingDampSeam.ts'

assert.deepEqual(SEAM, { x: -0.9, z: -5.1 })
const sheet = dampPlaster()
const { position, uv, index, color } = sheet
assert.deepEqual(dampPlaster(), sheet)
assert.equal(position.length, color.length)
assert.equal(uv.length * 3, position.length * 2)
assert.ok(color.every(v => Number.isFinite(v) && v > 0))
assert.equal(index.length % 3, 0)
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i < position.length / 3))

let deepest = 0
let left = Infinity, right = -Infinity, far = Infinity, near = -Infinity
for (let i = 0; i < position.length / 3; i++) {
  const [x, y, z] = position.slice(3 * i, 3 * i + 3)
  assert.equal(uv[2 * i], x)
  assert.equal(uv[2 * i + 1], z)
  const depth = HALL.height - y
  assert.ok(depth > 0.0005 && depth < 0.055)
  deepest = Math.max(deepest, depth)
  left = Math.min(left, x)
  right = Math.max(right, x)
  far = Math.min(far, z)
  near = Math.max(near, z)
}
assert.ok(deepest > 0.032)

// Bound complete triangles, including the feathered margin. The crossbeams
// are 200 mm wide and the brackets either side are 300 mm wide.
assert.ok(left > -HALL.wall + 0.3 && right < HALL.wall - 0.3)
for (const z of RIBS) assert.ok(near < z - 0.15 || far > z + 0.15)
for (const { x, z } of CEILING_LAMPS) {
  const dx = Math.max(left - x, x - right, 0)
  const dz = Math.max(far - z, z - near, 0)
  assert.ok(Math.hypot(dx, dz) > 0.25, 'keep clear of the mount and swinging flex')
}

// Check the projected faces, not just their vertices. A single wide triangle
// bridging the split could otherwise cover the entire 3.5 mm radius bead.
const bead = 0.0035
let clearance = Infinity, darkArea = 0, raisedArea = 0
for (let i = 0; i < index.length; i += 3) {
  const face = index.slice(i, i + 3).map(j => ({
    x: position[3 * j] - SEAM.x, z: position[3 * j + 2] - SEAM.z,
    depth: HALL.height - position[3 * j + 1], value: color[3 * j],
  }))
  const edges = face.map((a, j) => {
    const b = face[(j + 1) % 3]
    const dx = b.x - a.x, dz = b.z - a.z
    const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / (dx * dx + dz * dz)))
    clearance = Math.min(clearance, Math.hypot(a.x + dx * t, a.z + dz * t))
    return a.x * b.z - a.z * b.x
  })
  assert.ok(Math.min(...edges) < 0 && Math.max(...edges) > 0, 'triangle over the source')
  const area = (edges[0] + edges[1] + edges[2]) / 2
  assert.ok(Math.abs(area) > 1e-10)
  if (face.every(p => p.value < 0.7)) darkArea += area
  if (face.every(p => p.depth > 0.01 && p.value > 1)) raisedArea += area
}
assert.ok(clearance > 2 * bead && clearance < 0.02)
assert.ok(darkArea > 0.45, 'broad stain visible even without water')
assert.ok(raisedArea > 0.002 && raisedArea < 0.03, 'only a few pale lifted edges')

console.log('ceiling damp seam ok')
