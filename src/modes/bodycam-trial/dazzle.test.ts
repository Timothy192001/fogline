import assert from 'node:assert/strict'
import { DAZZLE, advanceShield, dazzled, lowered, shieldPose, type Lamp, type Shield } from './dazzle.ts'

const lamp: Lamp = { at: { x: 0, y: 1.2, z: 0 }, way: { x: 0, y: 0, z: -1 }, on: true }
const face = (x: number, z: number) => ({ x, y: 1.45, z })

// Only a face in the bright part of the beam, near enough, and looking into it.
assert.ok(dazzled(face(0, -4), 0, 1, lamp))
assert.ok(!dazzled(face(0, -4), 0, -1, lamp), 'back turned')
assert.ok(!dazzled(face(0, -4), 1, 0, lamp), 'side on')
assert.ok(!dazzled(face(1.5, -4), 0, 1, lamp), 'beside the beam')
assert.ok(!dazzled(face(0, 4), 0, -1, lamp), 'behind the lamp')
assert.ok(!dazzled(face(0, -DAZZLE.range - 0.1), 0, 1, lamp), 'too far')
assert.ok(!dazzled(face(0, -4), 0, 1, { ...lamp, on: false }), 'switched off')
assert.ok(!dazzled({ ...lamp.at }, 0, 1, lamp), 'at the lamp itself')

function run(s: Shield, seconds: number, lit: boolean, free = true, dt = 1 / 60, random = () => 0.5) {
  for (let t = 0; t < seconds - 1e-9; t += dt) advanceShield(s, lit, free, dt, random)
  return s
}

// A sweep of the beam is not enough. Holding it there is, at any frame rate.
assert.equal(run(lowered(), 0.1, true).weight, 0)
assert.ok(!run(run(run(lowered(), 0.1, true), 0.1, false), 0.1, true).up, 'glimpses do not add up')
for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.075]) {
  const s = run(lowered(), 0.7, true, true, dt)
  assert.ok(s.up && s.weight > 0.97, `up at ${dt}`)
}

// It gets used to the light, lowers the arm all the way, and is not startled again at once.
for (const roll of [0, 0.5, 0.999]) {
  const s = lowered(), random = () => roll
  let raised = 0, times = 0
  for (let t = 0, was = false; t < 60; t += 1 / 60) {
    advanceShield(s, true, true, 1 / 60, random)
    if (s.up && !was) times++
    was = s.up
    raised += s.weight / 60
    assert.ok(s.weight >= 0 && s.weight <= 1)
  }
  assert.ok(times >= 7 && times <= 18, `${times} times a minute`)
  assert.ok(raised < 20, 'the face is mostly bare')
  assert.equal(s.arm, roll < 0.5 ? -1 : 1)
}
assert.equal(run(run(lowered(), 0.7, true), 3, false).weight, 0)

// Losing the light brings it down sooner than staring into it.
const kept = run(run(lowered(), 0.4, true), 0.5, true), lost = run(run(lowered(), 0.4, true), 0.5, false)
assert.ok(kept.up && !lost.up)

// A charge, a claw or a death needs the arm now, and none can start it.
const busy = run(run(lowered(), 0.7, true), 0.25, true, false)
assert.ok(!busy.up && busy.weight < 0.05)
assert.equal(run(lowered(), 5, true, false).weight, 0)

// It never swaps arms halfway down.
{
  const s = run(lowered(), 0.7, true, true, 1 / 60, () => 0)
  Object.assign(s, { up: false, left: 0, lit: 0, weight: 0.5 })
  const { arm } = s
  for (let i = 0; !s.up; i++) { assert.ok(i < 60); s.weight = 0.5; advanceShield(s, true, true, 1 / 60, () => 0.99) }
  assert.equal(s.arm, arm)
}

// A paused frame changes nothing.
{
  const s = run(lowered(), 0.4, true), before = { ...s }
  advanceShield(s, true, true, 0, () => { throw new Error('rolled') })
  assert.deepEqual(s, before)
}

// The hand trembles in front of the eyes, clear of the nose, and never wanders off them.
for (let time = 0; time < 20; time += 0.01) for (const arm of [1, -1] as const) {
  const { hand, turn, duck } = shieldPose({ ...lowered(), time, arm })
  assert.ok(hand.lamp > 0.12 && Math.abs(hand.out) < 0.06 && Math.abs(hand.up) < 0.06)
  assert.ok(turn > 0.2 && turn < 0.4 && duck > 0 && duck < 0.3)
}

console.log('bodycam trial dazzle tests passed')
