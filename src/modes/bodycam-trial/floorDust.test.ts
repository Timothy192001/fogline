import assert from 'node:assert/strict'
import { HALL, generator } from './asylum.ts'
import {
  FALLING, FLOOR_DUST, driftDust, dustBudget, dustLook, land, makeFoot, makeLander, plant, scuffDust, slapDust, slapStrength,
} from './floorDust.ts'

// A body part dropped a metre lands once, at close to the speed it really hit
// at, whatever the frame rate and wherever the floor falls within a frame.
const contact = 0.15
for (const hz of [15, 30, 60, 144]) {
  const o = makeLander(1.15, contact), hits: number[] = []
  for (let i = 1; i <= 2 * hz; i++) {
    const speed = land(o, Math.max(0.12, 1.15 - 4.9 * (i / hz) ** 2), contact, 1 / hz)
    if (speed) hits.push(speed)
  }
  assert.equal(hits.length, 1, `${hz} Hz`)
  assert.ok(hits[0] > 3.2 && hits[0] < 4.5, `${hz} Hz landed at ${hits[0]}`)
}

// Resting on the floor and trembling there raises nothing. Lifted clear and
// dropped, it lands again.
const resting = makeLander(0.1, contact)
for (let i = 0; i < 100; i++) assert.equal(land(resting, 0.14 + 0.03 * Math.sin(i), contact, 1 / 60), 0)
land(resting, 0.5, contact, 1 / 60)
assert.ok(land(resting, 0.1, contact, 1 / 60) > 0)
assert.equal(land(makeLander(1, contact), 0, contact, 0), 0) // a paused frame

assert.equal(slapStrength(0.3), 0)
assert.equal(slapStrength(9), 1)
assert.ok(slapStrength(1.2) > 0 && slapStrength(1.2) < slapStrength(2))

// One scuff per stride at every frame rate, and none from shuffling.
for (const hz of [20, 30, 60, 144]) {
  const count = (lift: number) => {
    const foot = makeFoot(0.1)
    let steps = 0
    // Four strides of 0.6 s: planted for half of each, then swung through.
    for (let i = 1; i <= 2.4 * hz + 1; i++) {
      if (plant(foot, 0.1 + lift * Math.max(0, Math.sin(2 * Math.PI * i / hz / 0.6)))) steps++
    }
    return steps
  }
  assert.equal(count(0.35), 4, `${hz} Hz`)
  assert.equal(count(0.05), 0)
}

// A slap goes out all round and stays low. A soft one raises less, and
// something set down gently raises nothing.
const hard = slapDust(0, 0, 0, 1, 1, generator(5)), soft = slapDust(0, 0, 0, 0.2, 1, generator(5))
assert.ok(hard.length > soft.length && soft.length > 0)
assert.equal(slapDust(0, 0, 0, 0, 1, generator(5)).length, 0)
for (const quadrant of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
  assert.ok(hard.some(p => p.vx * quadrant[0] > 0 && p.vz * quadrant[1] > 0))
}
for (const p of hard) {
  let last = dustLook(p).radius, top = 0
  while (driftDust(p, 0, 1 / 60)) {
    const { radius, opacity } = dustLook(p)
    assert.ok(radius >= last && radius < 0.7 && opacity >= 0 && opacity <= FLOOR_DUST.haze)
    last = radius
    top = Math.max(top, p.y)
  }
  assert.ok(top < 0.75 && Math.hypot(p.x, p.z) < 1.2, `rose to ${top}`)
  assert.equal(dustLook(p).opacity, 0)
}

// Shoes kick it back the way they came. A shamble leaves the floor alone.
assert.equal(scuffDust(0, 0, 0, 0, 0.9, 1, generator(1)).length, 0)
const scuffs = scuffDust(0, 0, 0, 0, 3.7, 1, generator(1))
assert.ok(scuffs.length > 0 && scuffs.every(p => p.vz < 0 && p.vy > 0))

// Never through a wall or under the floor, and the same drift at any rate.
for (const p of slapDust(HALL.wall - 0.2, 0, 0, 1, 1, generator(8))) {
  while (driftDust(p, 0, 1 / 30)) assert.ok(Math.abs(p.x) < HALL.wall && p.y > 0)
}
const [one] = slapDust(0, 0, 0, 1, 1, generator(3)), [many] = slapDust(0, 0, 0, 1, 1, generator(3))
driftDust(one, 0, 0.3)
for (let i = 0; i < 30; i++) driftDust(many, 0, 0.01)
for (const k of ['x', 'y', 'z'] as const) assert.ok(Math.abs(one[k] - many[k]) < 1e-9)

// A whole body coming down at once fits in the pool, on every quality.
for (const quality of ['low', 'auto', 'high']) {
  const { puffs, share } = dustBudget(quality)
  const all = FALLING.reduce((sum, [, , part]) => sum + slapDust(0, 0, 0, 1, share * part, generator(2)).length, 0)
  assert.ok(all <= puffs, `${quality}: ${all} of ${puffs}`)
}
assert.ok(dustBudget('low').puffs < dustBudget('auto').puffs)

console.log('bodycam trial floor dust tests passed')
