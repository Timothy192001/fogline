import assert from 'node:assert/strict'
import { FRIGHT, flinch, frightPose, makeNerves, type Jolt, type Lens, type Threat } from './fright.ts'

/** Yaw 0 looks down -Z and a positive yaw turns left, as in the trial. */
const look = (yaw: number): Lens => ({ x: 0, z: 0, fx: -Math.sin(yaw), fz: -Math.cos(yaw) })
type Step = { yaw: number; threats: Threat<string>[]; alert?: boolean }
function live(seconds: number, dt: number, at: (time: number) => Step, nerves = makeNerves<string>()) {
  const jolts: (Jolt & { time: number })[] = []
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    const { yaw, threats, alert } = at(i * dt)
    const jolt = nerves(dt, look(yaw), threats, alert)
    if (jolt) jolts.push({ ...jolt, time: i * dt })
  }
  return jolts
}
const one = (z: number, x = 0) => [{ id: 'a', x, z }]
/** A half turn that starts after two seconds and takes `seconds`. */
const turn = (time: number, seconds = 0.4) => Math.PI * Math.min(1, Math.max(0, (time - 2) / seconds))

for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.075]) {
  // Turning round to find one at arm's length: a single jump, straight back.
  const [jolt, ...more] = live(12, dt, time => ({ yaw: turn(time), threats: one(1) }))
  assert.ok(jolt && !more.length, `one jump at ${dt}`)
  assert.ok(jolt.time > 2.2 && jolt.time < 2.5)
  assert.equal(jolt.strength, 1)
  assert.ok(jolt.z < -0.999)

  // The same turn onto one that is still well down the hall.
  assert.equal(live(6, dt, time => ({ yaw: turn(time), threats: one(4) })).length, 0)

  // Seen coming all the way in, from the dark at a run or already in the light.
  for (const from of [12, 6]) {
    assert.equal(live(5, dt, time => ({ yaw: 0, threats: one(-Math.max(0.9, from - 4.4 * time)) })).length, 0)
  }
  // A glance away from it is not long enough to forget it.
  assert.equal(live(6, dt, time => ({ yaw: time > 2 && time < 3 ? Math.PI : 0, threats: one(-Math.max(1, 5 - 2 * time)) })).length, 0)
}

// Further off is a smaller fright.
const strengthAt = (z: number) => live(4, 1 / 60, time => ({ yaw: turn(time), threats: one(z) }))[0].strength
assert.ok(strengthAt(1) > strengthAt(1.8) && strengthAt(1.8) > strengthAt(2.5) && strengthAt(2.5) > 0)

// No surprise in something that is already clawing at the wearer's back.
assert.equal(live(6, 1 / 60, time => ({
  yaw: turn(time), threats: one(0.8), alert: Math.round(time * 60) % 57 === 0,
})).length, 0)

// Two at once is one jump, off the nearer. Nobody is caught out twice running.
const both = live(FRIGHT.rest, 1 / 60, time => ({
  yaw: turn(time) + (time > 4.5 ? Math.PI : 0),
  threats: [{ id: 'far', x: 0.2, z: 2 }, { id: 'near', x: -0.2, z: 1.2 }, { id: 'other', x: 0, z: -1 }].slice(0, time > 4 ? 3 : 2),
}))
assert.equal(both.length, 1)
assert.ok(both[0].x > 0, 'away from the nearer one')

// Whoever gets up in a dead one's place is a new fright, once rested.
const nerves = makeNerves<string>()
assert.equal(live(4, 1 / 60, time => ({ yaw: turn(time), threats: one(1) }), nerves).length, 1)
assert.equal(live(6, 1 / 60, () => ({ yaw: Math.PI, threats: [] }), nerves).length, 0)
assert.equal(live(1, 1 / 60, () => ({ yaw: Math.PI, threats: one(1) }), nerves).length, 1)

// A stopped clock changes nothing.
assert.equal(makeNerves<string>()(0, look(0), one(-1)), null)

// Still until the reflex, all the way up once, and back with no step.
assert.equal(flinch(0), 0)
assert.equal(flinch(FRIGHT.delay), 0)
assert.ok(Math.abs(flinch(FRIGHT.delay + FRIGHT.rise) - 1) < 1e-9)
assert.equal(flinch(FRIGHT.delay + FRIGHT.length), 0)
let last = 0
for (let age = 0; age < 1.3; age += 0.001) {
  const now = flinch(age)
  assert.ok(now >= 0 && now <= 1 && Math.abs(now - last) < 0.021, `smooth at ${age}`)
  last = now
}

// Back off it, and tipped away from the side it is on.
const peak = FRIGHT.delay + FRIGHT.rise
const left = frightPose({ strength: 1, x: 0.6, z: 0.8, side: -0.6 }, peak, false)
const right = frightPose({ strength: 1, x: -0.6, z: 0.8, side: 0.6 }, peak, false)
assert.ok(left.x > 0 && left.z > 0 && left.roll < 0 && right.x < 0 && right.roll > 0)
assert.ok(Math.abs(Math.hypot(left.x, left.z) - FRIGHT.back) < 1e-9)
assert.ok(left.pitch > 0 && left.y > 0)
const calm = frightPose({ strength: 1, x: 0.6, z: 0.8, side: -0.6 }, peak, true)
assert.ok(Math.abs(calm.pitch) < 0.006 && Math.abs(calm.roll) < 0.011)
