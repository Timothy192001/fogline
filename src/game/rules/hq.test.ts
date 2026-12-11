import assert from 'node:assert/strict'
import { HQ, offerOrders, judge, objectiveLine, loadOrders, stateNow } from './hq.ts'

const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length] }
// 1 to 3 orders, all different, none taken yet; no nest order when no nests are left
for (let k = 0; k < 40; k++) {
  const r = Math.random
  const o = offerOrders(3, r, { nests: k % 2, canReinforce: k % 3 === 0 })
  assert.ok(o.length >= HQ.count[0] && o.length <= HQ.count[1])
  assert.equal(new Set(o.map((q) => q.id)).size, o.length)
  assert.ok(o.every((q) => !q.taken && q.spot >= 0 && q.spot < HQ.patrolSpots.length))
  if (k % 2 === 0) assert.ok(!o.some((q) => q.id === 'nest'))
  if (k % 3 !== 0) assert.ok(!o.some((q) => q.reward === 'soldier'))
}
// a lost patrol brings a man home when there's a place for him
const p = offerOrders(2, seq([0.99, 0.0, 0.5]), { nests: 3, canReinforce: true })
assert.equal(p.length, 3)
assert.equal(p.find((q) => q.id === 'patrol')?.reward ?? 'soldier', 'soldier')
// judging
const night = { patrol: false, dispatchHome: true, nestsBlown: 0, menLost: 1, wireAtDawn: 60 }
assert.ok(!judge('patrol', night) && judge('dispatch', night) && judge('wire', night) && !judge('nest', night) && !judge('nomen', night))
assert.ok(!judge('wire', { ...night, wireAtDawn: 40 }) && judge('nomen', { ...night, menLost: 0 }) && judge('nest', { ...night, nestsBlown: 1 }))
// the objective line: only the taken ones, ticked when done
const orders = [{ id: 'dispatch' as const, reward: 'medal' as const, taken: true, spot: 0 }, { id: 'nomen' as const, reward: 'supplies' as const, taken: false, spot: 0 }]
assert.equal(objectiveLine(orders, () => ''), 'HQ: Dispatch case from the plane')
assert.equal(objectiveLine(orders, (o) => (o === 'dispatch' ? 'done' : '')), 'HQ: Dispatch case from the plane ✓')
assert.equal(objectiveLine([], () => 'done'), null)
// loading
assert.deepEqual(loadOrders([{ id: 'wire', reward: 'x', taken: 1, spot: 9 }, { id: 'wire' }, { id: 'nope' }, 'x']), [{ id: 'wire', reward: 'supplies', taken: true, spot: 0 }])
assert.deepEqual(loadOrders(undefined), [])
{
  const r = { patrol: false, dispatchHome: false, nestsBlown: 0, menLost: 1, wireAtDawn: 40 }
  assert.equal(stateNow('nomen', r), 'failed'); assert.equal(stateNow('wire', r), 'failed'); assert.equal(stateNow('patrol', r), '')
  assert.equal(stateNow('nest', { ...r, nestsBlown: 1 }), 'done'); assert.equal(stateNow('wire', { ...r, wireAtDawn: 80 }), '')
}
console.log('hq ok')
