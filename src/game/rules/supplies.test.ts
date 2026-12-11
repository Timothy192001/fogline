import assert from 'node:assert/strict'
import { SUPPLIES, SUPPLY_IDS, startStock, nightCost, spendNight, nightsLeft, worthOf, addStock, loadStock } from './supplies.ts'
import { ITEMS } from '../inventory.ts'

// every item that's worth something is a real item
for (const id of Object.keys(SUPPLIES.worth)) assert.ok(id in ITEMS, id)
// a night with 25 men and 80 kills: food and fuel down, ammunition down by men and kills
{
  const c = nightCost(25, 80, 3)
  assert.deepEqual(c, { food: 25, medicine: 3, ammo: 25 * SUPPLIES.ammoPerMan + 80 * SUPPLIES.ammoPerKill, materials: 0, fuel: SUPPLIES.fuelPerNight })
  const { stock, short } = spendNight(startStock(), c)
  assert.equal(stock.food, SUPPLIES.start.food - 25); assert.equal(stock.fuel, SUPPLIES.start.fuel - SUPPLIES.fuelPerNight)
  assert.deepEqual(short, [])
}
// running short: never below 0, and reported
{
  const { stock, short } = spendNight({ food: 3, medicine: 0, ammo: 10, materials: 5, fuel: 1 }, nightCost(10, 0, 1))
  assert.equal(stock.food, 0); assert.equal(stock.fuel, 0); assert.equal(stock.ammo, 0)
  assert.deepEqual(short.sort(), ['ammo', 'food', 'fuel', 'medicine'])
}
// days left
assert.equal(nightsLeft(60, 25), 2); assert.equal(nightsLeft(10, 0), Infinity); assert.equal(nightsLeft(0, 2), 0)
// handing in finds: supplies go up; things that aren't supplies are left alone
{
  const { add, used } = worthOf([{ id: 'ration', n: 4 }, { id: 'petrol', n: 2 }, { id: 'rifleRounds', n: 30 }, { id: 'manual', n: 1 }, { id: 'bandage', n: 4 }])
  assert.deepEqual(add, { food: 4, medicine: 1, ammo: 30, materials: 0, fuel: 2 })
  assert.deepEqual(used.map((u) => u.id), ['ration', 'petrol', 'rifleRounds', 'bandage'])
  const s = addStock(startStock(), add)
  assert.equal(s.food, SUPPLIES.start.food + 4)
}
// save round trip; an old save without supplies starts with the starting stock
{
  const s = addStock(startStock(), { food: -10 })
  assert.deepEqual(loadStock(JSON.parse(JSON.stringify(s))), s)
  assert.deepEqual(loadStock(undefined), startStock())
  assert.equal(loadStock({ food: 'x', ammo: -5 }).food, 0)
  for (const k of SUPPLY_IDS) assert.ok(loadStock({})[k] === 0)
}
console.log('supplies tests passed')
