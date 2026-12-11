import assert from 'node:assert/strict'
import { KITCHEN, foodMul, bedShort, rumToday } from './kitchen.ts'
import { nightCost } from './supplies.ts'

// the kitchen lowers food use, more with each level
{
  const f = [0, 1, 2, 3].map((lv) => nightCost(25, 0, 0, foodMul(lv)).food)
  assert.equal(f[0], 25)
  for (let i = 1; i < f.length; i++) assert.ok(f[i] < f[i - 1], `${f}`)
  assert.equal(foodMul(9), KITCHEN.foodMul[3]); assert.equal(foodMul(-1), 1)
  assert.equal(nightCost(10, 5, 1).food, 10, 'no kitchen given: as before')
}
// beds: the line's own dugouts, then what's built; never a negative shortage
assert.equal(bedShort(25, 0), 25 - KITCHEN.startBeds)
assert.equal(bedShort(25, 8 + 3), 25 - KITCHEN.startBeds - 11)
assert.equal(bedShort(5, 0), 0)
// rum from level 2, only with food to spare
assert.equal(rumToday(1, 50), 0); assert.equal(rumToday(2, 50), KITCHEN.rumPerDay); assert.equal(rumToday(3, 0), 0)
console.log('kitchen ok')
