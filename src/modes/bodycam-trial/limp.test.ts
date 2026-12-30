import assert from 'node:assert/strict'
import { LIMP, limpAt, shambleRate } from './limp.ts'
import { ZOMBIE, advance, makeZombie, place } from './zombieBrain.ts'

// The standing shoe holds still through the whole range of a shamble,
// whether it is going straight or weaving. Turning left carries a shoe on the
// right forward, so the leg has to sweep that much faster, and the reverse.
for (const pace of [0.85, 1, 1.2]) for (const surge of [-0.55, 0, 0.55]) for (const turn of [-0.1, 0, 0.3]) {
  const speed = ZOMBIE.walk * pace * (1 + surge)
  for (const [phase, out] of [[0, -LIMP.left], [0.3, -LIMP.left], [0.55, -LIMP.left], [0.7, LIMP.right], [0.9, LIMP.right]]) {
    const carried = speed + turn * out
    assert.ok(Math.abs(carried - LIMP.sweep * shambleRate(speed, phase, turn)) < 1e-9)
  }
}
assert.equal(shambleRate(0, 0.3, 0), LIMP.least) // gathering itself
assert.equal(shambleRate(0.3, 0.8, -ZOMBIE.walkTurn), LIMP.least) // never runs backwards
assert.equal(shambleRate(ZOMBIE.sprint, 0.3, 0), LIMP.most) // just out of a run
// The weight passes from leg to leg without a jump, across the loop as well.
for (let i = 0; i < 500; i++) {
  assert.ok(Math.abs(shambleRate(0.7, i / 500, 0.8) - shambleRate(0.7, (i + 1) % 500 / 500, 0.8)) < 0.025)
}

// The solution is exact, always moves forward and closes over a stride.
let previous = limpAt(0)
for (let i = 1; i <= 400; i++) {
  const limp = limpAt(i / 400)
  assert.ok(Math.abs(limp - LIMP.surge * Math.cos(limp) - 2 * Math.PI * (i / 400 + LIMP.lead)) < 1e-9)
  assert.ok(limp > previous)
  previous = limp
}
assert.ok(Math.abs(limpAt(1) - limpAt(0) - 2 * Math.PI) < 1e-9)

/** The real walk, far from the player. In step, the limp follows the clip. */
function shamble(hz: number, seed: number, inStep: boolean) {
  const o = makeZombie(seed), duration = 4 / 3, dt = 1 / hz
  place(o, 0, -7, 0, 'shamble')
  const mean = [0, 0], frames = [0, 0]
  let clip = 0.3 * duration, all = 0, n = 0
  for (let i = 0; i < 60 * hz; i++) {
    Object.assign(o, { mode: 'shamble', timer: 9, x: 0, z: -7 })
    // Straight ahead, so that turning does not slow it.
    advance(o, { x: 12 * Math.sin(o.heading), z: -7 + 12 * Math.cos(o.heading), fx: 0, fz: 1 }, [], dt)
    if (inStep) o.limp = limpAt((clip % duration) / duration)
    clip += dt * shambleRate(o.speed, (clip % duration) / duration, 0)
    if (i < hz) continue
    const phase = (clip % duration) / duration
    all += o.speed
    n++
    // The middle of each step: standing on the bad leg, then dragging it.
    const part = phase > 0.13 && phase < 0.43 ? 0 : phase > 0.63 && phase < 0.93 ? 1 : -1
    if (part < 0) continue
    mean[part] += o.speed
    frames[part]++
  }
  return { speed: all / n, lurch: mean[0] / frames[0], drag: mean[1] / frames[1] }
}

for (const hz of [14, 30, 60, 144]) for (const seed of [101, 138, 175]) {
  const { speed, lurch, drag } = shamble(hz, seed, true)
  assert.ok(lurch > 1.7 * drag, `${hz} Hz: lurches at ${lurch}, drags at ${drag}`)
  // It gets to the player no sooner and no later than it did.
  const before = shamble(hz, seed, false).speed
  assert.ok(Math.abs(speed / before - 1) < 0.08, `${hz} Hz: ${speed} was ${before}`)
}
