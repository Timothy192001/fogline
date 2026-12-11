import assert from 'node:assert/strict'
import { NEEDS, NEED_IDS, fresh, rise, consume, restDay, needEffects, needWord, loadNeeds } from './needs.ts'

// over a test night they rise as written
{
  let n = fresh()
  for (let t = 0; t < 720; t++) n = rise(n, 1)
  for (const k of NEED_IDS) assert.ok(Math.abs(n[k] - Math.min(100, NEEDS.rested[k] + NEEDS.rise[k] * 12)) < 1e-6, k)
}
// never punishing in under 10 minutes from a fresh start: no health lost at all
{
  let n = fresh()
  for (let t = 0; t < 600; t++) { n = rise(n, 1); assert.equal(needEffects(n).drain, 0, `t=${t}`) }
  assert.ok(needEffects(n).stamina > 0.85, 'only a mild stamina cost after 10 minutes')
}
// eating and drinking bring them down; other items do nothing
{
  const n = { hunger: 80, thirst: 90, tired: 50 }
  assert.equal(consume(n, 'ration')!.hunger, 40)
  assert.equal(consume(n, 'water')!.thirst, 40)
  assert.equal(consume(n, 'bandage'), null)
  assert.equal(consume({ hunger: 10, thirst: 10, tired: 10 }, 'ration')!.hunger, 0, 'never below 0')
}
// the day: fed and a bed bring them back down; without, you start the night worse
{
  assert.deepEqual(restDay(true, 0), fresh())
  const bad = restDay(false, 1), half = restDay(true, 0.5)
  assert.ok(bad.hunger > fresh().hunger && bad.tired > fresh().tired)
  assert.ok(half.tired > fresh().tired && half.tired < bad.tired)
  assert.equal(bad.tired, NEEDS.noBed)
}
// effects: nothing below the threshold, full at 100, health drains only near 100
{
  assert.deepEqual(needEffects(fresh()), { stamina: 1, shake: 0, drain: 0 })
  const max = needEffects({ hunger: 100, thirst: 100, tired: 100 })
  assert.equal(max.stamina, 1 - NEEDS.stamina); assert.equal(max.shake, NEEDS.shake); assert.equal(max.drain, 3 * NEEDS.drain)
  assert.equal(needEffects({ hunger: 96, thirst: 0, tired: 0 }).drain, NEEDS.drain)
}
assert.equal(needWord('thirst', 20), ''); assert.equal(needWord('thirst', 70), 'Thirsty'); assert.equal(needWord('tired', 90), 'Very tired')
assert.deepEqual(loadNeeds({ hunger: 50, thirst: 'x', tired: 300 }), { hunger: 50, thirst: NEEDS.rested.thirst, tired: 100 })
console.log('needs ok')
