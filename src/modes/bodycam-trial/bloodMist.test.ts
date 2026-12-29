import assert from 'node:assert/strict'
import { HALL, generator, type Vec } from './asylum.ts'
import { MIST, burst, fly, mistBudget, mistLook, streak, type Drop } from './bloodMist.ts'
import { driftPuff } from './impacts.ts'

const entry: Vec = [0, 1.5, -3], exit: Vec = [0, 1.5, -3.28], way: Vec = [0, 0, -1]
const parts = ['head', 'torso', 'limb'] as const
const make = (part: typeof parts[number], share = 1, gore = 1, seed = 5) => burst(entry, exit, way, part, generator(seed), share, gore)

// The Gore setting: nothing when off, less when reduced. Always something otherwise.
for (const part of parts) {
  assert.deepEqual(make(part, 1, 0), { puffs: [], drops: [] })
  const full = make(part), reduced = make(part, 1, 0.5), low = make(part, 0.5, 0.5)
  assert.ok(reduced.puffs.length < full.puffs.length && reduced.drops.length < full.drops.length, part)
  assert.ok(low.puffs.length >= 1 && low.drops.length >= 1, part)
  assert.deepEqual(make(part), full, 'repeatable')
}
assert.ok(make('head').drops.length > make('torso').drops.length && make('torso').drops.length > make('limb').drops.length)

// One round always fits the pools.
for (const quality of ['low', 'auto', 'high']) {
  const { puffs, drops, share } = mistBudget(quality)
  assert.ok(make('head', share).puffs.length <= puffs && make('head', share).drops.length <= drops, quality)
}

// Some comes back out towards the pistol. The rest goes on with the round.
for (let seed = 0; seed < 40; seed++) {
  const { puffs, drops } = make('torso', 1, 1, seed)
  for (const bits of [puffs, drops]) {
    const back = bits.filter(b => b.z === entry[2]), on = bits.filter(b => b.z === exit[2])
    assert.equal(back.length + on.length, bits.length)
    assert.ok(back.length && on.length > 0)
    assert.ok(on.every(b => b.vz < 0), 'carried on')
    assert.ok(back.reduce((sum, b) => sum + b.vz, 0) > 0, 'came back')
  }
}

// Mist opens out and only ever thins. It is gone in a couple of seconds,
// without having crossed the hall.
for (const puff of make('head').puffs) {
  const { x, z } = puff
  let last = mistLook(puff), alive = true, steps = 0
  while (alive) {
    alive = driftPuff(puff, 1 / 30)
    const now = mistLook(puff)
    assert.ok(now.size >= last.size && now.alpha <= last.alpha)
    last = now
    steps++
  }
  assert.ok(last.alpha < 1e-6 && steps / 30 <= MIST.hang[1] + 0.1)
  assert.ok(Math.hypot(puff.x - x, puff.z - z) < 0.8)
}

// Drops land where they would at any frame rate, and stop at the floor or a wall.
const drop = (vx: number): Drop => ({ x: 0, y: 1.5, z: 0, vx, vy: 1, vz: -2, size: 0.005, age: 0 })
const one = drop(1), many = drop(1)
fly(one, 0.3, 0)
for (let i = 0; i < 30; i++) fly(many, 0.01, 0)
for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) assert.ok(Math.abs(one[key] - many[key]) < 1e-9, key)
for (const vx of [0, 30]) {
  const d = drop(vx)
  let t = 0
  while (fly(d, 1 / 60, 0)) t += 1 / 60
  assert.ok(t < 1, `${t}`)
  assert.ok(vx ? Math.abs(d.x) >= HALL.wall : d.y <= 0)
}
const still = { ...drop(0), vx: 0, vy: 0, vz: 0 }
assert.equal(streak(still), still.size)
assert.ok(streak(drop(4)) > streak(drop(1)))
