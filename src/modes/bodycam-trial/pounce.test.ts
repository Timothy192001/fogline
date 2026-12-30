import assert from 'node:assert/strict'
import { DOWN, FLOOR, WEARER } from './down.ts'
import { POUNCE, kneel, pounceWeight, pouncer } from './pounce.ts'
import { ZOMBIE, advance, makeZombie, place, type Zombie } from './zombieBrain.ts'

const at = (mode: string, x: number, z: number) => ({ mode, x, z })
const lens = { x: 0, z: 0 }

// The nearest one with its hands on the wearer goes down after them, and only it.
{
  const near = at('claw', 0.7, 0), far = at('claw', -0.9, 0), nearer = at('shamble', 0.2, 0)
  const all = [far, nearer, near]
  assert.equal(pouncer(all, lens, false), undefined)
  assert.equal(pouncer(all, lens, true), near)
  assert.equal(pouncer([nearer], lens, true), undefined)
  // Another pushing in closer does not trade places with it.
  far.x = -0.5
  assert.equal(pouncer(all, lens, true, near), near)
  near.mode = 'dead'
  assert.equal(pouncer(all, lens, true, near), far)
  assert.equal(pouncer(all, lens, false, far), undefined)
}

// The same drop whatever the frame rate, well over before the picture cuts out,
// and back on its feet exactly.
for (const fps of [13, 30, 60, 144]) {
  let k = 0
  for (let i = 0; i < fps; i++) k = pounceWeight(k, true, 1 / fps)
  assert.ok(Math.abs(k - (1 - Math.exp(-POUNCE.drops))) < 1e-9)
  for (let i = 0; i < 2 * fps; i++) k = pounceWeight(k, false, 1 / fps)
  assert.equal(k, 0)
}
assert.equal(pounceWeight(0.4, true, 0), 0.4)

// Knees on the floor from the resting height, straight legs from standing.
for (const thigh of [0.38, 0.42, 0.47]) {
  const { forward, down } = kneel(POUNCE.hips, thigh)
  assert.ok(Math.abs(Math.hypot(forward, down) - 1) < 1e-9 && forward >= 0)
  assert.ok(Math.abs(POUNCE.hips - down * thigh - POUNCE.knee) < 0.02)
  assert.deepEqual(kneel(0.95, thigh), { forward: 0, down: 1 })
}

// The mind that did it closes the step to the fallen camera and stays on it.
for (const fps of [13, 60, 144]) {
  for (let seed = 1; seed <= 25; seed++) {
    const o: Zombie = makeZombie(seed)
    place(o, 0, -ZOMBIE.hold, 0, 'shamble')
    const standing = { x: 0, z: 0, fx: 0, fz: -1 }, lying = { ...standing, z: FLOOR.thrown }
    for (let t = 0; t < WEARER.lasts; t += 1 / fps) advance(o, standing, [o], 1 / fps)
    assert.equal(o.mode, 'claw')
    let clawing = 0, steps = 0
    for (let t = 0; t < DOWN.cut; t += 1 / fps) {
      advance(o, lying, [o], 1 / fps)
      if (t < 1.3) continue
      steps++
      if (pouncer([o], lying, true)) clawing++
      assert.ok(Math.hypot(o.x - lying.x, o.z - lying.z) < ZOMBIE.reach + 0.05, `seed ${seed} at ${fps} fps hangs back`)
    }
    assert.equal(clawing, steps, `seed ${seed} at ${fps} fps gets up again`)
  }
}
console.log('bodycam pounce tests passed')
