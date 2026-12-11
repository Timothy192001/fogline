import assert from 'node:assert/strict'
import { statusIcons, STATUS_TIP, STATUS_IDS } from './status.ts'

const fine = { bleed: 0, rot: -1, needs: { hunger: 20, thirst: 20, tired: 20 }, nerve: 80, gas: 0, winded: 0 }
// nothing to show when all is well (and in Hold the Line with no needs)
assert.deepEqual(statusIcons(fine), [])
assert.deepEqual(statusIcons({ ...fine, needs: null }), [])
// levels
assert.deepEqual(statusIcons({ ...fine, bleed: 0.25 }), [{ id: 'bleeding', level: 1 }])
assert.deepEqual(statusIcons({ ...fine, bleed: 0.5 }), [{ id: 'bleeding', level: 2 }])
assert.deepEqual(statusIcons({ ...fine, bleed: 1.5 }), [{ id: 'bleeding', level: 3 }])
assert.deepEqual(statusIcons({ ...fine, rot: 0 }), [{ id: 'rot', level: 1 }])
assert.deepEqual(statusIcons({ ...fine, rot: 0.7 }), [{ id: 'rot', level: 3 }])
assert.deepEqual(statusIcons({ ...fine, needs: { hunger: 60, thirst: 85, tired: 99 } }), [{ id: 'hungry', level: 1 }, { id: 'thirsty', level: 2 }, { id: 'tired', level: 3 }])
assert.deepEqual(statusIcons({ ...fine, nerve: 50 }), [{ id: 'shaken', level: 1 }])
assert.deepEqual(statusIcons({ ...fine, nerve: 10 }), [{ id: 'shaken', level: 3 }])
assert.deepEqual(statusIcons({ ...fine, gas: 0.01 }), [])
assert.deepEqual(statusIcons({ ...fine, gas: 0.5 }), [{ id: 'gassed', level: 2 }])
assert.deepEqual(statusIcons({ ...fine, winded: 0.1 }), [])
assert.deepEqual(statusIcons({ ...fine, winded: 1 }), [{ id: 'winded', level: 3 }])
// every one has a tip
for (const id of STATUS_IDS) assert.ok(STATUS_TIP[id].length > 5, id)
console.log('status ok')
