import assert from 'node:assert/strict'
import { DUGOUT, dugoutFloor, stairY, underRoof, stairCut } from './dugout.ts'
import { NET } from './trenchnet.ts'

// the stairs start level with the support trench floor and end on the room floor
assert.equal(stairY(DUGOUT.stair.z0), NET.floor)
assert.equal(stairY(DUGOUT.stair.z1), DUGOUT.stair.bottom)
// no step anywhere along them is taller than a walker can climb
for (let z = DUGOUT.stair.z0; z < DUGOUT.stair.z1; z += 0.1) assert.ok(Math.abs(stairY(z + 0.1) - stairY(z)) < 0.62)
assert.equal(dugoutFloor(DUGOUT.x, 47), DUGOUT.stair.bottom)
assert.equal(dugoutFloor(DUGOUT.x + 2, 42), null) // beside the stairs: solid earth
assert.equal(dugoutFloor(0, 47), null)
assert.ok(underRoof(-12, 46) && !underRoof(-12, 41.5))
// head room under the roof: at the doorway and in the room
const atDoor = stairY(DUGOUT.doorZ)
assert.ok(DUGOUT.room.ceil - DUGOUT.stair.bottom >= 2)
assert.ok(atDoor + 1.9 < 0) // the doorway's roof is below the ground
assert.ok(DUGOUT.slots.bench[0] > DUGOUT.room.x0 && DUGOUT.slots.tonic[0] < DUGOUT.room.x1)
assert.equal(stairCut().z1, DUGOUT.doorZ)
console.log('dugout tests passed')
