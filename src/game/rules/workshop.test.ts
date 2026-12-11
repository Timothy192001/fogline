import assert from 'node:assert/strict'
import { WORKSHOP, wearShot, wearBlow, repairCost, kitRepair, condWord, Wear } from './workshop.ts'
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
