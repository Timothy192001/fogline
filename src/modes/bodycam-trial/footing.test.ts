import assert from 'node:assert/strict'
import { FOOTING, footingPose, startFooting, tread } from './footing.ts'
import type { Lying } from './stumble.ts'

// A body across the hall at z = -3.
const body: Lying[] = [{ ax: -0.9, az: -3, bx: 0.9, bz: -3, radius: 0.24 }]

/** Hold a key down the hall from z = 0 to -6, with the host's own easing. */
function cross(bodies: Lying[], pace: number, yaw: number, dt: number) {
  const wearer = { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw }
  const f = startFooting(0, 0)
  let trips = 0, time = 0, stride = 0, top = 0, slowest = Infinity, low = 0, high = 0, step = 0, last = 0
  for (; time < 12 && wearer.position.z > -6; time += dt) {
    wearer.velocity.z += (-pace - wearer.velocity.z) * (1 - Math.exp(-13 * dt))
    wearer.position.z += wearer.velocity.z * dt
    const speed = Math.abs(wearer.velocity.z)
    stride += speed * dt
    if (tread(f, wearer, bodies, dt)) trips++
    const pose = footingPose(f, stride, speed, false)
    for (const n of Object.values(pose)) assert.ok(Number.isFinite(n))
    if (wearer.position.z < -2 && wearer.position.z > -4) slowest = Math.min(slowest, speed)
    top = Math.max(top, f.height)
    low = Math.min(low, pose.pitch)
    high = Math.max(high, pose.pitch)
    step = Math.max(step, Math.abs(pose.up - last))
    last = pose.up
  }
  return { trips, time, top, slowest, low, high, step, end: footingPose(f, stride, 1, false), z: wearer.position.z }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  for (const [pace, yaw] of [[1.85, 0], [3.6, 0], [1.85, Math.PI]]) {
    const clear = cross([], pace, yaw, dt)
    assert.ok(clear.trips === 0 && clear.top === 0 && clear.step === 0 && clear.low === 0, 'a clear floor changes nothing')
  }
  const free = cross([], 1.85, 0, dt), walk = cross(body, 1.85, 0, dt)
  assert.equal(walk.trips, 0, 'a walk forwards sees the body and steps over')
  assert.ok(walk.top > 0.6 && walk.top < 1.05, `the chest climbs it at ${dt}: ${walk.top}`)
  assert.ok(walk.slowest < 1.5 && walk.slowest > 0.6, `slower, but never stuck: ${walk.slowest}`)
  assert.ok(walk.time > free.time + 0.1 && walk.time < free.time + 1)
  assert.ok(walk.step < 1.2 * dt, 'the height never pops')
  assert.ok(Math.abs(walk.end.up) < 1e-3, 'and it comes back down')

  const run = cross(body, 3.6, 0, dt)
  assert.equal(run.trips, 1, 'one body, one trip')
  assert.ok(run.low < -0.12 && run.low > -0.25, `a run pitches at the floor: ${run.low}`)
  // The host's legs pull again before each slow frame is drawn, so less is lost.
  assert.ok(run.slowest < (dt > 1 / 30 ? 2.8 : 2.1), `and breaks stride at ${dt}: ${run.slowest}`)

  const back = cross(body, 1.85, Math.PI, dt)
  assert.equal(back.trips, 1, 'backing away at a walk catches a heel')
  assert.ok(back.high > 0.05 && back.high < 0.2, `and tips the view up: ${back.high}`)
}

// A body dropping across the boots of someone standing still, then cleared.
{
  const f = startFooting(0, -3), wearer = { position: { x: 0, z: -3 }, velocity: { x: 0, z: 0 }, yaw: 0 }
  for (let i = 0; i < 120; i++) assert.equal(tread(f, wearer, body, 1 / 60), false)
  assert.deepEqual(footingPose(f, 1.3, 0, false).up, 0)
  // Setting off from on top of it is not a trip either.
  wearer.velocity.z = 1.8
  wearer.position.z += 0.03
  assert.equal(tread(f, wearer, body, 1 / 60), false)
}

// Pulled down the hall by the partner: nothing carries over.
{
  const f = startFooting(0, -3), wearer = { position: { x: 0, z: 4 }, velocity: { x: 0, z: 0 }, yaw: 0 }
  Object.assign(f, { under: 1, height: 1, age: 0.1, force: 1 })
  tread(f, wearer, body, 1 / 60)
  assert.ok(f.height === 0 && f.age > FOOTING.recover)
  assert.equal(tread(f, wearer, body, 0), false, 'a paused frame is harmless')
}

// Reduced motion keeps the slowing and loses most of the movement.
{
  const f = { ...startFooting(0, 0), height: 1, age: 0.15, force: 1 }
  const full = footingPose(f, 0.6, 1.5, false), calm = footingPose(f, 0.6, 1.5, true)
  for (const k of ['up', 'pitch', 'roll'] as const) assert.ok(Math.abs(calm[k]) <= 0.17 * Math.abs(full[k]))
}
console.log('bodycam footing ok')
