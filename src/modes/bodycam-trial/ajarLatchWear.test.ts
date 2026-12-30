import assert from 'node:assert/strict'
import { buildAsylum } from './asylum.ts'
import { followLatch, latchPose, stileCorner, wearFade, wearStrips } from './ajarLatchWear.ts'

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)
}

const sheet = wearStrips()
const local = latchPose()
const baked = latchPose(1.15)
const hall = buildAsylum()
const wood = hall.get('wood')!
const corner = stileCorner(Float32Array.from(wood.position), baked)!
assert.ok(corner)
near(wood.normal[3 * corner.index], Math.cos(1.15))
near(wood.normal[3 * corner.index + 2], Math.sin(1.15))
assert.equal(stileCorner(wood.position, latchPose(0)), undefined)

// Cross-check against the real plate and the ring of vertices at the
// base of the knob, independently of the dimensions used in the module.
const iron = hall.get('iron')!
const rim: number[] = [], plate: number[] = []
for (let i = 0; i < iron.position.length; i += 3) {
  const dx = iron.position[i] - baked.x, dy = iron.position[i + 1] - baked.y, dz = iron.position[i + 2] - baked.z
  const x = dz * Math.cos(1.15) - dx * Math.sin(1.15)
  const out = dx * Math.cos(1.15) + dz * Math.sin(1.15)
  if (Math.abs(out) < 1e-6 && Math.hypot(x, dy) < 0.02) rim.push(Math.hypot(x, dy))
  if (out > 0 && out < 0.011 && Math.abs(x) < 0.04 && Math.abs(dy) < 0.13) plate.push(x)
}
assert.ok(rim.length >= 8)
for (const r of rim) near(r, 0.012)
near(Math.min(...plate), -0.025)
near(Math.max(...plate), 0.025)

for (const angle of [0, 1.15]) {
  const pose = latchPose(angle)
  const s = Math.sin(angle), c = Math.cos(angle)
  // Rotate the hung coordinates about the far jamb, comparing every
  // vertex with the same point drawn directly in the static batch.
  const xs: number[] = [], ys: number[] = []
  for (let i = 0; i < sheet.position.length; i += 3) {
    const [x, y, z] = sheet.position.slice(i, i + 3)
    near(z, 0)
    near(pose.x + Math.cos(pose.yaw) * x, -2.3 - s * (local.x + x) - c * local.z)
    near(pose.y + y, 0.01 + local.y + y)
    near(pose.z - Math.sin(pose.yaw) * x, -4.38 + c * (local.x + x) - s * local.z)
    assert.ok(Math.abs(x) >= Math.max(...plate) + 0.001 && Math.abs(x) < 0.055 - 0.006)
    xs.push(x)
    ys.push(y)
  }
  near(Math.max(...xs) - Math.min(...xs), 0.09)
  near(Math.max(...ys) - Math.min(...ys), 0.14)
  near(-Math.sin(pose.yaw), c)
  near(-Math.cos(pose.yaw), s)
  for (let i = 0; i < sheet.index.length; i += 3) {
    const [a, b, d] = sheet.index.slice(i, i + 3)
    // No triangle crosses the plate, and the winding faces the hall.
    assert.ok(xs[a] * xs[b] > 0 && xs[a] * xs[d] > 0)
    assert.ok((xs[b] - xs[a]) * (ys[d] - ys[a]) < (ys[b] - ys[a]) * (xs[d] - xs[a]))
  }
}

assert.equal(wearFade(1.6), 1)
assert.equal(wearFade(6), 0)
for (let d = 2; d <= 6; d += 0.01) {
  const step = wearFade(d) - wearFade(d + 0.01)
  assert.ok(step >= 0 && step < 0.005)
}

function part(moving = false, z = -4.38) {
  const elements = new Float32Array(16)
  elements.set([-2.3, 0.01, z, 1], 12)
  return { name: 'Asylum wood', matrix: { elements }, userData: { bodycamSwings: moving } }
}
const batch = part(), leaf = part(true), replacement = part()
const first = { name: 'Asylum corridor', children: [batch, part(true, -8.05)] }
const second = { name: first.name, children: [replacement] }
const live = new Set<typeof batch>()
let releases = 0
const sync = followLatch<typeof batch>((receiver, pose) => {
  assert.equal(live.size, 0)
  assert.deepEqual(pose, receiver === leaf ? local : baked)
  live.add(receiver)
  return () => {
    releases++
    assert.ok(live.delete(receiver))
  }
})
sync([{ ...first, name: 'Trial corridor' }])
assert.equal(live.size, 0)
sync([first])
assert.ok(live.has(batch))
first.children.push(leaf)
sync([first])
leaf.matrix.elements[0] = -Math.sin(1.15)
sync([first])
assert.ok(live.has(leaf))
sync([second])
assert.ok(live.has(replacement))
sync([])
sync([])
assert.equal(live.size, 0)
assert.equal(releases, 3)
