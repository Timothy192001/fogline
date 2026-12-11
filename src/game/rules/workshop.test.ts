import assert from 'node:assert/strict'
import { WORKSHOP, wearShot, wearBlow, repairCost, kitRepair, condWord, Wear, wearMul, jamChance, breakChance } from './workshop.ts'
import { MOD_ORDER } from './mods.ts'
import { ITEMS } from '../inventory.ts'

// wear: shots and blows take a little, never below 0; the rifle butt doesn't wear
{
  let c = 1
  for (let i = 0; i < 100; i++) c = wearShot(c, 'rifle')
  assert.ok(Math.abs(c - (1 - 100 * WORKSHOP.wear.rifle)) < 1e-9)
  assert.equal(wearShot(0.001, 'rifle'), 0)
  assert.equal(wearShot(1, 'nonsense'), 1 - WORKSHOP.wearDefault)
  assert.equal(wearBlow(1, 'butt'), 1)
  assert.equal(wearBlow(1, 'club'), 1 - WORKSHOP.meleeWear.club)
}
// repairs: none without a Workshop, cheaper each level, nothing to pay on a new gun
{
  assert.equal(repairCost(0.5, 0), null)
  assert.equal(repairCost(1, 1), null)
  const c = [1, 2, 3].map((lv) => repairCost(0.4, lv)!)
  assert.deepEqual(c, [6, 5, 3])
  for (let i = 1; i < c.length; i++) assert.ok(c[i] <= c[i - 1])
  assert.equal(repairCost(0.99, 1), 1, 'a scratch still costs one')
  assert.equal(kitRepair(0.3), 0.3 + WORKSHOP.kit); assert.equal(kitRepair(0.9), 1)
  assert.equal(condWord(0.9), 'good'); assert.equal(condWord(0.1), 'falling apart')
}
// every mod has a recipe made of real items
for (const m of MOD_ORDER) { const r = WORKSHOP.mods[m]; assert.ok(r && r.materials > 0, m); for (const [it, n] of r.items) assert.ok(ITEMS[it] && n > 0, m) }
// the record of wear: new things aren't stored, save round trip, junk dropped
{
  const w = new Wear()
  assert.equal(w.get('gun:rifle'), 1)
  w.set('gun:rifle', 0.62); w.set('melee:club', 1.3); w.set('gun:pistol', -2)
  assert.deepEqual(w.toJSON(), { 'gun:rifle': 0.62, 'gun:pistol': 0 })
  const v = new Wear(); v.load({ ...w.toJSON(), 'x': 0.5, 'gun:mg': 'bad' }); assert.deepEqual(v.toJSON(), w.toJSON())
  v.load(null); assert.deepEqual(v.toJSON(), {})
}
console.log('workshop ok')

// Step 73: rain and mud wear faster; worn guns jam and worn blades snap, never above the line
assert.equal(wearMul(1, false), 1)
assert.ok(Math.abs(wearMul(1.5, true) - 1.5 * WORKSHOP.mudWear) < 1e-9)
assert.ok(Math.abs((1 - wearShot(1, 'rifle', 2)) - 2 * WORKSHOP.wear.rifle!) < 1e-9)
assert.ok(Math.abs((1 - wearBlow(1, 'bayonet', 1.5)) - 1.5 * WORKSHOP.meleeWear.bayonet!) < 1e-9)
assert.equal(jamChance(1), 0); assert.equal(jamChance(WORKSHOP.jamBelow), 0)
assert.ok(jamChance(0.15) > 0 && jamChance(0.15) < jamChance(0.05))
assert.equal(jamChance(0), WORKSHOP.jamMax)
assert.equal(breakChance(0.5), 0); assert.ok(breakChance(0.1) > 0); assert.equal(breakChance(0), 1)
// a rifle in the rain, in the mud: a fresh one goes ~180 shots before it can jam
{ let c = 1, n = 0; const m = wearMul(1.5, true); while (c >= WORKSHOP.jamBelow) { c = wearShot(c, 'rifle', m); n++ } assert.ok(n > 120 && n < 200, `shots ${n}`) }
