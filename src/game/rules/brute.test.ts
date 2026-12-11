import assert from 'node:assert/strict'
import { BRUTE, ARMOUR_IDS, coverOf, hitArmour, startCharge } from './brute.ts'

// every piece covers a part; the helmet the head, the plate the chest
assert.equal(ARMOUR_IDS.length, 4)
const full = Object.fromEntries(ARMOUR_IDS.map((id) => [id, BRUTE.armour[id].hp]))
assert.equal(coverOf(full, 'head'), 'helmet')
assert.equal(coverOf(full, 'torso'), 'chest')
assert.equal(coverOf(full, 'upperarm_r'), 'pauldron_r')
assert.equal(coverOf(full, 'thigh_l'), null)
// a piece shot off no longer covers
assert.equal(coverOf({ ...full, helmet: 0 }, 'head'), null)
assert.equal(coverOf({}, 'head'), null)
// hits wear it down; through, it falls
assert.deepEqual(hitArmour(100, 30), { left: 70, off: false })
assert.deepEqual(hitArmour(20, 30), { left: 0, off: true })
// the charge: only in range, in the clear, and cooled down
assert.equal(startCharge(8, 0, true), true)
assert.equal(startCharge(8, 1, true), false)
assert.equal(startCharge(8, 0, false), false)
assert.equal(startCharge(1, 0, true), false)
assert.equal(startCharge(40, 0, true), false)
console.log('brute tests passed')
