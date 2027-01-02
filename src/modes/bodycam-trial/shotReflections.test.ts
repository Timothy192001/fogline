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

// A muzzle 40 cm down the hall shortens the front echo by 80 cm of
// travel relative to the direct report. The rear delay stays the same.
const mic = { x: 0, y: 1.46, z: 0 }
const tip = { ...mic, z: -0.4 }
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`)
const forward = shotReflections(mic, right, false, tip)
close(forward[2].delay, far.delay - 0.8 / 343)
close(forward[3].delay, near.delay)
const path = Math.hypot(2 * HALL.wall, 0.4)
close(forward[0].delay, (path - 0.4) / 343)
close(forward[0].pan, -0.8 * 2 * HALL.wall / path)
assert.ok(forward[0].gain < left.gain)
assert.deepEqual(shotReflections(mic, right, true, mic), at(0))

// Offset the pistol below the mic, then roll the camera onto its side.
const low = shotReflections(mic, { x: 0, y: 1, z: 0 }, false, { ...tip, y: mic.y - 0.2 })
close(low[0].pan, -0.8 * 0.2 / Math.hypot(path, 0.2))
close(low[0].delay, (Math.hypot(path, 0.2) - Math.hypot(0.4, 0.2)) / 343)

// The reflected path crosses the middle of an opening even though the
// mic is off-centre. Closed doors still return the full crack.
const besideDoor = { ...mic, z: door.at + 0.2 }
const pastDoor = { ...mic, z: door.at - 0.2 }
close(shotReflections(besideDoor, right, true, pastDoor)[0].gain, forward[0].gain * 0.25)
close(shotReflections(besideDoor, right, false, pastDoor)[0].gain, forward[0].gain)
const endWall = (asylum: boolean) => shotReflections({ ...mic, x: 0.2 }, right, asylum, { ...mic, x: -0.2 })[2]
close(endWall(true).gain, endWall(false).gain * 0.25)

// Even a posed muzzle through the wall stays inside the flash clearance.
const edge = { ...mic, x: FOOTPRINT.x }
const outside = shotReflections(edge, right, true, { ...mic, x: HALL.wall + 0.1 })
close(outside[1].delay, 2 * (HALL.wall - FOOTPRINT.x - 0.22) / 343)
