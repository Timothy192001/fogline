import assert from 'node:assert/strict'
import { headSamples, neckLift } from './zombieHeadContact.ts'

const attribute = (rows: number[][]) => ({
  count: rows.length,
  getComponent: (i: number, k: number) => rows[i][k],
})

// The head may be the second influence. Ignore the interior, the torso
// and a lightly weighted collar even when those vertices extend further.
const points = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  [0, 0, 0], [0, -3, 0], [0, -2, 0],
]
const attributes = {
  position: attribute(points),
  skinIndex: attribute(points.map((_, i) => [2, i === 7 ? 5 : 3, 0, 0])),
  skinWeight: attribute(points.map((_, i) => i === 8 ? [0.9, 0.1, 0, 0] : [0.4, 0.6, 0, 0])),
}
assert.deepEqual(headSamples(attributes, 3).sort(), [0, 1, 2, 3, 4, 5])
assert.deepEqual(headSamples(attributes, -1), [])
assert.deepEqual(headSamples(attributes, 9), [])

// One bend must clear the whole profile, even as the contact rolls
// back from the crown toward the ear. All distances are in metres.
const profile = [[0.23, -0.11], [0.095, -0.10], [0.15, -0.09]]
for (const height of [0.065, 0.074, 0.092, 0.11]) {
  const angle = Math.max(...profile.map(([x, y]) => neckLift(height, x, y)))
  const lowest = Math.min(...profile.map(([x, y]) => height + x * Math.sin(angle) + y * Math.cos(angle)))
  assert.ok(Math.abs(lowest - 0.002) < 1e-8)
}
assert.equal(neckLift(0.18, 0.12, -0.10), 0)
assert.equal(neckLift(0.07, 0, -0.11), 0)
assert.equal(neckLift(0.07, -0.03, -0.11), 0)
assert.equal(neckLift(0.025, 0.04, -0.11), 0.55)
