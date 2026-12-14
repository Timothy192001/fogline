import assert from 'node:assert/strict'
import { MASS_SWARM, massSize, massMakeup, massFrom } from './swarm.ts'
import { roundSize } from './rounds.ts'

assert.ok(massSize(1) >= 70, 'a big first wave')
assert.ok(massSize(10) > 5 * roundSize(10))
for (let n = 1; n < 30; n++) assert.ok(massSize(n + 1) >= massSize(n), 'never smaller')
assert.deepEqual(massMakeup(['a', 'b'], 5), ['a', 'b', 'a', 'b', 'a'])
assert.deepEqual(massMakeup([], 5), [])
assert.equal(massFrom(0, true), 'flank')
assert.equal(massFrom(MASS_SWARM.flankShare + 0.01, true), 'behind')
assert.equal(massFrom(MASS_SWARM.flankShare + 0.01, false), 'front')
assert.equal(massFrom(0.99, true), 'front')
console.log('mass swarm ok')
