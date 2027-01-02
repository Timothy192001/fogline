import assert from 'node:assert/strict'
import { touchSpeedLimit, touchStickGain } from './controls.ts'

// Displacement from touch-down in CSS pixels. Rest is a circle, including
// when the thumb returns from a sprint without lifting off the screen.
for (const [x, y] of [[0, 0], [0, -5], [3, 4], [-4, 3], [2, -2]]) {
  assert.equal(touchStickGain(x, y), 0)
}
assert.ok(touchStickGain(4, 4) > 0)
assert.equal(touchStickGain(16.5, 0), 0.5)
for (const reach of [28, 56, 70, 84, 112]) {
  assert.equal(touchStickGain(0, reach), 1)
}

// A feathered push starts gently, increases continuously and rejoins
// the original throw without a jump in speed or a preferred direction.
let last = 0
for (let i = 1; i <= 290; i++) {
  const r = i / 10
  const gain = touchStickGain(r, 0)
  assert.ok(Math.abs(gain - touchStickGain(-0.6 * r, 0.8 * r)) < 1e-12)
  const travel = r * gain
  assert.ok(travel >= last && travel <= r && travel - last < 0.2)
  last = travel
}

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
    assert.equal(limit, touchSpeedLimit(-side, forward))
    assert.ok(limit >= previous - 1e-9 && limit <= 3.6)
    assert.ok(limit - previous < 0.08)
    previous = limit
  }
}
