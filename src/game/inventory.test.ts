import assert from 'node:assert/strict'
import { Inventory, ITEMS, ITEM_IDS, INVENTORY, gunsKg, speedFor } from './inventory.ts'

// every item is sensible
for (const id of ITEM_IDS) { const d = ITEMS[id]; assert.ok(d.kg > 0 && d.stack >= 1 && d.name, id) }
// stacking: fills a stack, then starts another
{
  const inv = new Inventory()
  inv.add('bandage', 7); inv.add('bandage', 7)
  assert.deepEqual(inv.stacks, [{ id: 'bandage', n: 10 }, { id: 'bandage', n: 4 }])
  assert.equal(inv.count('bandage'), 14)
  assert.equal(inv.remove('bandage', 5), 5)
  assert.deepEqual(inv.stacks, [{ id: 'bandage', n: 9 }])
  assert.equal(inv.remove('bandage', 50), 9); assert.equal(inv.stacks.length, 0)
  assert.equal(inv.add('bandage', 0), 0); assert.equal(inv.add('bandage', -3), 0)
}
// weight and the limit (the pack raises it)
{
  const inv = new Inventory()
  inv.add('sandbag', 4); inv.add('ration', 2)
  assert.ok(Math.abs(inv.itemsKg - 17) < 1e-9)
  assert.equal(inv.limit, INVENTORY.carry)
  assert.equal(inv.wear('haversack'), false)
  inv.add('largePack'); assert.equal(inv.wear('largePack'), true)
  assert.equal(inv.limit, INVENTORY.carry + INVENTORY.packs.largePack)
  inv.remove('largePack'); assert.equal(inv.pack, 'none'); assert.equal(inv.limit, INVENTORY.carry)
}
// slowed when over, never stopped
{
  assert.equal(speedFor(10, 18), 1); assert.equal(speedFor(18, 18), 1)
  assert.ok(speedFor(20, 18) < 1 && speedFor(20, 18) > 0.85)
  assert.equal(speedFor(500, 18), INVENTORY.minSpeed)
  // a rifle with 60 rounds and a revolver with 42: about 7 kg
  const g = gunsKg([{ id: 'rifle', ammo: 'rifle', rounds: 60 }, { id: 'pistol', ammo: 'pistol', rounds: 42 }])
  assert.ok(g > 6.5 && g < 8, String(g))
}
// grouping and the save round trip
{
  const inv = new Inventory()
  inv.add('wire', 3); inv.add('bandage', 2); inv.add('ration'); inv.add('haversack'); inv.wear('haversack')
  assert.deepEqual(inv.grouped().map((g) => g.type), ['medical', 'food', 'kit', 'material'])
  const back = new Inventory(); back.load(JSON.parse(JSON.stringify(inv.toJSON())))
  assert.deepEqual(back.stacks, inv.stacks); assert.equal(back.pack, 'haversack')
  back.load({ stacks: [{ id: 'nope', n: 3 }, { id: 'wire', n: -1 }, { id: 'rum', n: 2 }], pack: 'largePack' })
  assert.deepEqual(back.stacks, [{ id: 'rum', n: 2 }]); assert.equal(back.pack, 'none')
  back.load(null); assert.equal(back.stacks.length, 0)
}
console.log('inventory tests passed')
