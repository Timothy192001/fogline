import assert from 'node:assert/strict'
import { beginAim, touchSpeedLimit } from './controls.ts'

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

// A small slip during a quick tap must never reach the chest spring,
// even when several frames are drawn before the thumb lifts.
function gesture(steady = true) {
  const moves: number[][] = []
  const aim = beginAim(100, 50, 1000, steady, (x, y) => moves.push([x, y]))
  return { ...aim, moves }
}
const tap = gesture()
tap.move(103, 54, 1040)
tap.flush(1050)
tap.move(107, 54, 1090)
tap.flush(1299)
assert.ok(tap.isTap(1299))
assert.deepEqual(tap.moves, [])

// A drag receives all its pixels exactly once, including the first
// movement. Crossing the travel limit and returning is still a drag.
const drag = gesture()
drag.move(103, 46, 1010)
drag.move(106, 42, 1020)
assert.ok(!drag.isTap(1020))
drag.flush(1030)
drag.move(100, 50, 1040)
assert.deepEqual(drag.moves, [[6, -8], [-6, 8]])
assert.ok(!drag.isTap(1040))
const reverse = gesture()
reverse.move(100, 56, 1010)
reverse.move(100, 50, 1020)
assert.ok(!reverse.isTap(1020))
assert.deepEqual(reverse.moves, [])

// Fine aim held past the tap window is applied without another move.
const held = gesture()
held.move(98, 51, 1050)
held.flush(1300)
held.flush(1310)
assert.ok(!held.isTap(1300))
assert.ok(!held.isTap(1299), 'late delivery cannot both turn and shoot')
held.move(98, 49, 1320)
assert.deepEqual(held.moves, [[-2, 1], [0, -2]])

// Mouse drags and other hosts still get immediate small corrections.
const immediate = gesture(false)
immediate.move(103, 54, 1040)
assert.deepEqual(immediate.moves, [[3, 4]])
assert.ok(immediate.isTap(1040))
