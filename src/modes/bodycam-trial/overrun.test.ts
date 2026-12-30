import assert from 'node:assert/strict'
import { OVERRUN, nextRush } from './overrun.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting, strike, type Zombie } from './zombieBrain.ts'

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const offNose = (o: Zombie, x: number, z: number) => Math.abs(wrap(Math.atan2(x - o.x, z - o.z) - o.heading))

function charger(seed: number, x = 0, z = -6) {
  const o = makeZombie(seed)
  place(o, x, z, 0, 'shamble')
  o.mode = 'sprint'
  o.timer = 9
  return o
}

/** Stand still until the runner is `at` metres off, then go sideways at `speed`. */
function dodge(seed: number, side: number, speed: number, at: number, dt: number) {
  const o = charger(seed), v = { x: -0.6 * side, z: 0, fx: 0, fz: -1 }
  let vx = 0, going = false, missed = false, still = 0, blows = 0
  for (let t = 0; t < 8 && (o.mode !== 'claw' || !missed && t < 4); t += dt) {
    going ||= sighting(o, v).distance < at
    vx += ((going && side * v.x < 1.3 ? side * speed : 0) - vx) * (1 - Math.exp(-13 * dt))
    v.x += vx * dt
    const was = { x: o.x, z: o.z, heading: o.heading, rush: o.rush, mode: o.mode }
    if (advance(o, v, [], dt)) blows++
    assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near)
    assert.ok(sighting(o, v).distance > 0.55, 'never inside the camera')
    if (was.mode === 'sprint' && o.mode === 'sprint' && was.rush !== 'open') {
      assert.ok(Math.abs(wrap(o.heading - was.heading)) <= OVERRUN.turn * dt + 1e-9, 'committed to its line')
    }
    if (o.rush === 'past') {
      missed = true
      still = o.mode === 'sprint' && Math.hypot(o.x - was.x, o.z - was.z) < 0.1 * dt ? still + dt : 0
      assert.ok(still < 0.2, 'never runs on the spot')
    }
    // It turns round before it can take hold again.
    if (missed && was.mode !== 'claw' && o.mode === 'claw') assert.ok(offNose(o, v.x, v.z) < 1.2)
  }
  return { o, missed, blows }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const rate = (speed: number, at: number) => {
    let missed = 0
    for (let seed = 1; seed <= 60; seed++) for (const side of [-1, 1]) {
      const run = dodge(seed, side, speed, at, dt)
      if (run.missed) missed++
      assert.equal(run.o.mode, 'claw', `seed ${seed} gets there in the end`)
    }
    return missed / 120
  }
  assert.equal(rate(0, 0), 0, 'standing still never saves anyone')
  assert.ok(rate(1.85, 2) < 0.05, 'nor does a stroll')
  assert.ok(rate(3.6, 2) > 0.6, 'a late, fast sidestep does')
}

// It carries on well past the player instead of stopping dead beside them.
{
  const o = charger(4, 0, -4), v = { x: 0, z: 0, fx: 0, fz: -1 }
  for (let i = 0; i < 240 && o.rush !== 'thrown'; i++) advance(o, v, [], 1 / 60)
  assert.deepEqual([o.mode, o.rush], ['sprint', 'thrown'])
  v.x = 1.3
  let top = 0
  while (o.mode === 'sprint') { advance(o, v, [], 1 / 60); top = Math.max(top, o.z) }
  assert.ok(top > 0.4 && top < 2.5, `ran on to ${top}`)
  assert.deepEqual([o.mode, o.rush], ['freeze', 'past'])
  for (let i = 0; i < 120 && o.rush === 'past'; i++) advance(o, v, [], 1 / 60)
  assert.ok(o.rush === 'open' && offNose(o, v.x, v.z) < OVERRUN.miss + 0.1)
}

// A shot, a death or a fresh body starts with a clean slate.
{
  const o = charger(4)
  o.rush = 'thrown'
  strike(o, 'torso', 0, -1)
  assert.deepEqual([o.mode, o.rush], ['stagger', 'open'])
  o.rush = 'past'
  place(o, 0, -5, 0, 'shamble')
  assert.equal(o.rush, 'open')
}

// Only a real run, close in and on target, gives up its steering.
const near = OVERRUN.commit - 0.1
assert.equal(nextRush('open', near, 0, 3.5, ZOMBIE.reach), 'thrown')
assert.equal(nextRush('open', near, 0.5, 3.5, ZOMBIE.reach), 'open')
assert.equal(nextRush('open', near, 0, 1, ZOMBIE.reach), 'open')
assert.equal(nextRush('open', OVERRUN.commit + 1, 0, 3.5, ZOMBIE.reach), 'open')
assert.equal(nextRush('thrown', 0.9, 0.3, 3.5, ZOMBIE.reach), 'thrown')
assert.equal(nextRush('thrown', 0.9, -1, 3.5, ZOMBIE.reach), 'past')
