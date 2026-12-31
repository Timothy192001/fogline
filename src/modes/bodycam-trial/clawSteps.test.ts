import assert from 'node:assert/strict'
import { ClawSteps } from './clawSteps.ts'

const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-8, `${x} vs ${y}`)

// Two short steps per 36 cm of pursuit. The rear boot catches up first.
// Measure each boot in world space at different speeds and update rates.
for (const speed of [0.38, 0.72]) {
  for (const frame of [1 / 144, 1 / 30, 0.075]) {
    const steps = new ClawSteps()
    for (let i = 0; i < 8; i++) {
      const planted = i % 2 ? 'r' : 'l', swinging = i % 2 ? 'l' : 'r'
      const start = steps.foot(planted).forward, back = steps.foot(swinging).forward
      let peak = 0
      for (let moved = 0; moved < 0.18;) {
        const travel = Math.min(frame * speed, 0.18 - moved)
        steps.advance(travel, travel / speed)
        moved += travel
        near(steps.foot(planted).forward + moved, start)
        near(steps.foot(planted).up, 0)
        peak = Math.max(peak, steps.foot(swinging).up)
      }
      assert.ok(peak > 0.03 && peak < 0.05)
      near(steps.foot(swinging).forward + 0.18, back + 0.36)
      near(steps.foot(swinging).up, 0)
    }
  }
}

// A pause freezes the pose. Being stopped mid-step sets the boot down
// without dragging either shoe. A reused actor starts in the clip's stance.
const steps = new ClawSteps()
for (const d of [0, -0.02]) steps.advance(d, 0.05)
assert.equal(steps.active, false)
steps.advance(0.045, 0.06)
steps.advance(0.045, 0.06)
const left = steps.foot('l'), right = steps.foot('r')
assert.ok(right.up > 0.03)
steps.advance(0.02, 0)
assert.deepEqual(steps.foot('r'), right)
for (let i = 0; i < 10; i++) steps.advance(0, 0.05)
assert.deepEqual(steps.foot('l'), left)
near(steps.foot('r').forward, right.forward)
assert.ok(steps.foot('r').up < 0.001)
steps.reset()
assert.deepEqual(steps, new ClawSteps())
