import assert from 'node:assert/strict'
import { DEAD_ARM, dropArm, swingArm, type DeadArm, type Hanger } from './deadArm.ts'
import { ZOMBIE, advance, armOf, firstHit, makeZombie, place, strike, type Capsule, type Viewer } from './zombieBrain.ts'

// Facing +Z, so its right is -X.
const UPPER = 0.28, FORE = 0.26
type P = [number, number, number]
const hang = (z = 0, arm: 1 | -1 = 1): Hanger =>
  ({ shoulder: [-0.19 * arm, 1.42, z], right: [-1, 0, 0], hips: [0, 0.95, z], chest: [0, 1.32, z] })
const raised = (arm: 1 | -1 = 1): DeadArm => {
  const x = -0.19 * arm
  return dropArm([x, 1.42, 0], [x, 1.42, UPPER], [x, 1.42, UPPER + FORE], [0, 0, -1])
}
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) for (const side of [1, -1] as const) {
  // Knocked back from a reach, it falls and comes to rest at its side.
  const arm = raised(side)
  let still = 0
  for (let t = 0; t < 4; t += dt) {
    swingArm(arm, hang(0, side), dt)
    assert.ok(Math.abs(gap(arm.shoulder, arm.elbow) - UPPER) < 1e-3 && Math.abs(gap(arm.elbow, arm.wrist) - FORE) < 1e-3)
    // The elbow may only fold forward. Front of the arm is right × upper.
    const y = arm.elbow[1] - arm.shoulder[1], z = arm.elbow[2] - arm.shoulder[2], size = Math.hypot(y, z)
    const fold = ((arm.wrist[1] - arm.elbow[1]) * z - (arm.wrist[2] - arm.elbow[2]) * y) / size
    if (size > 0.2 * UPPER) assert.ok(fold > -0.02, `bent back ${fold} at ${t}`)
    if (t > 0.6) assert.ok(arm.wrist[1] < 1.1, 'nothing holds it up')
    still = Math.hypot(...arm.vw)
  }
  assert.ok(arm.wrist[1] < 0.93 && arm.elbow[1] < 1.17, `hangs, ${arm.wrist}`)
  assert.ok(arm.wrist[0] * -side > 0.15, 'outside the hip')
  assert.ok(still < 0.12, `settles, ${still}`)

  // A run leaves it trailing, and stopping short throws it ahead.
  let at = 0
  for (let t = 0; t < 0.25; t += dt) swingArm(arm, hang(at += 3.7 * dt, side), dt)
  assert.ok(arm.wrist[2] < at - 0.05, 'left behind')
  let most = -1, high = -9
  for (let t = 0; t < 1.5; t += dt) swingArm(arm, hang(at += 3.7 * dt, side), dt)
  for (let t = 0; t < 0.5; t += dt) {
    swingArm(arm, hang(at, side), dt)
    most = Math.max(most, arm.wrist[2] - at)
    high = Math.max(high, arm.wrist[1])
  }
  assert.ok(most > 0.2, `swings on ${most}`)
  assert.ok(high < 1.42, `never over the shoulder, ${high}`)
  const frozen = structuredClone(arm)
  swingArm(arm, hang(at, side), 0)
  assert.deepEqual(arm, frozen)
}

// Only the bones of an arm count, and the hit reports the one in front.
assert.deepEqual(['upperarm_r', 'lowerarm_l', 'thigh_r', 'neck_01', undefined].map(armOf), [1, -1, 0, 0, 0])
const fore: Capsule = { a: [-0.3, 1.65, -3], b: [0.3, 1.65, -3], radius: 0.055, part: 'limb', bone: 'lowerarm_l' }
const head: Capsule = { a: [0, 1.6, -4] as P, b: [0, 1.75, -4] as P, radius: 0.13, part: 'head', bone: 'neck_01' }
assert.equal(firstHit([0, 1.65, 0], [0, 0, -1], [head, fore])?.bone, 'lowerarm_l')

// A shot arm never swipes again, the good one takes longer, and it keeps attacking.
const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const blows = (lame: 0 | 1 | -1) => {
  const o = makeZombie(11)
  place(o, 0, -1.1, 0, 'shamble')
  if (lame) assert.equal(strike(o, 'limb', 0, 0, lame), false)
  const arms: number[] = []
  for (let t = 0; t < 40; t += 1 / 60) if (advance(o, viewer, [], 1 / 60)) arms.push(o.arm)
  return arms
}
const both = blows(0)
assert.ok(both.includes(1) && both.includes(-1))
for (const lame of [1, -1] as const) {
  const one = blows(lame)
  assert.ok(one.length && one.every(arm => arm === -lame))
  assert.ok(Math.abs(both.length / one.length - DEAD_ARM.slower) < 0.15, `${both.length} and ${one.length}`)
}

// It keeps its other arm however often that is hit. Damage is as before, and a
// new body starts whole.
const o = makeZombie(9)
place(o, 0, -5, 0, 'shamble')
strike(o, 'torso', 0, -1)
assert.equal(o.lame, 0)
for (const arm of [1, -1, -1] as const) assert.equal(strike(o, 'limb', 0, -1, arm), false)
assert.equal(o.lame, 1)
assert.equal(o.health, ZOMBIE.health - 2.5)
place(o, 0, -5, 0, 'shamble')
assert.equal(o.lame, 0)
console.log('dead arm: ok')
