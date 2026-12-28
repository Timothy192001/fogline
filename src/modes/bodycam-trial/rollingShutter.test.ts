import assert from 'node:assert/strict'
import { SHUTTER, averageTurn, rowSkew, type Turn } from './rollingShutter.ts'

const fov = 83, edge = Math.tan(fov * Math.PI / 360)
const still = { yaw: 0, pitch: 0 }
const { lean, stretch } = rowSkew(still, fov)
assert.ok(Math.abs(lean) + Math.abs(stretch) === 0)

/** Film a point one metre ahead properly: find the row that is being read at
 * the moment the turning lens puts the point on it. */
function film(x: number, y: number, turn: Turn) {
  let row = y, column = x
  for (let i = 0; i < 40; i++) {
    const t = -row / edge * SHUTTER.readout / 2 // the bottom row is read last
    const a = turn.yaw * t, b = turn.pitch * t
    const px = x * Math.cos(a) + Math.sin(a), pz = Math.cos(a) - x * Math.sin(a)
    const py = y * Math.cos(b) - pz * Math.sin(b), depth = pz * Math.cos(b) + y * Math.sin(b)
    column = px / depth
    row = py / depth
  }
  return { column, row }
}
for (const turn of [{ yaw: 2.5, pitch: 0 }, { yaw: -2.5, pitch: 0 }, { yaw: 0, pitch: 1.5 }, { yaw: 0, pitch: -1.5 }]) {
  const s = rowSkew(turn, fov)
  for (const y of [-0.6, -0.3, 0.3, 0.6]) {
    const real = film(0, y, turn)
    assert.ok(Math.abs(real.column - s.lean * y) < 0.004, `${JSON.stringify(turn)} ${y}`)
    assert.ok(Math.abs(real.row - (1 + s.stretch) * y) < 0.006, `${JSON.stringify(turn)} ${y}`)
  }
}
// Panning right leaves the foot of a door frame behind, to the left.
assert.ok(rowSkew({ yaw: -3, pitch: 0 }, fov).lean > 0.03)

// Bounded on any flick, and never enough to fold the picture over.
for (const rate of [40, -40, 1e6]) {
  const s = rowSkew({ yaw: rate, pitch: rate }, fov)
  assert.ok(Math.abs(s.lean) <= SHUTTER.most && Math.abs(s.stretch) <= SHUTTER.most)
}

// A steady pan leans the same at any frame rate, and stands up straight after.
for (const rate of [15, 30, 60, 144]) {
  let turn: Turn = still
  for (let t = 0; t < 0.4; t += 1 / rate) turn = averageTurn(turn, { yaw: 3, pitch: 0 }, 1 / rate)
  assert.ok(Math.abs(turn.yaw - 3) < 1e-3)
  for (let t = 0; t < 0.15; t += 1 / rate) turn = averageTurn(turn, still, 1 / rate)
  assert.ok(Math.abs(turn.yaw) < 0.02)
  assert.equal(averageTurn(turn, { yaw: 9, pitch: 9 }, 0), turn) // paused
}
