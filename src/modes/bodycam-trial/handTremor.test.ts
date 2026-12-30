import assert from 'node:assert/strict'
import { TREMOR, advanceFear, alarm, flinchFear, shake, tremor } from './handTremor.ts'
import { ZOMBIE } from './zombieBrain.ts'

const still = { facing: 1, approach: 0 }

// Something at arm's length is terrifying wherever it stands. The one asleep
// at the far end of the hall is not.
assert.equal(alarm({ distance: ZOMBIE.hold, ...still }), 1)
assert.equal(alarm({ distance: ZOMBIE.hold, facing: -1, approach: 0 }), 1)
assert.equal(alarm({ distance: 6.3, ...still }), 0)

// A charge frightens from further off than a shamble, but only once seen.
const far = { distance: 5, facing: 1 }
assert.ok(alarm({ ...far, approach: ZOMBIE.sprint }) > 0.4)
assert.equal(alarm({ ...far, approach: ZOMBIE.walk }), 0)
assert.equal(alarm({ ...far, facing: -0.5, approach: ZOMBIE.sprint }), 0)
for (let d = 0.5, last = 1; d < 10; d += 0.1) {
  const now = alarm({ distance: d, facing: 1, approach: ZOMBIE.sprint })
  assert.ok(now <= last + 1e-9 && now >= 0, `alarm must ease off with distance, at ${d}`)
  last = now
}

// The same at 15 and 120 fps, quick to come and slow to go.
function hold(fear: number, threat: number, seconds: number, fps: number) {
  for (let i = 0; i < Math.round(seconds * fps); i++) fear = advanceFear(fear, threat, 1 / fps)
  return fear
}
assert.ok(Math.abs(hold(0, 1, 2, 15) - hold(0, 1, 2, 120)) < 1e-9)
assert.ok(hold(0, 1, 1, 60) > 0.85)
assert.ok(hold(1, 0, 4, 60) > 0.55, 'the hands must still shake after the fight')
assert.ok(shake(hold(1, 0, 30, 60), Infinity, false) < 0.01, 'and then settle')
assert.equal(advanceFear(0.4, 1, 0), 0.4)

// Blows add up without ever passing the top.
let fear = 0
for (let i = 0; i < 20; i++) {
  const next = flinchFear(fear)
  assert.ok(next > fear && next <= 1)
  fear = next
}

// Calm hands are still. A shot steadies them, an exchange does not.
assert.equal(shake(0, Infinity, false), 0)
assert.equal(shake(1, Infinity, false), 1)
assert.equal(shake(1, 0, false), TREMOR.steady)
assert.equal(shake(1, 2, false), 1)
assert.ok(shake(1, 0, true) > 1)

// Small, centred, and different on each axis.
const seen = { up: 0, across: 0, sum: 0, n: 0, crossings: 0 }
let before = 0
for (let t = 0; t < 20; t += 1 / 240) {
  const { arms, wrists } = tremor(t, 1)
  for (const v of [arms.pitch, arms.yaw]) assert.ok(Math.abs(v) <= TREMOR.arms)
  for (const v of [wrists.pitch, wrists.yaw, wrists.roll]) assert.ok(Math.abs(v) <= TREMOR.wrists)
  seen.up = Math.max(seen.up, Math.abs(wrists.pitch))
  seen.across += wrists.pitch * wrists.yaw
  seen.sum += wrists.pitch
  seen.n++
  if (wrists.pitch * before < 0) seen.crossings++
  before = wrists.pitch
}
assert.ok(seen.up > 0.6 * TREMOR.wrists)
assert.ok(Math.abs(seen.sum / seen.n) < 0.02 * TREMOR.wrists)
assert.ok(Math.abs(seen.across / seen.n) < 0.1 * TREMOR.wrists ** 2)
const hertz = seen.crossings / 40
assert.ok(hertz > 7 && hertz < 12, `${hertz} Hz is not a human tremor`)
assert.deepEqual(Object.values(tremor(3, 0).wrists).map(Math.abs), [0, 0, 0])
console.log('bodycam hand tremor ok')
