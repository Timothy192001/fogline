import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { ceilingPatch } from './flashBounce.ts'

const at = (x: number, z: number, y = 1.22) => ceilingPatch({ x, y, z })

// Away from walls the patch travels directly above the shot. The open
// double doors have a continuous ceiling through to the far wing.
const centre = at(0, 0)
assert.ok(centre.gain > 0.3 && centre.gain < 0.45)
for (const z of [3, -2, HALL.far, HALL.far - 1]) {
  assert.deepEqual(at(0.8, z), { x: 0.8, y: HALL.height, z, gain: centre.gain })
}

// Less of the lit plaster remains near an edge, and still less at a corner.
const left = at(-HALL.wall, 0), right = at(HALL.wall, 0)
assert.ok(right.x < HALL.wall && right.x > 1)
assert.equal(left.x, -right.x)
assert.equal(left.gain, right.gain)
assert.ok(right.gain > 0 && right.gain < centre.gain)
const corner = at(HALL.wall, HALL.near)
assert.ok(corner.z < HALL.near && corner.gain > 0 && corner.gain < right.gain)

// A higher muzzle lights more of the ceiling, bounded even at contact.
let last = 0
for (let i = 0; i <= 100; i++) {
  const { gain } = at(0, 0, HALL.height * i / 100)
  assert.ok(gain > last && gain <= 2)
  last = gain
}
