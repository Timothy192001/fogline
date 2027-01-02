import assert from 'node:assert/strict'
import { DOORS, HALL, buildAsylum } from './asylum.ts'
import { buildFanlight, fanlightBay, fanlightSeat, hasLintel } from './sideDoorFanlight.ts'

const door = fanlightBay()!
assert.equal(door.side, -1)
assert.equal(door.at, -0.1)
assert.equal(door.ajar, 0)
assert.equal(door.boarded, false)
assert.equal(fanlightBay([...DOORS].reverse()), door)
assert.equal(fanlightBay([]), undefined)
assert.equal(fanlightBay([
  ...DOORS.filter(d => d !== door), { ...door, side: 1 }, { ...door, ajar: 0.01 },
  { ...door, boarded: true }, { ...door, at: HALL.far }, { ...door, at: 0 },
]), undefined)

// Compare with the baked hall as uploaded, including float32 rounding.
// The left half alone, a missing batch or a different header must not fit.
const seat = fanlightSeat(door)
const timber = new Float32Array(buildAsylum().get('wood')!.position)
assert.ok(hasLintel(seat, timber))
assert.ok(!hasLintel(seat, []))
assert.ok(!hasLintel({ ...seat, z: seat.z + 0.3 }, timber))
assert.ok(!hasLintel({ ...seat, y: seat.y + 0.03 }, timber))
assert.ok(!hasLintel(seat, [seat.x, seat.y, seat.z + seat.radius + 0.136]))
assert.equal(seat.x, -HALL.wall)
assert.equal(seat.z, door.at)
assert.ok(Math.abs(seat.y - door.height - 0.145) < 1e-8)
assert.equal(seat.radius, door.width / 2)

for (const radius of [seat.radius, fanlightSeat({ ...door, width: 1.1 }).radius]) {
  const { wood, glass } = buildFanlight(radius)
  const outer = radius + 0.098
  assert.ok(seat.y + outer < HALL.height - 0.12)
  for (const sheet of [wood, glass]) {
    const { position, normal, uv, color, index } = sheet
    assert.equal(index.length % 3, 0)
    assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < position.length))
    assert.equal(normal.length, position.length)
    assert.equal(color.length, position.length)
    assert.equal(uv.length * 3, position.length * 2)
    for (const values of [position, normal, uv, color]) assert.ok(values.every(Number.isFinite))
    let min = Infinity, max = -Infinity, top = 0, bottom = Infinity
    for (let i = 0; i < position.length; i += 3) {
      const x = position[i], y = position[i + 1], z = position[i + 2]
      min = Math.min(min, x)
      max = Math.max(max, x)
      top = Math.max(top, y)
      bottom = Math.min(bottom, y)
      assert.ok(z >= 0 && z <= 0.075, 'between plaster and lintel face')
      assert.ok(Math.hypot(x, y) <= (sheet === wood ? outer : radius) + 1e-8)
      assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-8)
    }
    const r = sheet === wood ? outer : radius
    assert.ok(Math.abs(bottom) < 1e-8 && Math.abs(top - r) < 1e-8)
    assert.ok(Math.abs(min + r) < 1e-8 && Math.abs(max - r) < 1e-8)
  }

  // Each triangle lies inside a single light, including the corners where
  // the horizontal glazing bar meets the circular reveal.
  const areas = Array<number>(6).fill(0)
  const { position, index } = glass
  const half = 0.032, rail = 0.46
  const x = (i: number) => position[index[i] * 3] / radius
  const y = (i: number) => position[index[i] * 3 + 1] / radius
  for (let i = 0; i < index.length; i += 3) {
    const col = x(i) < -1 / 3 ? 0 : x(i) > 1 / 3 ? 2 : 1
    const row = y(i) < rail ? 0 : 1
    for (let j = i; j < i + 3; j++) {
      assert.ok(Math.abs(x(j) - (col - 1) * 2 / 3) <= 1 / 3 + 1e-8)
      assert.ok(Math.abs(Math.abs(x(j)) - 1 / 3) >= half - 1e-8)
      assert.ok((row ? y(j) - rail : rail - y(j)) >= half - 1e-8)
      assert.equal(position[index[j] * 3 + 2], 0.016)
    }
    const area = ((x(i + 1) - x(i)) * (y(i + 2) - y(i)) - (x(i + 2) - x(i)) * (y(i + 1) - y(i))) / 2
    assert.ok(area > 0, 'nondegenerate and facing the hall')
    areas[row * 3 + col] += area
  }
  assert.equal(new Set(glass.color).size, 6)
  // Integrate the true circular aperture independently. Allow for chords,
  // but catch rectangular cutoffs, lost panes and overlapping triangles.
  for (let cell = 0; cell < 6; cell++) {
    const col = cell % 3
    const start = -1 + col * 2 / 3 + (col ? half : 0)
    const stop = -1 + (col + 1) * 2 / 3 - (col === 2 ? 0 : half)
    const step = (stop - start) / 1024
    let expected = 0
    for (let u = start + step / 2; u < stop; u += step) {
      const h = Math.sqrt(1 - u * u)
      expected += step * (cell < 3 ? Math.min(h, rail - half) : Math.max(0, h - rail - half))
    }
    assert.ok(Math.abs(areas[cell] - expected) < 0.0004)
  }
}
