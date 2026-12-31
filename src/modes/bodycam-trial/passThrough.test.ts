import assert from 'node:assert/strict'
import { PASS, carry, roundPath } from './passThrough.ts'
import { ZOMBIE, makeZombie, place, strike, type Capsule, type Vec } from './zombieBrain.ts'

const from: Vec = [0, 1.2, 0], way: Vec = [0, 0, -1]
const trunk = (z: number, x = 0): Capsule => ({ a: [x, 1, z], b: [x, 1.4, z], radius: 0.165, part: 'torso' })
const head = (z: number): Capsule => ({ a: [0, 1.15, z], b: [0, 1.25, z], radius: 0.13, part: 'head' })
const arm = (z: number): Capsule => ({ a: [-0.3, 1.2, z], b: [0.3, 1.2, z], radius: 0.06, part: 'limb' })
const who = (bodies: [string, Capsule[]][]) => roundPath(from, way, bodies).map(h => `${h.target}:${h.part}`)

// A miss, one body, and one standing off the line are as before.
assert.deepEqual(who([]), [])
assert.deepEqual(who([['a', [trunk(-3, 0.5)]]]), [])
assert.deepEqual(who([['a', [head(-3)]], ['b', [trunk(-4, 0.5)]]]), ['a:head'])
// Two in line both take it, nearest first whatever the order they are kept in.
assert.deepEqual(who([['far', [trunk(-4)]], ['near', [trunk(-3)]]]), ['near:torso', 'far:torso'])
// The first keeps its head shot. The one behind only takes a body shot to the head.
assert.deepEqual(who([['a', [head(-3)]], ['b', [head(-4)]]]), ['a:head', 'b:torso'])
assert.deepEqual(who([['a', [trunk(-3)]], ['b', [arm(-4)]]]), ['a:torso', 'b:limb'])
// One body counts once, however many parts the line crosses.
assert.deepEqual(who([['a', [arm(-2.8), trunk(-3), head(-3.1)]]]), ['a:limb'])
// It stops in the second, and has fallen away long before the end of the hall.
assert.deepEqual(who([['a', [trunk(-2)]], ['b', [trunk(-3)]], ['c', [trunk(-4)]]]), ['a:torso', 'b:torso'])
assert.deepEqual(who([['a', [trunk(-2)]], ['b', [trunk(-2.1 - PASS.reach)]]]), ['a:torso'])
assert.deepEqual(who([['a', [trunk(-2)]], ['b', [trunk(-1.9 - PASS.reach)]]]), ['a:torso', 'b:torso'])
assert.deepEqual(carry([]), [])

// A head shot through the first never kills a fresh one behind it, but it staggers.
const pair = [makeZombie(1), makeZombie(2)]
pair.forEach((o, i) => place(o, 0, -3 - i, 0, 'shamble'))
for (const { target, part } of roundPath(from, way, pair.map(o => [o, [head(o.z)]] as const))) strike(target, part, 0, -1)
assert.deepEqual(pair.map(o => o.mode), ['dead', 'stagger'])
assert.equal(pair[1].health, ZOMBIE.health - 1)

console.log('bodycam pass-through: ok')
