import assert from 'node:assert/strict'
import { DEAD_IDS, MODERN_DEAD, deadHp, armourShare, listenerHears, listenerGrab, ARMOUR } from './dead.ts'
import { MODERN } from '../../genre/eras.ts'

assert.equal(DEAD_IDS.length, 9)
assert.equal(deadHp('walker'), 150)
assert.equal(deadHp('nightrunner'), 400)
assert.ok(deadHp('armoured') > deadHp('walker'))
// the era pack's kinds and specials all exist here
for (const k of [...MODERN.zombieKinds, ...MODERN.specials]) assert.ok(k.id in MODERN_DEAD, k.id)
assert.equal(MODERN_DEAD.bulwark.logic, 'mudborn')
// armour: front blocked, back and legs open
assert.equal(armourShare(0, 'body'), ARMOUR.frontShare)
assert.equal(armourShare(0.9, 'head'), ARMOUR.frontShare)
assert.equal(armourShare(Math.PI, 'body'), 1)
assert.equal(armourShare(-Math.PI * 0.8, 'body'), 1)
assert.equal(armourShare(0, 'limb'), 1)
assert.equal(armourShare(Math.PI * 4, 'body'), ARMOUR.frontShare)
// listener
assert.ok(listenerHears({ x: 0, z: 0 }, { x: 30, z: 0, radius: 120, loudness: 0.9 }))
assert.equal(listenerHears({ x: 0, z: 0 }, { x: 30, z: 0, radius: 6, loudness: 0.3 }), false)
assert.deepEqual(listenerGrab(0), { dead: true, knivesLeft: 0 })
assert.deepEqual(listenerGrab(2), { dead: false, knivesLeft: 1 })
console.log('dead ok')
