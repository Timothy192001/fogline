import assert from 'node:assert/strict'
import { ZOMBIE, advance, hearShot, makeZombie, place, sighting, strike, type Mode, type Viewer, type Zombie } from './zombieBrain.ts'

const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const awake = (seed: number, z = -6.5) => {
  const o = makeZombie(seed)
  place(o, 0.4, z, 0, 'shamble')
  for (let i = 0; i < 20; i++) advance(o, viewer, [], 1 / 60)
  return o
}
const until = (o: Zombie, done: () => boolean, dt: number, limit = 3) => {
  let t = 0
  while (!done() && t < limit) { advance(o, viewer, [], dt); t += dt }
  return t
}

for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const pauses: number[] = []
  let charges = 0
  for (let seed = 1; seed <= 200; seed++) {
    const o = awake(seed)
    if (o.mode !== 'shamble' && o.mode !== 'freeze') continue
    hearShot(o)
    assert.deepEqual([o.mode, o.roused], ['freeze', true])
    pauses.push(until(o, () => o.mode !== 'freeze', dt))
    assert.equal(o.roused, false, 'the stare ends with the pause')
    if ((o.mode as Mode) === 'sprint') charges++
  }
  // It stops for a beat, and not all together. Then most of them run.
  assert.ok(pauses.length > 150)
  assert.ok(Math.min(...pauses) >= 0.17 && Math.max(...pauses) < 0.58 + 2 * dt)
  assert.ok(Math.max(...pauses) - Math.min(...pauses) > 0.25)
  const share = charges / pauses.length
  assert.ok(share > 0.75 && share < 0.95, `${share} charged at ${dt}`)
}

// Firing as fast as the pistol allows cannot hold one in place.
for (let seed = 1; seed <= 40; seed++) {
  const o = awake(seed)
  let next = 0, t = 0
  for (; t < 12 && sighting(o, viewer).distance > ZOMBIE.reach; t += 1 / 60) {
    if (t >= next) { hearShot(o); next += 0.15 }
    advance(o, viewer, [], 1 / 60)
  }
  assert.ok(t < 12, `seed ${seed} was pinned by gunfire`)
}

// A shot changes nothing for one already charging, clawing, reeling, dead or not yet here.
for (const mode of ['sprint', 'claw', 'stagger', 'dead', 'waiting'] as const) {
  const o = awake(4)
  Object.assign(o, { mode, timer: 0.7 })
  hearShot(o)
  assert.deepEqual([o.mode, o.timer, o.roused], [mode, 0.7, false])
}

// The one that was hit reels as before, and a body reused later starts fresh.
const hit = awake(6)
hearShot(hit)
strike(hit, 'torso', 0, -1)
assert.equal(hit.mode, 'stagger')
until(hit, () => hit.mode !== 'stagger', 1 / 60)
assert.equal(hit.roused, false)
hearShot(hit)
place(hit, 0, -6, 0, 'lurk')
assert.equal(hit.roused, false)
