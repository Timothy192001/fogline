import assert from 'node:assert/strict'
import { HOWLER, ZOMBIES, howlStun, howlCalls, howlerMove } from './zombies.ts'
import { roundMakeup, specialsIn } from './rounds.ts'

// low health: easy to put down fast
assert.ok(ZOMBIES.hp.howler < ZOMBIES.hp.runner)
// the stun: nothing past 8 m, most right beside it, never more than the max
assert.equal(howlStun(HOWLER.stun.radius), 0)
assert.equal(howlStun(20), 0)
assert.ok(howlStun(1) > howlStun(6) && howlStun(6) > 0)
assert.ok(howlStun(0) <= HOWLER.stun.max && howlStun(-2) <= HOWLER.stun.max)
// it calls 3-6
for (let r = 0; r <= 1; r += 0.05) { const n = howlCalls(r); assert.ok(n >= 3 && n <= 6 && Number.isInteger(n)) }
assert.equal(howlCalls(0), 3)
assert.equal(howlCalls(0.999), 6)
// keeps its distance
assert.equal(howlerMove(60), 'in')
assert.equal(howlerMove(5), 'back')
assert.equal(howlerMove(22), 'hold')
// from round 8 only
assert.equal(roundMakeup(7).filter((k) => k === 'howler').length, 0)
assert.equal(roundMakeup(8).filter((k) => k === 'howler').length, specialsIn(8, 'howler'))
console.log('howler tests passed')
