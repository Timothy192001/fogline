import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import {
  BRASS, SMOKE, advanceCase, advancePuff, blast, chance, eject, handOffDischarge, puffLook, receiveDischarge, wisp,
  type Aim, type Case, type ShotSource, type Vec,
} from './discharge.ts'

// The viewmodel only needs its own sprites and brass without a world pass.
// A hidden grip leaves the world pass to use the smaller pistol instead.
{
  const camera = {}, other = {}
  const grip = { visible: true, parent: camera as object | null }
  const gun = { root: { visible: true, parent: grip } } as unknown as ShotSource
  const shots: ShotSource[] = []
  assert.equal(handOffDischarge(camera, gun), false)
  const release = receiveDischarge(camera, source => shots.push(source))
  assert.equal(handOffDischarge(other, gun), false)
  assert.equal(handOffDischarge(camera, gun), true)
  assert.deepEqual(shots, [gun])
  grip.visible = false
  assert.equal(handOffDischarge(camera, gun), true)
  grip.visible = true
  grip.parent = null
  assert.equal(handOffDischarge(camera, gun), true)
  assert.equal(shots.length, 1)
  release()
  grip.parent = camera
  assert.equal(handOffDischarge(camera, gun), false)
}

const aim: Aim = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }
const port: Vec = [0.1, 1.31, -0.4], still = { x: 0, z: 0 }
const random = chance(5)

/** Seconds to the first knock on the floor. */
function fall(c: Case) {
  for (let t = 1 / 240; t < 3; t += 1 / 240) {
    advanceCase(c, 0, 1 / 240)
    if (c.at[1] <= BRASS.radius + 1e-9) return t
  }
  return Infinity
}

// Every case clears the port to the right and lands when the foley says so.
for (let i = 0; i < 200; i++) {
  const c = eject(port, aim, still, random)
  assert.ok(c.velocity[0] > 1 && c.velocity[1] > 0 && c.velocity[2] > 0)
  const t = fall(c)
  assert.ok(t > BRASS.lands[0] - 0.02 && t < BRASS.lands[1] + 0.02, `landed at ${t}`)
  assert.ok(c.at[0] > 0.7 && c.at[0] < 1.6)
}

// Wherever it is fired, a case comes to rest flat on the floor inside the hall.
for (let i = 0; i < 200; i++) {
  const a = 2 * Math.PI * random()
  const turned: Aim = { right: [Math.cos(a), 0, Math.sin(a)], up: [0, 1, 0], forward: [Math.sin(a), 0, -Math.cos(a)] }
  const from: Vec = [3.2 * (random() - 0.5), 1.31, 4 - 11 * random()]
  const c = eject(from, turned, { x: 3.6 * Math.sin(a), z: -3.6 * Math.cos(a) }, random)
  for (let t = 0; t < 6; t += 1 / 60) {
    advanceCase(c, 0, 1 / 60)
    assert.ok(c.at[1] >= BRASS.radius - 1e-9)
    assert.ok(Math.abs(c.at[0]) < HALL.wall && c.at[2] < HALL.near && c.at[2] > HALL.far)
  }
  assert.ok(c.resting && c.tilt === 0)
  assert.equal(c.at[1], BRASS.radius)
}

// The same path at 30 and 120 Hz.
const slow = eject(port, aim, still, chance(9)), fast = eject(port, aim, still, chance(9))
for (let i = 0; i < 60; i++) advanceCase(slow, 0, 1 / 30)
for (let i = 0; i < 240; i++) advanceCase(fast, 0, 1 / 120)
slow.at.forEach((v, i) => assert.ok(Math.abs(v - fast.at[i]) < 0.02))

// The jet leaves along the barrel and stops within a few steps of the muzzle.
const muzzle: Vec = [0, 1.3, -0.5]
for (const p of blast(muzzle, port, aim, random).slice(0, 4)) {
  assert.ok(p.velocity[2] < -1)
  let last = puffLook(p).radius, peak = 0
  while (advancePuff(p, 1 / 60)) {
    const { radius, opacity } = puffLook(p)
    assert.ok(radius >= last && opacity >= 0 && opacity <= 0.5)
    last = radius
    peak = Math.max(peak, opacity)
  }
  assert.ok(peak > 0.2)
  assert.ok(puffLook(p).opacity < 0.01 || p.age >= p.life)
  const reach = muzzle[2] - p.at[2]
  assert.ok(reach > 0.15 && reach < 1.3, `reached ${reach}`)
}

// Smoke fired into a wall gathers in front of it.
const wall: Vec = [HALL.wall - 0.3, 1.3, 0]
for (const p of blast(wall, wall, { right: [0, 0, 1], up: [0, 1, 0], forward: [1, 0, 0] }, random)) {
  while (advancePuff(p, 1 / 60)) assert.ok(p.at[0] < HALL.wall - 0.2)
}

// Drift does not depend on the frame rate.
const one = wisp(muzzle, 1, chance(3)), many = wisp(muzzle, 1, chance(3))
advancePuff(one, 0.4)
for (let i = 0; i < 40; i++) advancePuff(many, 0.01)
one.at.forEach((v, i) => assert.ok(Math.abs(v - many.at[i]) < 1e-9))
assert.ok(one.at[1] > muzzle[1] + 0.05)
assert.equal(puffLook(wisp(muzzle, 0, random)).opacity, 0)
assert.ok(SMOKE.wispEvery < SMOKE.wisp)

console.log('bodycam trial discharge tests passed')
