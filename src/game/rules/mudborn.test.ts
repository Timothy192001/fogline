import assert from 'node:assert/strict'
import { MUDBORN, bossMakeup, isBossRound, bossDamage, splashDamage, bombGap, bombAt, lashCatches } from './mudborn.ts'

// round 15, then every 10
assert.deepEqual([14, 15, 16, 25, 35, 30].map(isBossRound), [false, true, false, true, true, false])
// weak spots matter; the mud soaks
assert.ok(bossDamage(100, true) > 100 && bossDamage(100, false) < 50)
assert.ok(bossDamage(100, true) / bossDamage(100, false) >= 8)
// the splash: all of it in the middle, none past the edge
assert.equal(splashDamage(0), MUDBORN.bomb.damage)
assert.ok(splashDamage(1) < MUDBORN.bomb.damage && splashDamage(1) > 0)
assert.equal(splashDamage(MUDBORN.bomb.radius), 0)
// throws faster when hurt
assert.ok(bombGap(0.3) < bombGap(0.9))
// the arc starts and ends where it should and rises in between
assert.deepEqual(bombAt(0, 0, 3, -15, 2, 0, 0, 5), [0, 3, -15])
assert.deepEqual(bombAt(1, 0, 3, -15, 2, 0, 0, 5), [2, 0, 0])
assert.ok(bombAt(0.5, 0, 3, -15, 2, 0, 0, 5)[1] > 5)
// duck behind the parapet and the wire misses
assert.equal(lashCatches(false, false), false)
assert.equal(lashCatches(false, true), true)
assert.equal(lashCatches(true, false), true)
// the wave that comes with it: half, the mix kept
const q = ['a', 'a', 'b', 'a', 'a', 'b', 'a', 'a', 'b', 'c']
assert.equal(bossMakeup(q, 0.5).length, 5)
assert.ok(bossMakeup(q, 0.5).includes('b'))
assert.equal(bossMakeup(['x'], 0.5).length, 1)
console.log('mudborn tests passed')
