import assert from 'node:assert/strict'
import { Patrol } from './partnerBrain.ts'
import { TRUNK, VEST, VestHit, vestStops } from './partnerVest.ts'
import type { Capsule, Vec } from './zombieBrain.ts'

const from: Vec = [0, 1.4, 0], way: Vec = [0, 0, -1]
const body = (z: number, x = 0): Capsule => ({ a: [x, 0.95, z], b: [x, 1.45, z], radius: 0.18, part: 'torso' })

// Whoever the round meets first takes it.
{
  const mate = [body(-2)]
  assert.ok(Math.abs(vestStops(from, way, mate, () => [body(-4)])! - 1.82) < 0.01)
  assert.equal(vestStops(from, way, mate, () => [body(-1)]), null, 'a nearer zombie is still hit')
  assert.equal(vestStops(from, way, [body(-2, 0.3)], () => [body(-4)]), null, 'a round past the shoulder carries on')
  assert.equal(vestStops([0, 1.4, -3], way, mate, () => []), null, 'nothing behind the muzzle')
  // The usual miss never pays for posing the zombies.
  vestStops(from, way, [body(-2, 1.2)], () => { throw new Error('zombies were measured') })
  assert.ok(!TRUNK.some(([bone]) => /arm|hand/.test(bone)), 'the torch arm soaks up no rounds')
}

const run = (vest: VestHit, seconds: number, hz: number, shooter = 0) => {
  let most = 0
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    vest.update(1 / hz, shooter)
    most = Math.max(most, vest.jolt)
  }
  return most
}

// One fold, the same depth at any frame rate, and gone again within the second.
for (const hz of [20, 60, 144]) {
  const vest = new VestHit()
  vest.hit(0, -1, 0)
  assert.equal(vest.jolt, 0, 'no pop on the frame of the shot')
  const most = run(vest, 1, hz)
  assert.ok(most > 0.93 && most < 1.001, `${hz} Hz peaked at ${most}`)
  assert.ok(vest.jolt < 0.01)
}
{
  const at = (hz: number) => { const v = new VestHit(); v.hit(0, -1, 0); run(v, 0.3, hz); return v.jolt }
  assert.ok(Math.abs(at(20) - at(120)) < 1e-9)
}

// A whole magazine as fast as it will fire never folds them in half.
{
  const vest = new VestHit()
  let most = 0
  for (let i = 0; i < 12; i++) {
    vest.hit(0, -1, 0)
    most = Math.max(most, run(vest, 0.15, 60))
  }
  assert.ok(most < 1.25, `rapid fire reached ${most}`)
  assert.ok(run(vest, 1.2, 60) >= 0 && vest.jolt < 0.01)
}

// Thrown along the shot. An axis times up is the way the head goes.
{
  const vest = new VestHit()
  for (const [dx, dz] of [[0, -3], [0.6, 0.8], [-1, 0]]) {
    vest.hit(dx, dz, 0)
    const flat = Math.hypot(dx, dz)
    assert.ok(Math.abs(-vest.z - dx / flat) < 1e-9 && Math.abs(vest.x - dz / flat) < 1e-9)
  }
  // Struck on the shooter's right, that shoulder goes away from them.
  vest.hit(0, -1, 0.08)
  assert.ok(vest.spin > 0 && vest.spin < 1)
  vest.hit(0, -1, -9)
  assert.equal(vest.spin, -1)
}

// They look round for the shooter by the short way, then back to work.
{
  const vest = new VestHit()
  run(vest, 1, 60, 2)
  assert.equal(vest.glance, 0, 'nobody looks round unprompted')
  vest.hit(0, -1, 0)
  run(vest, 0.8, 60, 2 * Math.PI - 2.9)
  assert.ok(Math.abs(vest.glance + VEST.glance) < 0.02, `${vest.glance}`)
  run(vest, 2, 60, -2.9)
  assert.ok(Math.abs(vest.glance) < 0.01)
  // Straight behind, the angle flips sign as either of them shifts.
  vest.hit(0, -1, 0)
  run(vest, 0.3, 60, 3.1)
  run(vest, 0.4, 60, -3.1)
  assert.ok(vest.glance > 0.9, 'the head never whips from one shoulder to the other')
}

// It cuts through routine chatter, but not once per round.
{
  const patrol = new Patrol()
  const first = patrol.shot(10)
  assert.ok(first && first.live && /fire/i.test(first.text))
  assert.equal(patrol.shot(10.15), undefined)
  const next = patrol.shot(13.5)
  assert.ok(next && next.text !== first?.text)
}

console.log('bodycam partner vest: ok')
