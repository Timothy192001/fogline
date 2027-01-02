import assert from 'node:assert/strict'
import { FOOTPRINT, HALL, RIBS, type Vec } from './asylum.ts'
import { buildGeneratorLeads, followGenerator, leadPath, socketCentres } from './generatorLeads.ts'
import { buildWardGenerator } from './wardGenerator.ts'

const { body, lens } = buildWardGenerator()
const shop = new Float32Array(body.local), baked = new Float32Array(body.position)
const sockets = socketCentres(shop, baked)!
assert.equal(sockets.length, 2)
assert.equal(socketCentres([], []), undefined)
assert.equal(socketCentres(shop, []), undefined)
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const mesh = buildGeneratorLeads(sockets)
const { position, normal, color, roughness, index } = mesh
assert.equal(position.length, normal.length)
assert.equal(position.length, color.length)
assert.equal(position.length, roughness.length * 3)
assert.ok(roughness.every(r => r >= 0.25 && r <= 0.8))
assert.ok(color.every(c => c >= 0 && c < 0.2))
assert.ok(index.length % 3 === 0 && index.length / 3 < 8000)
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i < roughness.length))

const paths = sockets.map((s, i) => {
  assert.ok(distance(s, [-1.735, 0.31, -1.476 - 0.108 * i]) < 1e-6)
  const path = leadPath(s, i === 1)
  const last = path[path.length - 1]
  assert.ok(distance(last, [-1.092 - 0.108 * i, 0.258, HALL.far + 0.091]) < 1e-6)
  assert.ok(distance(path[0], s) < 0.08)
  const floor = path.filter(p => p[1] === 0.011)
  assert.ok(floor[0][2] > -1.9 && floor[floor.length - 1][2] < -7.6)
  assert.ok(path.every((p, n) => !n || (p[2] < path[n - 1][2] && distance(p, path[n - 1]) < 0.14)))
  return path
})

// Sample between rings too, including the tight turn around the generator foot.
function samples(path: Vec[]) {
  const result: Vec[] = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    for (let j = 0; j < 5; j++) {
      const at = (k: number) => a[k] + j / 5 * (b[k] - a[k])
      result.push([at(0), at(1), at(2)])
    }
  }
  return result
}
const [near, far] = paths.map(samples)
for (const p of near) assert.ok(far.every(q => distance(p, q) > 0.022))

// Test the actual draw data, including the outsides of the fittings.
const seated = [0, 0], contacts: Vec[] = []
let back = 0
for (let k = 0; k < position.length; k += 3) {
  const x = position[k], y = position[k + 1], z = position[k + 2]
  assert.ok(Math.abs(Math.hypot(normal[k], normal[k + 1], normal[k + 2]) - 1) < 1e-6)
  assert.ok(y >= 0 && y <= 0.53 && x > -HALL.wall + 0.07)
  assert.ok(z >= HALL.far + 0.044 - 1e-7 && z < -1.44)
  if (z >= FOOTPRINT.far) assert.ok(x < -FOOTPRINT.x, 'walking lane')
  assert.ok(x < -0.92 - 0.065 - 0.03, 'ward jamb')
  for (const rib of RIBS) if (Math.abs(z - rib) <= 0.135) assert.ok(x > -2, 'pilaster foot')
  if (Math.abs(z - HALL.far - 0.044) < 1e-7) back++
  if (y < 1e-7) contacts.push([x, y, z])
  if (z > -1.8) {
    assert.ok(z < lens.position[2] - 0.05 && z < -1.41 + 0.182 - 0.039)
    sockets.forEach(([sx, sy, sz], i) => {
      if (Math.abs(x - sx + 0.001) < 1e-7 && Math.abs(Math.hypot(y - sy, z - sz) - 0.028) < 1e-7) seated[i]++
    })
  }
}
assert.deepEqual(seated, [16, 16])
assert.ok(back >= 4)
for (const path of paths) {
  for (const [x, y, z] of path) {
    if (y === 0.011) assert.ok(contacts.some(p => distance(p, [x, 0, z]) < 1e-6))
  }
}

{
  const other = { name: 'Asylum iron', leads: 0 }
  const first = { name: 'Ward generator', leads: 0 }
  const second = { ...first }
  const events: string[] = []
  const sync = followGenerator<typeof first>(body => {
    events.push('mount')
    body.leads++
    return () => { body.leads--; events.push('release') }
  })
  sync([])
  sync([other])
  assert.deepEqual(events, [])
  sync([first])
  sync([other, first, second])
  assert.deepEqual([first.leads, second.leads], [1, 0])
  sync([second])
  assert.deepEqual([first.leads, second.leads], [0, 1])
  sync([other])
  sync([])
  assert.equal(second.leads, 0)
  assert.deepEqual(events, ['mount', 'release', 'mount', 'release'])
}
console.log(`generator leads: ok, ${index.length / 3} triangles`)
