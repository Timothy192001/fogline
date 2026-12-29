import assert from 'node:assert/strict'
import { PIVOT, advancePivot, pivotPose, startPivot, type PivotStep } from './pivotStep.ts'

/** Turn at `rate` to `angle`, then stand for a second. */
function run(angle: number, rate: number, hz: number, start = 0, speed = 0) {
  const o = startPivot(start), steps: (PivotStep & { at: number })[] = [], poses = [pivotPose(o, false)]
  const turning = Math.abs(angle) / rate
  for (let i = 1; i <= Math.round((turning + 1) * hz); i++) {
    const t = i / hz
    const yaw = start + Math.sign(angle) * Math.min(Math.abs(angle), rate * t)
    for (const step of advancePivot(o, yaw, speed, 1 / hz)) steps.push({ ...step, at: t })
    poses.push(pivotPose(o, false))
  }
  return { o, steps, poses }
}
const peak = (poses: ReturnType<typeof run>['poses'], key: 'side' | 'up' | 'pitch' | 'roll') =>
  Math.max(...poses.map(p => Math.abs(p[key])))

// A glance is all chest. The boots stay where they are and nothing moves.
const glance = run(0.5, 4, 60)
assert.equal(glance.steps.length, 0)
assert.equal(peak(glance.poses, 'side') + peak(glance.poses, 'up'), 0)

// A quarter turn brings both boots, starting on the side of the turn. Positive is left.
assert.deepEqual(run(Math.PI / 2, 6, 60).steps.slice(0, 2).map(s => s.boot), [0, 1])
assert.deepEqual(run(-Math.PI / 2, 6, 60).steps.slice(0, 2).map(s => s.boot), [1, 0])

// Whatever the turn, they end up under the wearer, taking turns, and it all settles.
for (const angle of [0.7, 1.6, Math.PI, -9]) {
  for (const rate of [0.8, 3, 40]) {
    const { o, steps, poses } = run(angle, rate, 60)
    assert.ok(steps.length >= 1)
    for (const boot of o.boots) assert.ok(Math.abs(boot - angle) <= PIVOT.swivel + 1e-9)
    steps.slice(1).forEach((step, i) => {
      assert.notEqual(step.boot, steps[i].boot)
      assert.ok(step.at - steps[i].at > PIVOT.step - 1 / 60 - 1e-9)
    })
    assert.equal(o.swing, null)
    const rest = poses.at(-1)!
    assert.ok(Math.abs(rest.up) < 1e-4 && Math.abs(rest.side) < 1e-9)
  }
}

// The same turn takes the same steps on a slow phone and a fast desktop.
const phone = run(2.4, 5, 20), desktop = run(2.4, 5, 144)
assert.deepEqual(phone.steps.map(s => s.boot), desktop.steps.map(s => s.boot))
phone.steps.forEach((s, i) => assert.ok(Math.abs(s.at - desktop.steps[i].at) < 0.12))

// A nudge on the chest, never a lurch, and no pops from one frame to the next.
const spin = run(12, 6, 144)
assert.ok(peak(spin.poses, 'side') > 0.02 && peak(spin.poses, 'side') <= PIVOT.side)
assert.ok(peak(spin.poses, 'up') > 0.006 && peak(spin.poses, 'up') < 0.013)
assert.ok(peak(spin.poses, 'roll') <= PIVOT.roll)
spin.poses.slice(1).forEach((p, i) => {
  assert.ok(Math.abs(p.up - spin.poses[i].up) < 0.0035)
  assert.ok(Math.abs(p.side - spin.poses[i].side) < 0.0035)
})

// Lean over the boot that is down: right while the left one moves.
const lean = startPivot(0)
advancePivot(lean, 1, 0, PIVOT.step / 2)
assert.equal(lean.swing!.boot, 0)
const over = pivotPose(lean, false), calm = pivotPose(lean, true)
assert.ok(over.side > 0.02 && over.roll < 0)
for (const key of ['side', 'up', 'pitch', 'roll'] as const) assert.ok(Math.abs(calm[key] - 0.16 * over[key]) < 1e-12)

// Crossing the back of the compass is a small turn, not a full one.
assert.equal(run(0.4, 3, 60, Math.PI - 0.2).steps.length, 0)

// Walking, the stride has the feet. Setting off mid-step fades it out unheard.
assert.equal(run(3, 3, 60, 0, 1.85).steps.length, 0)
let heard = 0, last = pivotPose(lean, false).side
for (let i = 0; i < 60; i++) {
  heard += advancePivot(lean, 1, 1.85, 1 / 60).length
  const { side } = pivotPose(lean, false)
  assert.ok(Math.abs(side - last) < 0.009)
  last = side
}
assert.equal(heard, 0)
assert.ok(Math.abs(last) < 1e-6)
assert.deepEqual(lean.boots, [1, 1])
// And stopping again leaves them planted.
assert.equal(advancePivot(lean, 1.3, 0, 1 / 60).length, 0)

// A paused frame changes nothing.
const before = JSON.stringify(lean)
assert.equal(advancePivot(lean, 3, 0, 0).length, 0)
assert.equal(JSON.stringify(lean), before)
console.log('pivotStep ok')
