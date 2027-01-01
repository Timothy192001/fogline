import assert from 'node:assert/strict'
import { seeded } from './foley.ts'
import { SPASM, jolt, makeSpasm, spasm, spasmPose } from './spasm.ts'
import type { Mode } from './zombieBrain.ts'

// One jolt snaps out, rings back and ends without a step.
assert.equal(jolt(0), 0)
assert.equal(jolt(SPASM.life), 0)
assert.equal(jolt(-1), 0)
assert.ok(jolt(SPASM.rise) > 0.99, 'peaks at once')
let low = 0
for (let t = 0; t < SPASM.life; t += 0.001) {
  const now = jolt(t)
  assert.ok(Math.abs(now) <= 1 && Math.abs(jolt(t + 0.001) - now) < 0.05, `no step at ${t}`)
  low = Math.min(low, now)
}
assert.ok(low < -0.02 && low > -0.4, 'swings past, but not as far as the jolt')

const size = (s: ReturnType<typeof makeSpasm>) => {
  const pose = Object.values(spasmPose(s))
  for (const n of pose) assert.ok(Number.isFinite(n) && Math.abs(n) <= 1)
  return Math.max(...pose.map(Math.abs))
}

/** Seconds spent visibly jolting, and the number of fits. */
function watch(mode: Mode, seed: number, dt: number, seconds = 60) {
  const s = makeSpasm(seeded(seed))
  let still = 0, moving = 0, fits = 0, before = s.jolts
  for (let t = 0; t < seconds; t += dt) {
    spasm(s, mode, dt)
    if (s.jolts !== before) {
      before = s.jolts
      fits++
      assert.ok(s.jolts.length >= 3 && s.jolts.length <= 6)
      const gaps = s.jolts.slice(1).map((j, i) => j.at - s.jolts[i].at)
      assert.ok(gaps.every(g => g >= 0.07 && g <= 0.19), 'jolts come fast')
      assert.ok(s.next >= s.over + SPASM.rest, 'and then it rests')
    }
    if (size(s) > 0.05) moving += dt
    else still += dt
  }
  return { fits, moving, still }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  for (const seed of [850000, 1010000, 1190000]) {
    const walk = watch('shamble', seed, dt)
    assert.ok(walk.fits >= 10 && walk.fits <= 28, `${walk.fits} fits a minute at ${dt}`)
    assert.ok(walk.moving > 5 && walk.still > walk.moving, 'mostly it only shambles')
    // Asleep, running, clawing, shot or dead: none of its own.
    for (const mode of ['lurk', 'sprint', 'claw', 'stagger', 'dead'] as const) {
      assert.deepEqual([watch(mode, seed, dt, 20).moving, watch(mode, seed, dt, 20).fits], [0, 0], mode)
    }
  }
}

// Stopping dead brings a fit on, and it lands inside the shortest stop.
{
  const s = makeSpasm(seeded(5))
  spasm(s, 'lurk', 1 / 60)
  spasm(s, 'freeze', 1 / 60)
  assert.ok(s.jolts.length, 'starts on the frame it stops')
  let most = 0
  for (let t = 0; t < 0.25; t += 1 / 60) {
    spasm(s, 'freeze', 1 / 60)
    most = Math.max(most, size(s))
  }
  assert.ok(most > 0.35, `shows in time, got ${most}`)
  // It is gone before a run or a grab is under way.
  for (let t = 0; t < 0.3; t += 1 / 60) spasm(s, 'sprint', 1 / 60)
  assert.ok(size(s) < 0.02)
  // Stopping again straight away does not start another.
  const { jolts } = s
  spasm(s, 'freeze', 1 / 60)
  assert.equal(s.jolts, jolts)
}

// The same fit whatever the frame rate, and a held frame changes nothing.
{
  const at = (dt: number) => {
    const s = makeSpasm(seeded(9))
    s.next = 0
    s.weight = 1
    spasm(s, 'freeze', 1e-6)
    for (let i = 0; i < Math.round(0.3 / dt); i++) spasm(s, 'freeze', dt)
    return s
  }
  const slow = at(0.05), fast = at(0.005)
  for (const [i, n] of Object.values(spasmPose(slow)).entries()) assert.ok(Math.abs(n - Object.values(spasmPose(fast))[i]) < 1e-3)
  const held = JSON.stringify(slow)
  spasm(slow, 'freeze', 0)
  assert.equal(JSON.stringify(slow), held)
}
console.log('bodycam spasm: ok')
