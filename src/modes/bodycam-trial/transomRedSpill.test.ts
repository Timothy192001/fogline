import assert from 'node:assert/strict'
import { spillPlacement, spillPower, spillRed } from './transomRedSpill.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

// Extremal vertices from the optional transom's stock format. Keep the
// cross rails (whose backs intersect the plate) and rivets in the batch.
function sheet(front = -7.986, barBack = -7.9585) {
  const points: number[] = [], stock: number[] = []
  function vertex(x: number, y: number, z: number, across: number, half: number) {
    points.push(x, y, z)
    stock.push(across, half)
  }
  for (const side of [-1, 1]) {
    const rail = side < 0 ? 2.969 : 3.34
    vertex(0, rail, -7.9005, 0, 0.0105)
    for (const end of [-1, 1]) {
      vertex(end * 0.985, rail + side * 0.022, -7.991, side * 0.022, 0.022)
      vertex(end * 0.979, side < 0 ? 2.953 : 3.356, front, 0, 0)
      vertex(end * 0.979, side < 0 ? 2.953 : 3.356, -8, 0, 0)
    }
    for (let i = -7; i <= 7; i++) {
      const x = i * 0.135 + side * 0.011
      vertex(x, rail - side * 0.021, barBack, side * 0.011, 0.018)
      vertex(x, rail - side * 0.021, -7.9195, side * 0.011, 0.018)
    }
  }
  return [new Float32Array(points), new Float32Array(stock)] as const
}

const fit = spillPlacement(...sheet())
if (!fit) throw new Error('Expected space between the backing and the bars')
near(fit.y - fit.height / 2, 2.991)
near(fit.y + fit.height / 2, 3.318)
assert.ok(fit.z > -7.986 && fit.z < -7.9585)
assert.ok(fit.width / 2 < 6 * 0.135 && fit.width / 2 > 4 * 0.135)
const shifted = spillPlacement(...sheet(-7.98))
if (!shifted) throw new Error('Expected clearance after shifting the plate')
near(shifted.z - fit.z, 0.006)

// No free-floating red if the backing, stock data or air gap is absent.
const [p, uv] = sheet()
assert.equal(spillPlacement([], []), undefined)
assert.equal(spillPlacement(p, uv.subarray(2)), undefined)
assert.equal(spillPlacement(p, uv.map(() => 0)), undefined)
assert.equal(spillPlacement(p, uv.map(n => n === 0 ? 0.001 : n)), undefined)
assert.equal(spillPlacement(...sheet(-7.986, -7.987)), undefined)
assert.equal(spillPlacement(...sheet(-7.986, -7.985)), undefined)
p[2] = NaN
assert.equal(spillPlacement(p, uv), undefined)

// Sample between bars as seen from six metres, including the small
// perspective difference between the iron face and the sheet behind it.
const atGap = (i: number) => {
  const x = (i + 0.5) * 0.135 * (-2 - fit.z) / (-2 + 7.9195)
  return spillRed(0.5 + x / fit.width, 1 / 3)
}
assert.ok(atGap(0) > 0.06 && atGap(0) < 0.12)
for (let i = 0; i < 7; i++) {
  near(atGap(i), atGap(-i - 1))
  if (i > 0) assert.ok(atGap(i) < atGap(i - 1))
}
assert.ok(atGap(4) < atGap(0) / 5)
near(atGap(6), 0)
for (let i = 0; i <= 32; i++) {
  const t = i / 32
  near(spillRed(0, t) + spillRed(1, t) + spillRed(t, 0) + spillRed(t, 1), 0)
}
assert.ok(spillRed(0.5, 1 / 3) > spillRed(0.5, 0.5))
assert.ok(spillRed(0.5, 0.5) > spillRed(0.5, 0.75))

// The order-80 filament has already squared the drive. A half-powered
// pilot gives quarter light. Cut and restore in consecutive frames.
for (const red of [1, 0.25, 0.0036, 0, 1]) near(spillPower(red) * atGap(0), red * atGap(0))
for (const invalid of [-1, NaN, Infinity]) assert.equal(spillPower(invalid), 0)
assert.equal(spillPower(2), 1)
