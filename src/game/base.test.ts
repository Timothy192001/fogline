import assert from 'node:assert/strict'
import { BASE, FACILITY_IDS, newBase, slotCount, slotSize, whyNot, order, finishWork, upkeep, levels, beds, jobs, loadBase, nextCost } from './base.ts'
import { startStock } from './rules/supplies.ts'

// slot limits: 6 small, 3 large, kept apart along the support trench
assert.equal(BASE.slots.small.length, 6); assert.equal(BASE.slots.large.length, 3); assert.equal(slotCount(), 9)
{
  const all = [...BASE.slots.small.map(([x]) => [x, 0.8]), ...BASE.slots.large.map(([x]) => [x, 1.75])].sort((a, b) => a[0] - b[0])
  for (let i = 1; i < all.length; i++) assert.ok(all[i][0] - all[i][1] >= all[i - 1][0] + all[i - 1][1] - 1e-9, `slots ${all[i - 1][0]} and ${all[i][0]} overlap`)
}
// every facility has 3 levels, a cost for each, and fits one slot size
for (const id of FACILITY_IDS) {
  const f = BASE.facilities[id]
  assert.equal(f.levels.length, 3, id)
  for (const l of f.levels) assert.ok(Object.values(l.cost).some((v) => (v ?? 0) > 0), `${id} costs something`)
}

const rich = () => ({ ...startStock(), materials: 200, medicine: 50, fuel: 50 })

// building: pays, is under way tonight, finished at dawn; the wrong size or a full slot refuses
{
  let b = newBase(), s = rich()
  const large = BASE.slots.small.length
  assert.equal(whyNot(b, 0, s, 'workshop'), 'Needs a large slot')
  assert.equal(whyNot(b, large, s, 'kitchen'), 'Needs a small slot')
  assert.equal(whyNot(b, 0, s), 'Nothing to upgrade')
  const r = order(b, large, s, 'workshop')!
  b = r.base; s = r.stock
  assert.equal(s.materials, 200 - BASE.facilities.workshop.levels[0].cost.materials!)
  assert.deepEqual(b.slots[large], { id: 'workshop', level: 0, next: 1 })
  assert.deepEqual(jobs(b), [large])
  assert.equal(levels(b).workshop, undefined, 'not usable until it is built')
  assert.equal(whyNot(b, large, s), 'Already being built tonight')
  assert.equal(whyNot(b, large, s, 'aidPost'), 'Something already stands there')
  const f = finishWork(b); b = f.base
  assert.deepEqual(f.done, [large]); assert.equal(levels(b).workshop, 1); assert.deepEqual(jobs(b), [])
  // upgrade to 2 then 3, then it's full
  for (const lv of [2, 3]) { const u = order(b, large, s)!; b = finishWork(u.base).base; s = u.stock; assert.equal(levels(b).workshop, lv) }
  assert.equal(whyNot(b, large, s), 'Fully built'); assert.equal(nextCost(b, large), null)
}

// can't afford it: nothing changes
{
  const b = newBase(), s = { ...startStock(), materials: 3 }
  assert.equal(whyNot(b, 0, s, 'kitchen'), 'Not enough materials')
  assert.equal(order(b, 0, s, 'kitchen'), null)
  assert.deepEqual(b, newBase())
}

// upkeep counts finished levels only; beds add up
{
  let b = newBase(), s = rich()
  for (const [i, id] of [[0, 'kitchen'], [1, 'shelter'], [6, 'aidPost'], [7, 'bunks']] as const) { const r = order(b, i, s, id)!; b = r.base; s = r.stock }
  assert.deepEqual(upkeep(b), { food: 0, medicine: 0, ammo: 0, materials: 0, fuel: 0 })
  b = finishWork(b).base
  const u = upkeep(b)
  assert.equal(u.fuel, BASE.facilities.kitchen.levels[0].upkeep.fuel)
  assert.equal(u.medicine, BASE.facilities.aidPost.levels[0].upkeep.medicine)
  assert.equal(beds(b), BASE.beds.bunks![0] + BASE.beds.shelter![0])
  assert.deepEqual(levels(b), { kitchen: 1, shelter: 1, aidPost: 1, bunks: 1 })
}

// save round trip; bad saves are cleaned up
{
  let b = newBase(); const r = order(b, 2, rich(), 'shelter')!; b = finishWork(r.base).base
  assert.deepEqual(loadBase(JSON.parse(JSON.stringify(b))), b)
  assert.deepEqual(loadBase(null), newBase())
  const bad = loadBase({ slots: [{ id: 'workshop', level: 1, next: 0 }, { id: 'nope', level: 1 }, { id: 'kitchen', level: 9, next: 4 }, { id: 'shelter', level: 0, next: 0 }] })
  assert.equal(bad.slots[0], null, 'a large facility in a small slot is dropped')
  assert.equal(bad.slots[1], null)
  assert.deepEqual(bad.slots[2], { id: 'kitchen', level: 3, next: 0 })
  assert.equal(bad.slots[3], null)
  assert.equal(slotSize(8), 'large')
}
console.log('base ok')
