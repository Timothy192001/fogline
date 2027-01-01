import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decayNoise } from './asylum.ts'
import { SLIP, makeSlip, slip, slipPose, type Footing } from './slip.ts'
import { waterAt } from './wetFloor.ts'
import { ZOMBIE, advance, makeZombie, place, type Viewer } from './zombieBrain.ts'

// The water is where the shader draws it. Change one and this fails.
const shader = readFileSync('src/modes/bodycam-trial/asylumMaterials.ts', 'utf8')
assert.ok(shader.includes('fine = texture2D(decay, p * 1.3).g'))
assert.ok(shader.includes('float water = smoothstep(0.57, 0.68, texture2D(decay, p * 0.13 + 0.41).b + 0.1 * (fine - 0.5))'))
const noise = decayNoise(256)
const depth = (x: number, z: number) => waterAt(noise, 256, x, z)
assert.equal(depth(-1, -5), 1, 'by the far doors')
assert.equal(depth(-1, -1.2), 1, 'and again halfway')
assert.equal(depth(0, -3), 0, 'with dry tile between')
for (let z = -8; z < 5; z += 0.37) {
  const d = depth(0.3 * z, z)
  assert.ok(d >= 0 && d <= 1)
  assert.ok(Math.abs(d - waterAt(noise, 256, 0.3 * z + 1e-5, z)) < 0.01, 'no seams')
}

const viewer: Viewer = { x: 0, z: 4, fx: 0, fz: -1 }
/** Send one down the hall at the player. `luck` decides every slip. */
function run(dt: number, o: { luck?: number; mode?: 'sprint' | 'shamble'; wet?: (z: number) => number; until?: number } = {}) {
  const { luck = 0, mode = 'sprint', wet = z => z > -4 && z < -2.5 ? 1 : 0, until = 2 } = o
  const walker = { ...makeZombie(3), random: () => luck }, s = makeSlip()
  place(walker, 0, -6.5, 0, 'shamble')
  let slips = 0, slowest = Infinity, time = 0, legs = 0, back = 0, over = 0
  for (; time < 30 && walker.z < until; time += dt) {
    walker.mode = mode
    walker.timer = 9
    advance(walker, viewer, [], dt)
    const footing: Footing = { running: mode === 'sprint', busy: false, water: wet(walker.z), leg: 1, distance: viewer.z - walker.z }
    if (slip(s, walker, footing, dt)) slips++
    if (s.age < 0.66) slowest = Math.min(slowest, walker.speed)
    const pose = slipPose(s)
    for (const k of [pose.legs, pose.arms]) assert.ok(k >= 0 && k <= 1)
    for (const { upper, fore } of [pose.out, pose.under, pose.near, pose.far]) {
      for (const way of [upper, fore]) assert.ok(Math.abs(Math.hypot(...way) - 1) < 1e-9)
    }
    legs = Math.max(legs, pose.legs)
    back = Math.min(back, pose.pitch)
    over = Math.max(over, pose.pitch)
  }
  return { slips, slowest, time, legs, back, over, speed: walker.speed }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const dry = run(dt, { wet: () => 0 }), wet = run(dt)
  assert.deepEqual([dry.slips, dry.legs, dry.over], [0, 0, 0], 'nothing happens on dry tile')
  assert.equal(wet.slips, 1, `one puddle, one slip at ${dt}`)
  assert.ok(wet.legs > 0.9 && wet.back < -0.25 && wet.over > 0.4, 'thrown back, then over its knee')
  assert.ok(wet.slowest < 1.3, 'it loses its run')
  assert.ok(wet.speed > ZOMBIE.sprint * 0.6, 'and gets it back')
  assert.ok(wet.time > dry.time + 0.2 && wet.time < dry.time + 1.3)
}
assert.equal(run(1 / 60, { luck: 0.9 }).slips, 0, 'most of the time it may keep its feet')
assert.equal(run(1 / 60, { mode: 'shamble', until: -2 }).slips, 0, 'a shamble never slips')
assert.equal(run(1 / 60, { wet: z => z > 2.2 ? 1 : 0, until: 3 }).slips, 0, 'nor one already in your face')
assert.equal(run(1 / 60, { wet: () => 1 }).slips, 1, 'a long puddle is still one puddle')

// Shot in the middle of it, it lets go at once without a jump.
{
  const s = makeSlip(), o = { x: 0, z: 0, heading: 0, speed: 3.7, random: () => 0 }
  const on: Footing = { running: true, busy: false, water: 1, leg: -1, distance: 5 }
  assert.ok(slip(s, o, on, 1 / 60))
  assert.equal(s.leg, -1)
  assert.ok(slipPose(s).legs === 0 && slipPose(s).arms === 0, 'it starts from the run')
  for (let i = 0; i < 15; i++) slip(s, o, on, 1 / 60)
  const held = slipPose(s).legs
  slip(s, o, { ...on, running: false }, 1 / 60)
  assert.ok(slipPose(s).legs > 0.95, 'giving up the run does not stand it up')
  slip(s, o, { ...on, busy: true }, 1 / 60)
  assert.ok(held > 0.95 && slipPose(s).legs > 0.7 * held, 'no pop')
  for (let i = 0; i < 24; i++) slip(s, o, { ...on, busy: true }, 1 / 60)
  assert.ok(slipPose(s).legs < 0.02)
  // Reused elsewhere, it starts clean.
  slip(s, Object.assign(o, { z: 6 }), { ...on, water: 0 }, 1 / 60)
  assert.ok(s.age === Infinity && !s.hold)
}
// It finishes where the run is, too.
for (const age of [SLIP.recover - 1e-4, SLIP.recover, 9]) {
  const { legs, arms, pitch, roll, yaw } = slipPose({ ...makeSlip(), age, hold: 1 })
  for (const n of [legs, arms, pitch, roll, yaw]) assert.ok(Math.abs(n) < 1e-3)
}
