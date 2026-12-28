import assert from 'node:assert/strict'
import { DOORS, FOOTPRINT, HALL } from './asylum.ts'
import { shotReflections } from './shotReflections.ts'

const right = { x: 1, z: 0 }
const at = (x: number, z = 0, asylum = true) => shotReflections({ x, z }, right, asylum)
const [left, opposite, far, near] = at(0)
assert.equal(left.delay, 2 * HALL.wall / 343)
assert.equal(left.delay, opposite.delay)
assert.equal(left.gain, opposite.gain)
assert.equal(left.pan, -opposite.pan)
assert.ok(left.pan < 0 && far.pan === 0 && near.pan === 0)

// The closest wall arrives first and loudest. A half-turn swaps ears
// without moving the reflecting surface or retiming the return.
const beside = at(-FOOTPRINT.x)
assert.ok(beside[0].delay < left.delay && beside[0].gain > left.gain)
assert.ok(beside[1].delay > opposite.delay && beside[1].gain < opposite.gain)
const turned = shotReflections({ x: -FOOTPRINT.x, z: 0 }, { x: -1, z: 0 }, true)
for (const [i, tap] of turned.entries()) {
  assert.equal(tap.delay, beside[i].delay)
  assert.equal(tap.gain, beside[i].gain)
  assert.ok(tap.pan === -beside[i].pan)
}
const across = shotReflections({ x: 0, z: 0 }, { x: 0, z: 1 }, true)
assert.ok(across[2].pan < 0 && across[3].pan > 0)

// The open room and the double doors leak sound. Closed leaves and the
// stand-in hall reflect the full return.
const door = DOORS.find(d => d.ajar > 0)!
const jamb = door.at + door.width / 2
const closed = at(0, door.at, false)[0].gain
assert.ok(at(0, door.at)[0].gain < at(0, jamb - 0.1)[0].gain)
assert.ok(at(0, jamb - 0.1)[0].gain < closed)
assert.equal(at(0, jamb + 0.01)[0].gain, closed)
assert.equal(at(0, -0.1)[0].gain, closed)
assert.ok(far.gain < at(0, 0, false)[2].gain)

// Even with chest sway at the limits, the previous shot clears all
// delay lines before the next one can start.
for (const x of [-FOOTPRINT.x - 0.1, 0, FOOTPRINT.x + 0.1]) {
  for (const z of [FOOTPRINT.far - 0.1, 0, FOOTPRINT.near + 0.1]) {
    const taps = at(x, z, false)
    assert.equal(taps.length, 4)
    assert.ok(taps.every(t => t.delay > 0 && t.delay < 0.08 && t.delay + 0.055 < 0.15))
    assert.ok(taps.every(t => t.gain > 0 && Math.abs(t.pan) <= 1))
    assert.ok(taps.reduce((sum, t) => sum + t.gain, 0) < 0.55)
  }
}
