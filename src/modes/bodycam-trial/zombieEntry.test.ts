import assert from 'node:assert/strict'
import { upright } from './zombieEntry.ts'

// A live one, and one still behind a wall on its way in, are both on their feet.
assert.equal(upright({ alive: true }), true)
assert.equal(upright({ alive: false, hidden: true } as { alive: boolean }), true)
// Only one that is neither is a body on the floor.
assert.equal(upright({ alive: false }), false)
assert.equal(upright({ alive: false, hidden: false } as { alive: boolean }), false)
console.log('zombieEntry: ok')
