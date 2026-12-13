import assert from 'node:assert/strict'
import { pickNear, woodSpots } from './scanspots.ts'

const spots = woodSpots(500, 7, 84, 150, [1, 2])
assert.equal(spots.length, 500)
for (const s of spots) {
  assert.ok(Math.max(Math.abs(s.x), Math.abs(s.z)) > 84 && Math.abs(s.x) <= 150 && Math.abs(s.z) <= 150, 'in the wood ring')
  assert.ok(s.s >= 1 && s.s <= 2)
}
// same seed, same wood
assert.deepEqual(woodSpots(5, 7, 84, 150, [1, 2]), spots.slice(0, 5))

const row = [{ x: 0, z: 3, yaw: 0, s: 1 }, { x: 0, z: 10, yaw: 0, s: 1 }, { x: 0, z: -10, yaw: 0, s: 1 }, { x: 0, z: -3, yaw: 0, s: 1 }, { x: 0, z: 40, yaw: 0, s: 1 }]
// looking along +z from the origin, reach 20, keep 5 behind
const got = pickNear(row, 0, 0, 0, 1, 20, 5, 10)
assert.deepEqual(got.map((s) => s.z), [3, -3, 10], 'near first; far ahead and far behind dropped')
assert.equal(pickNear(row, 0, 0, 0, 1, 20, 5, 2).length, 2, 'capped')
console.log('scanspots ok')
