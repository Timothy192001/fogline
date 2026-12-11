import assert from 'node:assert/strict'
import { RECIPES, RECIPE_IDS, craft, canMake, craftList, timesCanMake, lacks, pooled } from './crafting.ts'
import { Inventory, ITEMS } from './inventory.ts'

const ALL = { workshop: 3, aidPost: 3, kitchen: 3 }

// every recipe uses and makes real items, in sensible amounts
for (const id of RECIPE_IDS) {
  const r = RECIPES[id]
  assert.ok(ITEMS[r.makes], id); assert.ok(r.n >= 1, id); assert.ok(r.needs.length >= 1, id)
  for (const [it, n] of r.needs) { assert.ok(ITEMS[it], `${id} needs ${it}`); assert.ok(n >= 1, id); assert.notEqual(it, r.makes, id) }
  assert.ok(r.level >= 1 && r.level <= 3, id)
}

// each recipe can be made from exactly the right items (and uses them up)
for (const id of RECIPE_IDS) {
  const r = RECIPES[id], inv = new Inventory()
  for (const [it, n] of r.needs) inv.add(it, n)
  assert.ok(canMake(r, inv, ALL), id)
  assert.equal(craft(id, inv, ALL), true, id)
  assert.equal(inv.count(r.makes), r.n, id)
  for (const [it] of r.needs) assert.equal(inv.count(it), 0, `${id} used up ${it}`)
  assert.equal(craft(id, inv, ALL), false, `${id} again with nothing left`)
}

// one short of anything: nothing changes
for (const id of RECIPE_IDS) {
  const r = RECIPES[id]
  for (let k = 0; k < r.needs.length; k++) {
    const inv = new Inventory()
    r.needs.forEach(([it, n], j) => inv.add(it, j === k ? n - 1 : n))
    const before = JSON.stringify(inv.toJSON())
    assert.equal(craft(id, inv, ALL), false, id)
    assert.equal(JSON.stringify(inv.toJSON()), before, id)
    assert.deepEqual(lacks(r, inv, ALL).items, [[r.needs[k][0], 1]], id)
  }
}

// facilities: simple ones anywhere, the rest need theirs at the right level
{
  const inv = new Inventory()
  inv.add('cloth', 2); inv.add('explosive', 2); inv.add('timer', 1); inv.add('sample', 1); inv.add('medicine', 1)
  assert.equal(craft('bandage', inv, {}), true)
  assert.equal(craft('demoCharge', inv, {}), false)
  assert.equal(lacks(RECIPES.demoCharge, inv, {}).facility, 'Workshop')
  assert.equal(craft('serum', inv, { aidPost: 1 }), false)
  assert.equal(lacks(RECIPES.serum, inv, { aidPost: 1 }).facility, 'Aid Post level 2')
  assert.equal(craft('serum', inv, { aidPost: 2 }), true)
  assert.equal(craft('demoCharge', inv, { workshop: 1 }), true)
  assert.equal(inv.count('demoCharge'), 1)
}

// how many times in a row
{
  const inv = new Inventory()
  inv.add('casings', 35); inv.add('powder', 5); inv.add('lead', 2)
  assert.equal(timesCanMake(RECIPES.rifleRounds, inv, { workshop: 1 }), 2)
  assert.equal(timesCanMake(RECIPES.rifleRounds, inv, {}), 0)
}

// the list: what you can make now first, then the nearest misses, everything listed once
{
  const inv = new Inventory()
  inv.add('wire', 2); inv.add('sack', 1); inv.add('cloth', 1)
  const rows = craftList(inv, {})
  assert.equal(rows.length, RECIPE_IDS.length)
  assert.equal(new Set(rows.map((r) => r.id)).size, RECIPE_IDS.length)
  const now = rows.filter((r) => !r.why).map((r) => r.id)
  assert.deepEqual(now.sort(), ['rag', 'sandbag', 'wireCoil'])
  assert.deepEqual(rows.slice(0, 3).map((r) => r.id).sort(), ['rag', 'sandbag', 'wireCoil'])
  assert.equal(rows[3].id, 'bandage') // one cloth short
  const facIdx = rows.findIndex((r) => r.why.startsWith('Needs a'))
  assert.ok(rows.slice(facIdx).every((r) => r.why.startsWith('Needs a')), 'facility-locked ones last')
}

console.log('crafting ok')

// Step 63: the dump's store and what you carry counted together; the store is used first, the make goes to you
{
  const store = new Inventory(), me = new Inventory()
  store.add('explosive', 1); me.add('explosive', 2); me.add('timer', 1)
  const both = pooled(store, me)
  assert.equal(both.count('explosive'), 3)
  assert.equal(craft('demoCharge', both, { workshop: 1 }), true)
  assert.equal(store.count('explosive'), 0); assert.equal(me.count('explosive'), 1)
  assert.equal(me.count('demoCharge'), 1); assert.equal(store.count('demoCharge'), 0)
}
console.log('crafting pool ok')
