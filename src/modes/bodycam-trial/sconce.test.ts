import assert from 'node:assert/strict'
import { sconceGeometry } from './sconce.ts'

const { position, color, index } = sconceGeometry()
assert.equal(color.length, position.length)
assert.ok(color.every(c => Number.isFinite(c) && c >= 0))

// The shade keeps its original clearance. Its centre should feed bloom,
// with a brighter bulb inside and dark bindings at both open ends.
const cloth: number[] = [], bulb: number[] = [], rims: number[] = []
for (let i = 0; i < position.length; i += 3) {
  const radius = Math.hypot(position[i], position[i + 2])
  const y = position[i + 1]
  assert.ok(radius <= 0.13001 && Math.abs(y) <= 0.1)
  if (Math.abs(y) === 0.1) rims.push(color[i])
  if (y === 0) {
    assert.ok(color[i] > color[i + 1] && color[i + 1] > color[i + 2])
    const ring = radius < 0.05 ? bulb : cloth
    ring.push(color[i])
  }
}
assert.ok(rims.length > 0 && Math.max(...rims) < Math.min(...cloth))
assert.ok(Math.min(...cloth) > 1 && Math.max(...cloth) < Math.min(...bulb))
assert.ok(bulb.length > 0 && new Set(cloth).size > 1)

// Only the shade hems and the hidden bottom of the socket may be open.
// A missing wraparound face would leave a vertical edge without a mate.
const edges = new Set<string>()
for (let i = 0; i < index.length; i++) {
  const a = index[i], b = index[i % 3 === 2 ? i - 2 : i + 1]
  assert.ok(a !== b && a >= 0 && a < position.length / 3)
  if (!edges.delete(`${b},${a}`)) edges.add(`${a},${b}`)
}
const openings = new Set<number>()
for (const edge of edges) {
  const [a, b] = edge.split(',').map(Number)
  const y = position[a * 3 + 1]
  assert.equal(y, position[b * 3 + 1])
  openings.add(y)
}
assert.deepEqual([...openings].sort((a, b) => a - b), [-0.1, -0.074, 0.1])
