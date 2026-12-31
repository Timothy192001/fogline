import assert from 'node:assert/strict'
import { PivotSteps } from './pivotSteps.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// Alternate boots through a turn across the yaw seam. The planted boot's
// heading in world space must stay fixed even on long frames.
for (const sign of [-1, 1]) for (const hz of [15, 30, 60, 144]) {
  const pivot = new PivotSteps()
  const first = sign > 0 ? 'l' : 'r', second = first === 'l' ? 'r' : 'l'
  const dt = 1 / hz
  let planted = 0, switches = 0
  for (let i = 1; i <= hz; i++) {
    const turn = sign * 1.98 * dt * i
    pivot.update(wrap(3 * sign + turn - sign * 1.98 * dt), wrap(3 * sign + turn), true, dt)
    const a = pivot.foot(first)!, b = pivot.foot(second)!
    assert.ok(a.lift >= 0 && a.lift <= 0.056 && b.lift >= 0 && b.lift <= 0.056)
    assert.ok(Math.max(Math.abs(a.yaw), Math.abs(b.yaw)) < 0.5)
    near(a.lift * b.lift, 0)
    const step = Math.floor(Math.abs(turn) / 0.44)
    const support = step % 2 === 0 ? b : a
    if (step !== switches) {
      switches++
      planted = turn + support.yaw
    }
    near(turn + support.yaw, planted)
  }
  assert.equal(switches, 4)
  assert.ok(pivot.foot(first)!.lift > 0.03)
  const before = pivot.foot(first)
  pivot.update(0, 1, false, 0)
  assert.deepEqual(pivot.foot(first), before)
  pivot.update(0, 0.2, false, 0.08)
  near(pivot.foot(first)!.lift, before!.lift / 2)
  pivot.update(0.2, 0.4, false, 0.08)
  assert.equal(pivot.foot(first), null)
}

// No steps from a slow sway or a moving clip. A reversal retraces the
// unfinished step, and reusing the actor starts with both feet down.
const pivot = new PivotSteps()
pivot.update(0, 0.01, true, 0.05)
pivot.update(0, 0.1, false, 0.05)
assert.equal(pivot.foot('l'), null)
pivot.update(0, 0.1, true, 0.05)
const start = pivot.foot('l')!
pivot.update(0.1, 0.2, true, 0.05)
assert.ok(pivot.foot('l')!.lift > start.lift)
pivot.update(0.2, 0.1, true, 0.05)
near(pivot.foot('l')!.lift, start.lift)
pivot.reset()
assert.equal(pivot.foot('l'), null)
assert.equal(pivot.foot('r'), null)
