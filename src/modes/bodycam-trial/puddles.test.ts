import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { torsoContact } from './foley.ts'
import { PUDDLES, Pacer, Rings, clipAtFloor, displacedWater, mirrorPose, mirrorScale } from './puddles.ts'

type V = [number, number, number, number]
const times = (m: ArrayLike<number>, v: V) => [0, 1, 2, 3].map(r => m[r] * v[0] + m[r + 4] * v[1] + m[r + 8] * v[2] + m[r + 12] * v[3]) as V

/** Column-major world matrix, turned like the chest camera: yaw, pitch, roll. */
function pose(yaw: number, pitch: number, roll: number, at: [number, number, number]) {
  const [a, b, c, d, e, f] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)]
  return [
    a * e + b * d * f, c * f, a * d * f - b * e, 0,
    b * d * e - a * f, c * e, b * f + a * d * e, 0,
    b * c, -d, a * c, 0, ...at, 1,
  ]
}
/** Into a rigid camera's own space. */
const view = (m: number[], [x, y, z]: V): V => {
  const d = [x - m[12], y - m[13], z - m[14]]
  return [0, 4, 8].map(i => m[i] * d[0] + m[i + 1] * d[1] + m[i + 2] * d[2]).concat(1) as V
}
const near = 0.035, far = 100, focal = 1.2, aspect = 16 / 9
const projection = [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]

for (const world of [pose(0, -0.2, 0, [0, 1.46, 4]), pose(2.6, 0.3, 0.12, [-1.2, 1.4, -3]), pose(-0.7, -1.2, -0.2, [1, 1.5, 0])]) {
  const mirrored = mirrorPose(world)
  assert.equal(mirrored[13], -world[13])
  // Still a rotation, not a reflection, or every face would be inside out.
  const [a, b, c, , d, e, f, , g, h, i] = mirrored
  assert.ok(Math.abs(a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) - 1) < 1e-9)

  const clip = clipAtFloor(projection, mirrored, 0)!
  for (const p of [[0.4, 0, -2, 1], [-1.7, 1.2, -5, 1], [2, 3.4, 1, 1], [0.1, 0.02, 3, 1]] as V[]) {
    // A thing appears in the mirror, upside down, where its image under the floor would.
    const under: V = [p[0], -p[1], p[2], 1]
    const direct = times(projection, view(world, under)), seen = times(clip, view(mirrored, p))
    assert.ok(Math.abs(direct[3] - seen[3]) < 1e-9)
    assert.ok(Math.abs(direct[0] - seen[0]) < 1e-9)
    assert.ok(Math.abs(direct[1] + seen[1]) < 1e-9)
    // The near plane is the floor itself: on it, above it and below it.
    if (seen[3] <= near) continue
    const depth = (y: number) => { const q = times(clip, view(mirrored, [p[0], y, p[2], 1])); return q[2] + q[3] }
    assert.ok(Math.abs(depth(0)) < 1e-6)
    assert.ok(depth(0.5) > 0 && depth(-0.1) < 0)
  }
}
assert.equal(clipAtFloor(projection, pose(0, 0, 0, [0, 0.5, 0])), null, 'a mirrored camera above the floor sees nothing')

// The weakest preset doesn't pay for a second look at the hall.
assert.equal(mirrorScale('low'), 0)
assert.ok(mirrorScale('high') > mirrorScale('auto') && mirrorScale('auto') > 0)

// Rings age, run out, and the oldest gives way.
const rings = new Rings()
rings.add(1, 2, 0.5)
rings.advance(0.5)
assert.deepEqual([...rings.data.slice(0, 4)], [1, 2, 0.5, 0.5])
rings.advance(PUDDLES.life)
assert.equal(rings.data[3], 0)
for (let i = 0; i <= PUDDLES.rings; i++) rings.add(i, 0, 1)
assert.equal(rings.data.filter((_, i) => i % 4 === 3 && rings.data[i] > 0).length, PUDDLES.rings)

// First contact follows the posed torso, not the dry spot where it was shot.
const water = { data: decayNoise(), width: 256 }
const floor = { x: 0, y: 0, z: -3 }
const hip = { x: -1, y: 0.4, z: -1 }
const chest = { x: -1, y: 0.5, z: -1.5 }
assert.equal(torsoContact(floor).grounded, false)
assert.equal(torsoContact(floor, hip, chest).grounded, false)
chest.y = 0.14
assert.deepEqual(torsoContact(floor, hip, chest), { point: chest, grounded: true })
hip.y = 0.11
assert.equal(torsoContact(floor, hip, chest).point, hip)

const landing = new Rings()
landing.land(water, floor.x, floor.z)
assert.ok(landing.data.every(n => n === 0), 'a dry fall spends no ripple slot')
landing.land(water, chest.x, chest.z)
assert.deepEqual([...landing.data.slice(0, 2)], [-1, -1.5])
assert.ok(Math.abs(landing.data[2] * PUDDLES.spread - 0.16) < 1e-6)
assert.ok(landing.data[3] > 0.7)
landing.land(water, 0, 2.5)
assert.ok(landing.data[7] > 0 && landing.data[7] < landing.data[3], 'a glancing splash at the edge')
assert.equal(displacedWater(water, 0, 2.5), displacedWater(water, 0, 2.5 - 1 / 0.13))
landing.advance(PUDDLES.life)
assert.equal(landing.data[3] + landing.data[7], 0)

// Footfalls depend on ground covered, not on frame rate, and alternate.
for (const fps of [15, 60, 144]) {
  const pacer = new Pacer()
  const feet: number[] = []
  for (let i = 0; i <= 4 * fps; i++) if (pacer.move(0, 1.8 * i / fps)) feet.push(pacer.foot)
  assert.ok(Math.abs(feet.length - 7.2 / PUDDLES.step) <= 1.5, `${feet.length} steps at ${fps} fps`)
  feet.forEach((foot, i) => assert.equal(foot, i % 2 ? 1 : -1))
}
const still = new Pacer()
for (let i = 0; i < 50; i++) assert.equal(still.move(1, 1), false)
assert.equal(still.move(-1, -6), false, 'a respawn makes no splash')
console.log('puddles ok')
