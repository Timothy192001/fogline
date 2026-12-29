import assert from 'node:assert/strict'
import { footfalls } from './foley.ts'
import { makeHarness, makeHeelStrike } from './harness.ts'

const rest = { x: 0, z: 0 }, sprint = { x: 0, z: -3.6 }
function close(a: number, b: number, tolerance = 1e-9) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} should be within ${tolerance} of ${b}`)
}

// Starting, holding and braking. A pan alone cannot excite the straps.
const step = makeHarness(rest)
const start = step(sprint, 0.05, 0, false)
assert.ok(start.z > 0 && start.pitch > 0)
close(start.roll, 0)
assert.deepEqual(step(rest, 0, 0, false), start)
close(step(sprint, 1, Math.PI, false).z, 0, 1e-6)
const stop = step(rest, 0.05, 0, false)
close(stop.z, -start.z, 1e-6)
close(stop.pitch, -start.pitch, 1e-6)
close(step(rest, 1, 0, false).z, 0, 1e-6)
close(makeHarness(sprint)(sprint, 0.05, 2, false).roll, 0)

// The same acceleration viewed sideways becomes a bank. A rotation of
// the whole scene changes the world offset but preserves the local tilt.
const sideways = makeHarness(rest)(sprint, 0.05, Math.PI / 2, false)
close(sideways.z, start.z)
close(sideways.pitch, 0)
assert.ok(sideways.roll > 0)
const turned = makeHarness(rest)({ x: -3.6, z: 0 }, 0.05, Math.PI / 2, false)
close(turned.x, start.z)
close(turned.pitch, start.pitch)
close(turned.roll, 0)

// Splitting the same velocity ramp into shorter frames must not change
// the result. The host reuses a mutable velocity vector.
function ramp(frames: number, reduced = false) {
  const v = { ...rest }, advance = makeHarness(v)
  let pose = advance(v, 0, 0, reduced)
  for (let i = 1; i <= frames; i++) {
    v.x = 2 * i / frames
    v.z = -3 * i / frames
    pose = advance(v, 0.15 / frames, 0, reduced)
  }
  return pose
}
const full = ramp(2), fast = ramp(24), reduced = ramp(2, true)
for (const key of ['x', 'z', 'pitch', 'roll'] as const) {
  close(fast[key], full[key])
  close(reduced[key], 0.16 * full[key])
}
const reverse = makeHarness({ x: 2.5, z: 2.5 })({ x: -2.5, z: -2.5 }, 0.075, 0, false)
assert.ok(Math.hypot(reverse.x, reverse.z) < 0.04)

// Match both sound paths even on a slow phone. At full sprint the straps
// must settle before the next boot lands, without moving the aim sideways.
const quiet = { y: 0, pitch: 0, roll: 0 }
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const heel = makeHeelStrike(0, false), reduced = makeHeelStrike(0, true)
  let stride = 0, elapsed = Infinity, contacts = 0, lowest = 0
  for (let i = 0; i < 3 / dt; i++) {
    const next = stride + 3.6 * dt
    const [foot] = footfalls(stride, next)
    const p = heel(next, dt)
    assert.deepEqual(reduced(next, dt), quiet)
    if (foot !== undefined) {
      contacts++
      elapsed = 0
      assert.ok(p.y < 0 && p.pitch < 0)
      assert.ok(foot === 0 ? p.roll < 0 : p.roll > 0)
    } else elapsed += dt
    if (elapsed >= 0.18) assert.deepEqual(p, quiet)
    lowest = Math.min(lowest, p.y)
    assert.ok(Math.abs(p.pitch) < 0.012 && Math.abs(p.roll) < 0.009)
    stride = next
  }
  assert.equal(contacts, 12)
  assert.ok(lowest < -0.011 && lowest > -0.013)
}

// Start mid-stride. A paused frame holds the pose, and stopping immediately
// after contact leaves one small rebound without replaying the same step.
{
  const heel = makeHeelStrike(0.65, false)
  assert.deepEqual(heel(0.65, 0.02), quiet)
  const walk = heel(0.69, 0.02)
  const run = makeHeelStrike(0.65, false)(0.722, 0.02)
  assert.ok(run.y < walk.y && walk.y < 0)
  assert.deepEqual(heel(0.69, 0), walk)
  const rebound = heel(0.69, 0.09)
  assert.ok(rebound.y > 0 && rebound.y < -walk.y && rebound.pitch > 0)
  assert.deepEqual(heel(0.69, 0.08), quiet)
  assert.deepEqual(heel(0.69, 1), quiet)
}
