import assert from 'node:assert/strict'
import { GUNS } from './guns.ts'
import { MEDALS } from './medals.ts'
import { LOADOUT, LOAD_SLOTS, STANDARD, anyUnlocked, cleanLoadout, lockedWhy, startGuns } from './loadout.ts'

// every choice is a real gun, every medal a real medal; the standard kit is the rifle and the revolver
for (const s of LOAD_SLOTS) for (const c of LOADOUT[s]) {
  assert.ok(c.id in GUNS, c.id)
  if (c.medal) assert.ok(MEDALS.some((m) => m.id === c.medal), c.medal)
}
assert.deepEqual(STANDARD, { long: 'rifle', side: 'pistol' })

// locks: best round and medals
assert.equal(lockedWhy('long', 'rifle', 0, []), '')
assert.equal(lockedWhy('long', 'shotgun', 7, []), 'hold 8 rounds')
assert.equal(lockedWhy('long', 'shotgun', 8, []), '')
assert.equal(lockedWhy('long', 'scoped', 50, []), 'earn Dead Eye')
assert.equal(lockedWhy('long', 'scoped', 0, ['dead_eye']), '')
assert.equal(lockedWhy('side', 'shotgun', 99, []), 'not a choice') // a long gun is no sidearm
assert.equal(anyUnlocked(0, []), false)
assert.equal(anyUnlocked(5, []), true) // the self-loading pistol
assert.equal(anyUnlocked(0, ['twenty']), true)

// the saved choice made safe
assert.deepEqual(cleanLoadout(null, 0, []), STANDARD)
assert.deepEqual(cleanLoadout({ long: 'shotgun', side: 'semi' }, 10, []), { long: 'shotgun', side: 'semi' })
assert.deepEqual(cleanLoadout({ long: 'shotgun', side: 'semi' }, 4, []), STANDARD) // locked again (a wiped best): standard
assert.deepEqual(cleanLoadout({ long: 'coil', side: 7 }, 99, ['dead_eye', 'twenty']), STANDARD) // not choices

// what a game starts with
assert.equal(startGuns(STANDARD, false), null)
assert.deepEqual(startGuns({ long: 'smg', side: 'pistol' }, false), ['smg', 'pistol'])
assert.equal(startGuns({ long: 'smg', side: 'pistol' }, true), null) // the Daily Challenge: the same kit for everyone
console.log('loadout tests passed')
