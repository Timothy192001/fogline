import assert from 'node:assert/strict'
import { DUCK, PartnerDuck } from './partnerDuck.ts'

const eye = { x: 0, y: 1.46, z: 0 }, ahead = { x: 0, y: 0, z: -1 }
const mate = { x: 0.1, z: -2 }
const zombie = (x: number, z: number) => ({ alive: true, root: { visible: true, position: { x, z } } })

function run(duck: PartnerDuck, hz: number, seconds: number, way = ahead, threats: ReturnType<typeof zombie>[] = [],
  at = mate, hold = false) {
  const calls: string[] = []
  let most = 0
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    const call = duck.update(1 / hz, eye, way, at, 0, threats, hold)
    if (call) calls.push(call)
    assert.ok(duck.amount >= 0 && duck.amount <= 1 && Number.isFinite(duck.amount))
    most = Math.max(most, duck.amount)
  }
  return { calls, most }
}

for (const hz of [15, 30, 60, 120]) {
  // Something to shoot beyond them: down within a third of a second, once,
  // and they stay there for as long as the lane is needed.
  const duck = new PartnerDuck(), beyond = zombie(0.2, -5)
  assert.deepEqual(run(duck, hz, 0.4, ahead, [beyond]).calls, ['under'])
  assert.ok(duck.amount > 0.85, `${hz} Hz: ${duck.amount}`)
  assert.deepEqual(run(duck, hz, 4, ahead, [beyond]).calls, [])
  assert.ok(duck.amount > 0.99)
  // It dies in the same lane. No second call for the empty hall, and up they get.
  beyond.alive = false
  assert.deepEqual(run(duck, hz, 4, ahead, [beyond]).calls, [])
  assert.equal(duck.amount, 0)

  // Looking round at them is not a threat, until it lingers. Then one dip, not a pose.
  const calm = new PartnerDuck()
  assert.deepEqual(run(calm, hz, 0.35), { calls: [], most: 0 })
  assert.deepEqual(run(calm, hz, 0.8).calls, ['muzzle'])
  assert.ok(calm.amount > 0.9)
  assert.deepEqual(run(calm, hz, 6).calls, [])
  assert.equal(calm.amount, 0)
  // A flick off and back is the same stare. A real break resets it.
  const away = { x: 1, y: 0, z: 0 }
  run(calm, hz, 0.5, away)
  assert.deepEqual(run(calm, hz, 2).calls, [])
  run(calm, hz, 1.2, away)
  assert.deepEqual(run(calm, hz, 2).calls, ['muzzle'])
}

// Nothing to duck from: a zombie in front of them or off the line, one that
// is dead or hidden, a clear shoulder, a line overhead or at their boots.
{
  const near = zombie(0, -1.2), wide = zombie(1.4, -5), dead = zombie(0, -5), hidden = zombie(0, -5)
  dead.alive = hidden.root.visible = false
  assert.equal(run(new PartnerDuck(), 60, 0.4, ahead, [near, wide, dead, hidden]).most, 0)
  const live = [zombie(0, -5)]
  assert.equal(run(new PartnerDuck(), 60, 3, ahead, live, { x: 0.8, z: -2 }).most, 0)
  assert.equal(run(new PartnerDuck(), 60, 3, ahead, live, { x: 0, z: 2 }).most, 0, 'behind the wearer')
  for (const y of [0.45, -0.5]) assert.equal(run(new PartnerDuck(), 60, 3, { x: 0, y, z: -1 }, live).most, 0)
  assert.equal(run(new PartnerDuck(), 60, 3, { x: 0, y: -1, z: 0 }, live).most, 0)
  assert.equal(run(new PartnerDuck(), 60, 3, ahead, live, mate, true).most, 0, 'the wearer is on the floor')
}

// Walk bob rocks the lens across the edge of the lane. They stay down through it.
{
  const duck = new PartnerDuck(), live = [zombie(0, -5)]
  run(duck, 60, 0.5, ahead, live)
  let calls = 0
  for (let i = 0; i < 300; i++) {
    const x = (DUCK.enter + 0.08 * Math.sin(i / 5)) / 2
    if (duck.update(1 / 60, eye, ahead, { x: 2 * x, z: -2 }, 0, live)) calls++
    assert.ok(duck.amount > 0.8)
  }
  assert.equal(calls, 0)
}

// A paused frame moves nothing.
{
  const duck = new PartnerDuck()
  assert.equal(duck.update(0, eye, ahead, mate, 0, [zombie(0, -5)]), undefined)
  assert.equal(duck.amount, 0)
}
