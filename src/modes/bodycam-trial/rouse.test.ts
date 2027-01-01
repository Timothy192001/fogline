import assert from 'node:assert/strict'
import { ROUSE, makeRouse } from './rouse.ts'
import { HALL, advance, makeZombie, place, strike, type Viewer, type Zombie } from './zombieBrain.ts'

const viewer: Viewer = { x: 0, z: 3, fx: 0, fz: -1 }
const FPS = [1 / 144, 1 / 60, 1 / 30, 0.075]
const latest = ROUSE.notice[1] + ROUSE.stare[1]

/** One about to charge, and one down the hall shuffling. */
function pair(seed: number, gap = 3) {
  const first = makeZombie(seed), second = makeZombie(seed + 500)
  place(first, -0.5, 0, 0, 'shamble')
  place(second, 0.5, -gap, 0, 'shamble')
  second.timer = 60 // would not change its mind alone
  return { first, second, rouse: makeRouse() }
}
const charge = (o: Zombie) => { o.mode = 'sprint'; o.timer = 9 }

// Most follow, after a stare, at any frame rate. The rest shuffle on.
for (const dt of FPS) {
  let followed = 0
  const delays = new Set<string>()
  for (let seed = 1; seed <= 200; seed++) {
    const { first, second, rouse } = pair(seed)
    rouse.step([first, second], dt)
    charge(first)
    let stared = 0, at = Infinity
    for (let t = 0; t < latest + 3 * dt && at === Infinity; t += dt) {
      rouse.step([first, second], dt)
      if (second.mode === 'freeze') stared += dt
      if (second.mode === 'sprint') at = t
    }
    if (at === Infinity) {
      assert.equal(second.mode, 'shamble')
      continue
    }
    followed++
    delays.add(at.toFixed(2))
    assert.ok(stared >= ROUSE.stare[0] - 2 * dt, `stared ${stared} at ${dt}`)
    assert.ok(at >= ROUSE.notice[0] + ROUSE.stare[0] - 2 * dt)
    assert.ok(second.timer >= ROUSE.run[0] && second.timer <= ROUSE.run[1])
  }
  assert.ok(Math.abs(followed / 200 - ROUSE.chance) < 0.1, `${followed} of 200 at ${dt}`)
  assert.ok(delays.size > 5, 'they do not all go on one beat')
}

/** A seed whose listener does follow. */
const eager = [...Array(50).keys()].find(seed => {
  const { first, second, rouse } = pair(seed)
  rouse.step([first, second], 0.01)
  charge(first)
  for (let i = 0; i < 150; i++) rouse.step([first, second], 0.01)
  return second.mode === 'sprint'
})!

// Its head turns to the one that cried, no further than a neck goes, and comes back.
for (const side of [-1, 1]) {
  const { first, second, rouse } = pair(eager)
  first.x = side * 1.4
  first.z = second.z - 0.5 // behind its shoulder
  rouse.step([first, second], 0.01)
  charge(first)
  let most = 0, last = 0
  for (let i = 0; i < 400; i++) {
    rouse.step([first, second], 0.01)
    const yaw = rouse.glance(second)
    assert.ok(yaw * side >= 0 && Math.abs(yaw) <= ROUSE.neck)
    assert.ok(Math.abs(yaw - last) < 0.25, 'no snap')
    most = Math.max(most, Math.abs(yaw))
    last = yaw
  }
  assert.ok(most > 0.9)
  assert.equal(Math.abs(rouse.glance(second)), 0)
  assert.equal(rouse.glance(first), 0)
}

// Out of earshot, nothing.
{
  const { first, second, rouse } = pair(eager, ROUSE.ear + 0.5)
  rouse.step([first, second], 0.01)
  charge(first)
  for (let i = 0; i < 300; i++) rouse.step([first, second], 0.01)
  assert.equal(second.mode, 'shamble')
}

// A bullet breaks the stare, and a kill ends it. It never gets up to charge.
for (const part of ['torso', 'head'] as const) {
  const { first, second, rouse } = pair(eager)
  rouse.step([first, second], 0.01)
  charge(first)
  while (second.mode !== 'freeze') rouse.step([first, second], 0.01)
  strike(second, part, 0, -1)
  const { mode } = second
  for (let i = 0; i < 300; i++) rouse.step([first, second], 0.01)
  assert.equal(second.mode, mode)
  assert.ok(Number.isFinite(second.timer))
}

// Being set off is not a cry of its own, and a paused frame changes nothing.
{
  const { first, second, rouse } = pair(eager)
  const third = makeZombie(9)
  rouse.step([first, second], 0.01)
  charge(first)
  while (second.mode !== 'sprint') rouse.step([first, second], 0.01)
  place(third, 0, -4, 0, 'shamble')
  third.timer = 60
  for (let i = 0; i < 200; i++) rouse.step([second, third], 0.01)
  assert.equal(third.mode, 'shamble')
  const before = JSON.stringify(third)
  rouse.step([second, third], 0)
  assert.equal(JSON.stringify(third), before)
}

// With the real minds, over long runs: nobody is left standing for good, and
// nobody leaves the hall.
for (const dt of FPS) {
  for (let seed = 1; seed <= 20; seed++) {
    const all = [0, 1, 2].map(i => makeZombie(seed * 10 + i)), rouse = makeRouse()
    all.forEach((o, i) => place(o, i - 1, -6 + i, 0, i ? 'shamble' : 'lurk'))
    for (let t = 0; t < 30; t += dt) {
      for (const o of all) advance(o, viewer, all, dt)
      rouse.step(all, dt)
      for (const o of all) assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near)
    }
    for (const o of all) assert.ok(Number.isFinite(o.timer) && o.mode !== 'lurk', `${o.mode} at ${dt}`)
  }
}
