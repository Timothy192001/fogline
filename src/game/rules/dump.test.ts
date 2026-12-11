import assert from 'node:assert/strict'
import { dropOff, DUMP } from './dump.ts'
import { SUPPLIES } from './supplies.ts'

// supplies go to stock, other finds to the store, your kit and the worn pack stay
{
  const d = dropOff([
    { id: 'ration', n: 2 }, { id: 'rifleRounds', n: 20 }, { id: 'cloth', n: 3 }, { id: 'explosive', n: 1 },
    { id: 'bandage', n: 2 }, { id: 'haversack', n: 1 }, { id: 'largePack', n: 1 }, { id: 'petrol', n: 1 }, { id: 'ration', n: 1 },
  ], 'haversack')
  assert.equal(d.add.food, 3 * SUPPLIES.worth.ration.food!)
  assert.equal(d.add.ammo, 20)
  assert.equal(d.add.fuel, 1)
  assert.deepEqual(d.store.map((s) => s.id).sort(), ['cloth', 'explosive', 'largePack'])
  assert.ok(!d.out.some((s) => s.id === 'bandage' || s.id === 'haversack'))
  assert.equal(d.out.find((s) => s.id === 'ration')!.n, 3)
}
// a spare of the worn pack goes in; nothing carried: nothing happens
{
  const d = dropOff([{ id: 'haversack', n: 2 }], 'haversack')
  assert.deepEqual(d.store, [{ id: 'haversack', n: 1 }])
  const e = dropOff([], 'none')
  assert.equal(e.out.length, 0); assert.equal(e.store.length, 0); assert.equal(e.add.food, 0)
}
// everything kept is a real item
for (const id of DUMP.keep) assert.ok(typeof id === 'string' && id.length)
console.log('dump ok')
