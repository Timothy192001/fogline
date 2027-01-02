import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { buildWardPlasterArch } from './wardPlasterArch.ts'
import { WARD } from './wardWarningLamp.ts'

const { position, index, color, uv } = buildWardPlasterArch()
const count = position.length / 3
assert.equal(color.length, position.length)
assert.equal(uv.length, count * 2)
assert.ok(index.length > 0 && index.length % 3 === 0)
assert.equal(new Set(index).size, count)
assert.ok(color.every(c => Number.isFinite(c) && c > 0))
assert.ok(uv.every(Number.isFinite))

// Compare the full face in elevation. Chips in relief and staining should
// vary between sides even where the shoulder and crown profiles match.
const points = new Map<string, number>()
let bottom = Infinity, top = 0, front = -Infinity
for (let i = 0; i < position.length; i += 3) {
  const [x, y, z] = position.slice(i, i + 3)
  points.set(`${x},${y}`, i)
  assert.ok(Math.abs(x) < HALL.wall)
  assert.ok(z >= HALL.far - 0.003 && z < WARD.trimFront && z < FOOTPRINT.far)
  bottom = Math.min(bottom, y)
  top = Math.max(top, y)
  front = Math.max(front, z)
}
assert.equal(points.size, count)
assert.ok(Math.abs(bottom - HALL.dado) < 1e-8)
assert.ok(top > 3.3 && top < HALL.height - 0.06)
assert.ok(front > HALL.far + 0.03 && front < HALL.far + 0.08)

let chips = 0
for (let i = 0; i < position.length; i += 3) {
  const [x, y, z] = position.slice(i, i + 3)
  const mirror = points.get(`${-x},${y}`)
  if (mirror === undefined) throw new Error(`Missing mirror of ${x},${y}`)
  if (x > 0 && Math.abs(z - position[mirror + 2]) > 0.006) chips++
}
assert.ok(chips > 0)

// Test complete triangle bounds. Even a bridge with both ends clear of the
// doorway mustn't clip the header, the aperture below it or the transom.
const headerHalf = 2.12 / 2, headerTop = 2.85 + 0.17 / 2
const { lens, glassRadius, glassHalfHeight } = WARD
let crown = Infinity, feet = 0
for (let j = 0; j < index.length; j += 3) {
  const [a, b, c] = index.slice(j, j + 3).map(k => 3 * k)
  const ax = position[a], bx = position[b], cx = position[c]
  const ay = position[a + 1], by = position[b + 1], cy = position[c + 1]
  assert.ok((bx - ax) * (cy - ay) - (cx - ax) * (by - ay) > 0, 'must face the corridor')
  const left = Math.min(ax, bx, cx), right = Math.max(ax, bx, cx)
  const low = Math.min(ay, by, cy), high = Math.max(ay, by, cy)
  const outside = Math.max(left, -right)
  assert.ok(outside > headerHalf + 0.012 || low > headerTop + 0.012)
  if (outside <= 0) crown = Math.min(crown, low)
  if (low === bottom) feet |= left > 0 ? 1 : 2

  // Bound every ray from the centre line to the entire glass. The
  // interpolation fraction increases as the eye retreats or the target
  // moves nearer. Include the full depth of both the lens and the mesh.
  const depths = [position[a + 2], position[b + 2], position[c + 2]]
  const tMin = (FOOTPRINT.far - Math.max(...depths)) / (FOOTPRINT.far - lens.z + glassRadius)
  const tMax = (FOOTPRINT.near - Math.min(...depths)) / (FOOTPRINT.near - lens.z - glassRadius)
  const lower = 1.46 + tMin * (lens.y - glassHalfHeight - 1.46)
  const upper = 1.46 + tMax * (lens.y + glassHalfHeight - 1.46)
  assert.ok(outside > tMax * (Math.abs(lens.x) + glassRadius) || low > upper || high < lower)
}
assert.equal(feet, 3)
assert.ok(crown > headerTop + 0.25 && crown < top - 0.1)
