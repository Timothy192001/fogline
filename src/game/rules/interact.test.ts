import assert from 'node:assert/strict'
import { pickUsable, holdStep } from './interact.ts'

// two things in reach: one ahead (-z), one to the right (+x); looking ahead picks the first, looking right the second
const list = [{ x: 0, z: -1, ok: true }, { x: 1, z: 0, ok: true }, { x: 0, z: 1, ok: false }]
assert.equal(pickUsable(list, 0, 0, 0, -1), 0)
assert.equal(pickUsable(list, 0, 0, 1, 0), 1)
assert.equal(pickUsable(list, 0, 0, 0, 1), 1, 'the one behind is not usable: the one to the side beats the one behind you')
assert.equal(pickUsable([], 0, 0, 0, -1), -1)
// hold: 1.5 s to finish
let p = 0, done = false
for (let i = 0; i < 14 && !done; i++) ({ progress: p, done } = holdStep(p, true, 1.5, 0.1))
assert.equal(done, false)
;({ progress: p, done } = holdStep(p, true, 1.5, 0.1))
assert.equal(done, true)
assert.equal(holdStep(0.5, false, 1.5, 0.1).progress, 0, 'letting go resets')
assert.equal(holdStep(0, true, 0, 0.1).done, true, 'no hold: a press uses it')
console.log('interact tests passed')
