import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { rollBlock, searchContainer, rucksackOf, searchedIds, applySearched, LOOT_IDS, MODERN_LOOT, SCAVENGE } from './scavenge.ts'
import { BLOCK_IDS } from './outposts.ts'

assert.equal(LOOT_IDS.length, 12)
for (const b of BLOCK_IDS) {
  const cs = rollBlock(b, seeded(7))
  assert.ok(cs.length >= 6 && cs.length <= 10)
  assert.deepEqual(rollBlock(b, seeded(7)), cs) // seeded: same every load
}
// bias: the police block has far more ammo than the grocer
const count = (b: 'police' | 'grocer', id: string) => { let n = 0; for (let s = 1; s < 200; s++) for (const c of rollBlock(b, seeded(s))) n += c.items.filter((i) => i === id).length; return n }
assert.ok(count('police', 'ammo') > count('grocer', 'ammo') * 2)
assert.ok(count('grocer', 'tins') > count('police', 'tins') * 2)

// search once, no respawn
const c = { id: 'x', block: 'grocer' as const, items: ['tins', 'tins', 'pills'] as const, searched: false }
const r = searchContainer(c as never, 'careful')
assert.deepEqual(r.stock, { food: 2, medicine: 1 })
assert.equal(r.secs, 4)
assert.deepEqual(searchContainer(c as never, 'quick').items, [])
assert.deepEqual(searchContainer({ ...c, searched: false } as never, 'quick', 1.5).stock, { food: 3, medicine: 1.5 })

assert.equal(rucksackOf({ food: 4.9 }), null)
assert.equal(rucksackOf({ food: 1, materials: SCAVENGE.rucksackWorth }), 'materials')
assert.ok(MODERN_LOOT.rifle.rare)

// save searched flags
const cs = rollBlock('school', seeded(1))
cs[0].searched = true; cs[2].searched = true
const again = rollBlock('school', seeded(1))
applySearched(again, searchedIds(cs))
assert.deepEqual(again, cs)
console.log('scavenge ok')
