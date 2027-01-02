import assert from 'node:assert/strict'
import { POWER_ON, makePowerOn, sensorGain, type Present } from './powerOn.ts'
import { ZOMBIE, advance, makeZombie, place } from './zombieBrain.ts'

const everyone: Present = { hall: true, zombie: true, partner: true }

/** When the picture comes on, given when each part turns up. */
function opens(fps: number, at: { hall?: number; zombie?: number; partner?: number }) {
  const step = makePowerOn(), dt = 1 / fps
  for (let t = dt; t < 20; t += dt) {
    const here = (when = Infinity) => t >= when
    if (!step(dt, { hall: here(at.hall), zombie: here(at.zombie), partner: here(at.partner) }).dark) return t
  }
  return Infinity
}

for (const fps of [13.34, 30, 60, 144]) {
  const frame = 1.01 / fps
  const near = (t: number, want: number) => assert.ok(t >= want - 1e-6 && t <= want + 2 * frame, `${fps} fps: ${t} for ${want}`)
  // Cached files: just the radio check.
  near(opens(fps, { hall: 0, zombie: 0, partner: 0 }), POWER_ON.least)
  // Otherwise straight after the last arrival, once it has been drawn unseen.
  const late = opens(fps, { hall: 0, zombie: 2, partner: 3 })
  assert.ok(late >= 3 + POWER_ON.settle - frame && late <= 3 + POWER_ON.settle + 2 * frame, `${late}`)
  // Never leave the player blind with a zombie for long.
  const alone = opens(fps, { hall: 0, zombie: 2 })
  assert.ok(alone >= 2 + POWER_ON.alone - frame && alone <= 2 + POWER_ON.alone + 2 * frame, `${alone}`)
  // Nothing loads at all.
  near(opens(fps, {}), POWER_ON.most)
}

// The lurker still has its back to the camera when the longest wait ends.
{
  const zombie = makeZombie(101)
  place(zombie, 0.55, -6.3, 2.75, 'lurk')
  for (let t = 0; t < POWER_ON.alone + 0.1; t += 1 / 60) advance(zombie, { x: 0, z: 0, fx: 0, fz: -1 }, [], 1 / 60)
  assert.equal(zombie.mode, 'lurk')
  assert.equal(zombie.health, ZOMBIE.health)
}

// The picture never goes back to black, even if somebody leaves the scene.
{
  const step = makePowerOn()
  for (let i = 0; i < 120; i++) step(1 / 60, everyone)
  const after = step(1 / 60, { hall: false, zombie: false, partner: false })
  assert.equal(after.dark, false)
  for (let i = 0; i < 120; i++) step(1 / 60, everyone)
  assert.deepEqual(step(1 / 60, everyone), { dark: false, gain: 1, done: true })
}

// One smooth rise and one small overshoot. No flicker, and none at all when reduced.
for (const reduced of [false, true]) {
  let last = sensorGain(0, reduced), peak = 0, turns = 0, rising = true
  assert.equal(last, 0)
  for (let t = 1 / 240; t <= POWER_ON.opens + 0.1; t += 1 / 240) {
    const gain = sensorGain(t, reduced)
    assert.ok(Math.abs(gain - last) < 0.03, `jump at ${t}`)
    if (rising !== gain >= last) { rising = !rising; turns++ }
    peak = Math.max(peak, gain)
    last = gain
  }
  assert.equal(last, 1)
  assert.ok(reduced ? peak === 1 : peak > 1.2 && peak <= 1.45, `${peak}`)
  assert.ok(turns <= (reduced ? 0 : 2), `${turns}`)
}
