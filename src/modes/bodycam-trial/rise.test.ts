import assert from 'node:assert/strict'
import { RISE, footing, lieFor, limpness, lying, type Vec } from './rise.ts'
import { HALL, ZOMBIE, advance, getUp, makeZombie, place, strike, type Part, type Viewer } from './zombieBrain.ts'

// A head shot is final. Body shots leave about half able to get up, after
// long enough to be believed and before the body can be used again.
{
  const { random } = makeZombie(4)
  for (let i = 0; i < 200; i++) assert.equal(lieFor('head', random), Infinity)
  const waits = Array.from({ length: 4000 }, (_, i) => lieFor(i % 2 ? 'torso' : 'limb', random))
  const rising = waits.filter(Number.isFinite)
  assert.ok(Math.abs(rising.length / waits.length - RISE.chance) < 0.03)
  assert.ok(rising.every(t => t >= RISE.after[0] && t <= RISE.after[1]))
  assert.ok(RISE.after[1] < RISE.late && RISE.late < ZOMBIE.corpse)
}

// Which way up a body is, and that it stands over its own feet. Turn the same
// two bodies right round, since they fall at every angle.
for (let turn = -3; turn <= 3; turn += 0.5) {
  const at = ([x, y, z]: Vec): Vec =>
    [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)]
  // Head toward -Z. On its back its left hand is toward +X.
  const back = lying(at([0, 0.1, 0]), at([0, 0.1, -0.5]), at([0.2, 0.1, -0.4]), at([-0.2, 0.1, -0.4]))
  const front = lying(at([0, 0.1, 0]), at([0, 0.1, -0.5]), at([-0.2, 0.1, -0.4]), at([0.2, 0.1, -0.4]))
  assert.ok(Math.abs(back.up - 1) < 1e-9 && Math.abs(front.up + 1) < 1e-9)
  assert.ok(Math.abs(Math.sin(back.heading - turn)) < 1e-9 && Math.cos(back.heading - turn) > 0)
}
assert.ok(Number.isFinite(lying([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]).up))

// The clip's hips start on the body's. One against a wall may shuffle clear,
// one jammed too far into it may not.
{
  const heading = 0.7, spot = footing([0.4, 0.1, -3], heading, 0.23)!
  assert.ok(Math.abs(spot.x - Math.sin(heading) * 0.23 - 0.4) < 1e-9)
  assert.ok(Math.abs(spot.z - Math.cos(heading) * 0.23 + 3) < 1e-9)
  assert.equal(footing([HALL.x + 0.2, 0.1, -3], 0, 0.23)!.x, HALL.x)
  assert.equal(footing([HALL.x + 0.4, 0.1, -3], 0, 0.23), null)
}

// Starts exactly as it fell and lets go of that pose for good.
assert.equal(limpness(0), 1)
assert.equal(limpness(RISE.settle), 0)
assert.equal(limpness(9), 0)
for (let t = 0; t < RISE.settle; t += 0.01) assert.ok(limpness(t + 0.01) < limpness(t))

// It holds its ground while it gets up, then charges. Anything stops it.
const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const o = makeZombie(6)
  place(o, 0, -4, 0, 'shamble')
  assert.ok(strike(o, 'head', 0, -1))
  getUp(o, 0.3, -4, 0.4, 1.2)
  for (let t = 0; t < 1.2 - dt; t += dt) {
    assert.equal(advance(o, viewer, [], dt), false)
    if (o.mode !== 'rise') break
    assert.deepEqual([o.x, o.z, o.heading], [0.3, -4, 0.4])
  }
  for (let i = 0; i < 3; i++) advance(o, viewer, [], dt)
  assert.equal(o.mode, 'sprint')
  for (let t = 0; t < 4 && o.mode !== 'claw'; t += dt) advance(o, viewer, [], dt)
  assert.equal(o.mode, 'claw')
}
for (const part of ['head', 'torso', 'limb'] as Part[]) {
  const o = makeZombie(6)
  getUp(o, 0, -4, 0, 1.2)
  advance(o, viewer, [], 0.5)
  assert.equal(strike(o, part, 0, -1), true, part)
}
console.log('bodycam rise: ok')
