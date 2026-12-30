import assert from 'node:assert/strict'
import { swipeNoise, swipePass, swipeRate } from './swipeFoley.ts'
import { advance, makeZombie, place, strike, ZOMBIE } from './zombieBrain.ts'

const viewer = { x: 0, y: 1.46, z: 0, fx: 0, fz: -1 }
function attacker() {
  const o = makeZombie(17)
  place(o, 0, -ZOMBIE.hold, 0, 'shamble')
  advance(o, viewer, [], 1 / 60)
  assert.equal(o.mode, 'claw')
  return o
}

// One audible pass per stroke, alternating across the lens. The swell
// peaks within a frame of the hit even if we step past the windup.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const o = attacker()
  let passes = 0, hits = 0
  for (let i = 0; i < 12 / dt; i++) {
    const previous = o.swipe
    if (advance(o, viewer, [], dt)) hits++
    const pass = swipePass(o, previous, viewer)
    if (pass) {
      assert.equal(passes, hits)
      passes++
      assert.ok(pass.from.x * o.arm < 0 && pass.to.x * o.arm > 0)
      assert.ok(pass.from.y > viewer.y && pass.to.y < viewer.y)
      assert.ok(pass.from.z < 0 && pass.to.z < 0)
      assert.ok(Math.abs(pass.seconds / 2 - (ZOMBIE.lands - o.swipe) * o.swipeTime) < dt)
      assert.ok(Math.abs(0.28 / swipeRate(pass) - pass.seconds) < 1e-6)
    }
    assert.ok(hits <= passes && passes <= hits + 1)
  }
  assert.ok(hits >= 9)
}

// Backing away leaves a quieter pass near the attacker without a hit.
// A stagger during windup cancels the motion altogether.
{
  const o = attacker()
  o.swipe = 0.31
  const back = { ...viewer, z: 0.65 }
  assert.equal(advance(o, back, [], 0.05), false)
  const miss = swipePass(o, 0.31, back)!
  const close = swipePass(o, 0.31, viewer)!
  assert.ok(miss.volume < close.volume / 2)
  assert.ok(back.z - miss.from.z > 0.5)
  for (let i = 0; i < 6; i++) assert.equal(advance(o, back, [], 0.05), false)
  o.swipe = 0.34
  strike(o, 'torso', 0, -1)
  assert.equal(swipePass(o, 0.31, back), null)
}

const samples = swipeNoise(24000, 1), variant = swipeNoise(24000, 2)
assert.equal(samples.length, 6720)
assert.deepEqual(samples, swipeNoise(24000, 1))
assert.ok(samples.some((x, i) => x !== variant[i]))
assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) <= 0.561))
assert.ok(Math.abs(samples[0]) < 1e-6)
assert.ok(Math.abs(samples.at(-1)!) < 1e-6)
const energy = (from: number, to: number) => samples.subarray(from, to).reduce((sum, x) => sum + x * x, 0)
assert.ok(energy(2240, 4480) > 3 * (energy(0, 2240) + energy(4480, 6720)))
