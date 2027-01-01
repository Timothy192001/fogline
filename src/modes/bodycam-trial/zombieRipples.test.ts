import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { BootLanding, floorWater } from './zombieRipples.ts'

// Millimetres above the floor, from the animated rb_zombie_2 rig. The
// dragging boot plants its toe. The sprint rolls from heel onto toe.
const drag = [[166, 59], [156, 51], [134, 39], [126, 27], [120, 18], [113, 9], [115, 9]]
const run = [[374, 241], [278, 246], [203, 203], [166, 174], [134, 148], [125, 132], [141, 52], [146, 15], [152, 10]]
function replay(samples: number[][], skip: number) {
  const foot = new BootLanding()
  const contacts = []
  for (let step = 0; step < 3; step++) {
    for (let i = 0; i < samples.length; i += skip) {
      const [heel, toe] = samples[i]
      const hit = foot.sample({ x: step, y: heel / 1000, z: -1.4 }, { x: step, y: toe / 1000, z: -1.3 }, 0)
      if (hit) contacts.push(hit)
    }
  }
  assert.deepEqual(contacts.map(c => c.x), [0, 1, 2])
  return contacts
}
for (const skip of [1, 2, 4]) {
  const walk = replay(drag, skip), charge = replay(run, skip)
  assert.ok(walk.every(c => c.z === -1.3))
  assert.ok(charge.every(c => c.z === -1.4))
  assert.ok(walk[0].strength < charge[0].strength)
}

// A boot already planted when the actor appears, shifting its weight and
// raising just its heel, must not keep sending out waves.
const planted = new BootLanding()
for (const [heel, toe] of [[106, 23], [115, 31], [182, 11], [106, 24], [110, 44], [105, 10]]) {
  assert.equal(planted.sample({ x: 0, y: 1 + heel / 1000, z: 0 }, { x: 0, y: 1 + toe / 1000, z: 0.1 }, 1), undefined)
}

const wet = floorWater(decayNoise(), 256)
assert.equal(wet(0, 0), 0)
assert.equal(wet(0, -1.5), 1)
assert.ok(Math.abs(wet(0, -5) - 0.89) < 0.01)
for (const [x, z] of [[-1.4, 2.5], [0, -5], [-0.25, -4.5]]) {
  assert.ok(Math.abs(wet(x, z) - wet(x - 1 / 0.13, z + 1 / 0.13)) < 1e-10)
}
// Sample the blue channel halfway between the last texel and the first.
// A clamped sampler would leave one side of this seam dry.
const edge = floorWater(new Uint8Array([0, 128, 64, 255, 0, 128, 255, 255, 0, 128, 64, 255, 0, 128, 255, 255]), 2)
const seam = -0.41 / 0.13
assert.ok(Math.abs(edge(seam, 0) - 0.5) < 0.02)
