import assert from 'node:assert/strict'
import { TONICS, TONIC_IDS, TonicSet, rollPosts } from './tonics.ts'

assert.equal(TONICS.list.iron.cost, 2500)
assert.equal(TONICS.list.quick.cost, 3000)
assert.equal(TONICS.list.second.cost, 500)
assert.equal(TONICS.list.legs.cost, 2000)
// four posts, four different tonics, and over many games every tonic turns up
let seed = 3
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const seen = new Set<string>()
for (let g = 0; g < 200; g++) {
  const p = rollPosts(rnd)
  assert.equal(p.length, 4)
  assert.equal(new Set(p).size, 4)
  p.forEach((t) => seen.add(t))
}
assert.equal(seen.size, TONIC_IDS.length)
assert.deepEqual(TONICS.posts.map((p) => p.area), ['line', 'support', 'hq', 'ruin'])

// buying: power first, then Pay, once each
const t = new TonicSet()
let pay = 2000
const spend = (c: number) => { if (c > pay) return false; pay -= c; return true }
assert.equal(t.buy('iron', spend, false), 'nopower')
assert.equal(t.buy('iron', spend, true), 'poor')
assert.equal(pay, 2000)
pay = 20000
assert.equal(t.buy('iron', spend, true), 'drunk')
assert.equal(pay, 17500)
assert.equal(t.buy('iron', spend, true), 'have')
// the effects
const none = new TonicSet().effects()
assert.deepEqual(none, { hurtMul: 1, reloadMul: 1, drainMul: 1, refillMul: 1, carry: 2, swayMul: 1, kickMul: 1, selfRevive: false })
for (const id of ['quick', 'second', 'legs', 'mule', 'steady'] as const) assert.equal(t.buy(id, spend, true), 'drunk')
const e = t.effects()
assert.ok(Math.abs(e.hurtMul * 2.5 - 1) < 1e-9) // 2.5 times the hits
assert.equal(e.reloadMul, 0.5)
assert.ok(e.drainMul < 1 && e.refillMul > 1)
assert.equal(e.carry, 3)
assert.ok(e.swayMul < 1 && e.kickMul < 1)
assert.equal(e.selfRevive, true)
// downed: all gone
assert.equal(t.lose().length, 6)
assert.deepEqual(t.effects(), none)
// they can be bought again after
assert.equal(t.buy('second', spend, true), 'drunk')
assert.equal(t.effects().selfRevive, true)
console.log('tonics ok')
