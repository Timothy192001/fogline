import assert from 'node:assert/strict'
import { FINGER_PAD, liftAngle } from './handContact.ts'

// One rolled wrist can put the lowest point anywhere from the knuckle
// to the end of a finger. Rotate the offset and measure actual clearance.
for (const length of [0.06, 0.09, 0.15, 0.2, 0.32]) {
  for (const height of [-0.015, 0, 0.04, 0.12, 0.3]) {
    for (let degrees = -90; degrees <= 90; degrees++) {
      const angle = degrees * Math.PI / 180
      const x = length * Math.cos(angle), y = length * Math.sin(angle)
      const depth = FINGER_PAD - (height + y)
      const lift = liftAngle(x, y, depth)
      if (depth <= 0) assert.equal(lift, 0)
      else {
        const final = height + x * Math.sin(lift) + y * Math.cos(lift)
        assert.ok(Math.abs(final - FINGER_PAD) < 1e-9)
        assert.ok(lift >= 0 && angle + lift <= Math.PI / 2)
      }
    }
  }
}

// The elbow can itself be low enough for the target to be unreachable.
// Stop at straight up, and skip a zero-length contact.
assert.equal(liftAngle(0, -0.05, 0.15), Math.PI)
assert.equal(liftAngle(0, 0, 0.01), 0)
assert.equal(liftAngle(0.1, -0.03, 0), 0)
