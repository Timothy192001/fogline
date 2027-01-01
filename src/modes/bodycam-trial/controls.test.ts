import assert from 'node:assert/strict'
import { movementSpeedLimit } from './controls.ts'

// Keep the run key down while reversing or stepping off the firing line.
// Forward diagonals can sprint, but pressing two keys alone cannot.
for (const side of [-1, 0, 1]) {
  assert.equal(movementSpeedLimit(side, 1, true), 3.6)
  assert.equal(movementSpeedLimit(side, 1, false), 1.85)
  assert.equal(movementSpeedLimit(side, -1, true), 1.85)
  assert.equal(movementSpeedLimit(side, 0, true), 1.85)
}

// On hybrid devices steering with keys can cancel the stick's forward
// component. A long throw must not force a sprint through the reversal.
assert.equal(movementSpeedLimit(1, 0, false, 2), 1.85)
assert.equal(movementSpeedLimit(0, -0.5, true, 1.5), 1.85)

const touchSpeedLimit = (side: number, forward: number) =>
  movementSpeedLimit(side, forward, false, Math.hypot(side, forward))

// Stick displacements are in walking radii. The original analog range
// and side/back movement keep their walking limit at any throw.
for (const [side, forward] of [[0, 0], [0, 0.5], [0, 1], [0.8, 0.6], [3, 0], [-2, -2], [0, -4], [4, 1]]) {
  assert.equal(touchSpeedLimit(side, forward), 1.85)
}
assert.equal(touchSpeedLimit(0, 1.25), 2.725)
assert.equal(touchSpeedLimit(0, 1.5), 3.6)
assert.equal(touchSpeedLimit(1.2, 1.2), 3.6)

// Sweeping either thumb from a strafe to forward stays symmetric and
// continuous, even on a long drag. No boost from diagonal travel.
for (const distance of [1, 1.25, 1.5, 4]) {
  let previous = 1.85
  for (let i = 0; i <= 180; i++) {
    const angle = i * Math.PI / 360
    const side = distance * Math.cos(angle), forward = distance * Math.sin(angle)
    const limit = touchSpeedLimit(side, forward)
    if (distance >= 1.5) assert.equal(limit, movementSpeedLimit(side, forward, true))
    assert.equal(limit, touchSpeedLimit(-side, forward))
    assert.ok(limit >= previous - 1e-9 && limit <= 3.6)
    assert.ok(limit - previous < 0.08)
    previous = limit
  }
}
