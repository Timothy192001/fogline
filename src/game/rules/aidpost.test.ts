import assert from 'node:assert/strict'
import { AID, healDay, isWounded, treatsBites, loadHealth } from './aidpost.ts'

// injured men heal faster with an Aid Post, each level faster again; full men stay full; the dead stay dead
{
  const hp = [0, 1, 2, 3].map((lv) => healDay(30, 100, lv, true))
  assert.deepEqual(hp, [30 + Math.round(70 * AID.heal[0]), 30 + Math.round(70 * AID.heal[1]), 30 + Math.round(70 * AID.heal[2]), 100])
  for (let i = 1; i < hp.length; i++) assert.ok(hp[i] > hp[i - 1])
  assert.equal(healDay(100, 100, 3, true), 100)
  assert.equal(healDay(0, 100, 3, true), 0)
  assert.equal(healDay(99.6, 100, 1, true), 100)
}
// out of medicine: the Aid Post can't work
assert.equal(healDay(30, 100, 3, false), healDay(30, 100, 0, true))
// over several days with no Aid Post a man still mends, but slowly
{
  let a = 20, b = 20
  for (let d = 0; d < 3; d++) { a = healDay(a, 100, 0, true); b = healDay(b, 100, 1, true) }
  assert.ok(a < 95 && b >= 95, `${a} ${b}`)
}
assert.equal(isWounded(90, 100), true); assert.equal(isWounded(96, 100), false); assert.equal(isWounded(0, 100), false)
assert.equal(treatsBites(1), false); assert.equal(treatsBites(2), true)
assert.deepEqual(loadHealth([0.5, 'x', 3, -1], 5), [0.5, 1, 1, 0.05, 1])
assert.deepEqual(loadHealth(null, 2), [1, 1])
console.log('aid post ok')
