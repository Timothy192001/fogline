import assert from 'node:assert/strict'
import { Drain, POOL, Pools, poolGore, poolGrowth } from './bloodPool.ts'

// The Gore setting removes it, shrinks it, or leaves it alone.
assert.equal(poolGore('off'), 0)
assert.ok(poolGore('reduced') > 0 && poolGore('reduced') < poolGore('full'))

// It only ever spreads, ever more slowly, and never past its full size.
assert.equal(poolGrowth(-1), 0)
assert.equal(poolGrowth(0), 0)
for (let t = 1, last = poolGrowth(0), step = Infinity; t < 60; t++) {
  const size = poolGrowth(t)
  assert.ok(size >= last && size <= 1 && size - last <= step)
  step = size - last
  last = size
}
assert.ok(poolGrowth(3) > 0.5 && poolGrowth(3) < 0.75 && poolGrowth(30) > 0.98)

/** Seconds until a wound falling from `from` to `rest` starts to pool. */
function pooled(from: number, rest: number, dt: number, slide = 0) {
  const drain = new Drain()
  let at = -1, starts = 0
  for (let t = dt; t < 8; t += dt) {
    if (!drain.settle(slide * t, Math.max(rest, from - 4.9 * t * t), 0, dt)) continue
    starts++
    at = t
  }
  assert.equal(starts, 1, 'once for each death')
  return at
}
for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.075]) {
  const landing = Math.sqrt((1.5 - 0.12) / 4.9)
  const at = pooled(1.5, 0.12, dt)
  assert.ok(at >= landing && at < landing + 2 * dt + 1e-9, `${at} at ${dt}`)
  // Propped up against a wall, or still sliding, it waits for the ragdoll to end.
  assert.ok(Math.abs(pooled(1.5, 0.6, dt) - POOL.wait) <= dt + 1e-9)
  assert.ok(Math.abs(pooled(1.5, 0.12, dt, 1) - POOL.wait) <= dt + 1e-9)
}
assert.equal(new Drain().settle(0, 0, 0, 0), false)
assert.equal(new Drain().settle(0, 0, 0, 1 / 60), false, 'nothing to judge its speed by yet')

// The oldest pool gives way to a new one, and the rest stay where they are.
const pools = new Pools()
for (let i = 0; i < POOL.most; i++) assert.equal(pools.add(i, -i, 0.5, 10 + i), i)
assert.equal(pools.add(9, 8, 0.25, 40), 0)
assert.deepEqual([...pools.data.slice(0, 8)], [9, 8, 0.25, 40, 1, -1, 0.5, 11])
console.log('Bodycam blood pool tests passed')
