import assert from 'node:assert/strict'
import { HALL, buildAsylum, generator } from './asylum.ts'
import {
  WARD_FIGURE as F, behindWall, clearsDoorway, drop, facing, makeFigure, startle, stepFigure, through,
  type Figure, type Watcher,
} from './wardFigure.ts'

const ahead = (x = 0, z = 0): Watcher => ({ x, z, fx: 0, fz: -1 })
const run = (o: Figure, v: Watcher, seconds: number, dt = 1 / 60, quiet = true) => {
  for (let t = 0; t < seconds; t += dt) stepFigure(o, v, quiet, dt)
}
const crossing = (seed: number, v = ahead()) => {
  const o = makeFigure(generator(seed))
  run(o, v, F.first + 0.1)
  assert.equal(o.mode, 'cross')
  return o
}

// The lane is clear of the furniture from floor to head height, at both ends too.
for (const [surface, { position: p }] of buildAsylum()) {
  if (surface === 'floor' || surface === 'ceiling') continue
  for (let i = 0; i < p.length; i += 3) {
    const inside = Math.abs(p[i]) < F.end + 0.2 && Math.abs(p[i + 2] - F.lane) < 0.4 && p[i + 1] > 0.1 && p[i + 1] < 1.9
    assert.ok(!inside, `${surface} in the way at ${p.slice(i, i + 3)}`)
  }
}
assert.ok(F.end + F.half < HALL.wall + 0.01)

// Sight lines: straight through the middle, and spreading beyond the doorway.
assert.equal(through(ahead(), 0), 0)
assert.ok(through(ahead(), F.jamb) > F.jamb)
assert.ok(!behindWall(0, ahead()) && behindWall(F.end, ahead()) && behindWall(-F.end, ahead()))
// Up against the doors the whole ward opens out.
assert.ok(!behindWall(F.end, ahead(0, -7)) && !behindWall(-F.end, ahead(0, -7)))

// It never starts early, unwatched, in a fight, or where it would pop into view.
{
  const o = makeFigure(generator(1))
  run(o, ahead(), F.first - 0.1)
  assert.equal(o.mode, 'away')
  run(o, { x: 0, z: 0, fx: 0, fz: 1 }, 30)
  assert.equal(o.mode, 'away')
  run(o, ahead(), 30, 1 / 60, false)
  assert.equal(o.mode, 'away')
  run(o, ahead(0, -7), 30)
  assert.equal(o.mode, 'away')
  run(o, ahead(), 0.1)
  assert.equal(o.mode, 'cross')
}

// Whatever the wearer does, it only comes and goes out of sight, and never
// jumps. Random walks and turns, at a rough frame rate.
let looks = 0, crossings = 0
for (let seed = 0; seed < 150; seed++) {
  const random = generator(9000 + seed), o = makeFigure(generator(seed))
  const v = { x: 0, z: 0 }
  let yaw = 0, turn = 0, vx = 0, vz = 0
  for (let i = 0; i < 1800; i++) {
    const dt = 0.02 + 0.055 * random()
    if (random() < 0.03) { turn = random() < 0.7 ? 0 : 3 * (random() - 0.5); vx = 3 * (random() - 0.5); vz = 7 * (random() - 0.5) }
    if (random() < 0.02) yaw = 0
    if (random() < 0.004) startle(o)
    yaw += turn * dt
    v.x = Math.max(-1.68, Math.min(1.68, v.x + vx * dt))
    v.z = Math.max(-7.2, Math.min(4.2, v.z + vz * dt))
    const w = { ...v, fx: -Math.sin(yaw), fz: -Math.cos(yaw) }
    const was = o.mode, x = o.x
    stepFigure(o, w, true, dt)
    if (was === 'away' && o.mode !== 'away') {
      crossings++
      assert.ok(behindWall(-o.way * F.end, w), 'appeared in view')
    } else if (was !== 'away') {
      assert.ok(Math.abs(o.x - x) <= F.run * dt + 1e-9, 'jumped')
      if (o.mode === 'away') assert.ok(behindWall(o.x, w) || facing(w, o.x) < 0, 'vanished in view')
    }
    if (o.mode === 'look' && was !== 'look') {
      looks++
      assert.ok(!behindWall(o.x, w, 0) || Math.abs(v.x) + Math.abs(v.z) > 0.5)
    }
    assert.ok(Math.abs(o.x) <= F.end)
  }
}
assert.ok(crossings > 100 && looks > 20, `${crossings} crossings, ${looks} looks`)

// From a standstill the wearer always sees it stop in the clear half of the door.
for (let seed = 0; seed < 40; seed++) {
  const o = crossing(seed)
  for (let i = 0; i < 1200 && o.mode !== 'away'; i++) {
    stepFigure(o, ahead(), true, 1 / 60)
    if (o.mode === 'look') assert.ok(o.x > through(ahead(), -0.6) && o.x < through(ahead(), 0.1))
  }
  assert.equal(o.mode, 'away')
  assert.ok(o.timer >= F.rest[0] - 0.1)
}

// Same path at 30 and 144 Hz.
{
  const slow = crossing(3), fast = crossing(3)
  slow.x = fast.x = -slow.way * F.end
  slow.speed = fast.speed = 0
  slow.limp = fast.limp = 0
  slow.stop = fast.stop = null
  run(slow, ahead(), 2, 1 / 30)
  run(fast, ahead(), 2, 1 / 144)
  assert.ok(Math.abs(slow.x - fast.x) < 0.06, `${slow.x} ${fast.x}`)
}

// A shot sends it running, and so does the wearer coming down the hall.
{
  const shot = crossing(5), chased = crossing(5)
  startle(shot)
  assert.equal(shot.mode, 'bolt')
  run(shot, ahead(), 1.6)
  assert.equal(shot.mode, 'away')
  run(chased, ahead(0, -6), 0.05)
  assert.equal(chased.mode, 'bolt')
  // Close enough to see round the jamb, so it stays there until they look away.
  run(chased, ahead(0, -6), 10)
  assert.equal(chased.mode, 'stand')
  startle(chased)
  assert.equal(chased.way, chased.x > 0 ? -1 : 1)
  run(chased, ahead(0, -6), 3)
  assert.equal(chased.mode, 'stand')
  run(chased, { x: 0, z: -6, fx: 0, fz: 1 }, 0.1)
  assert.equal(chased.mode, 'away')
}

// A body stays while anyone can see it.
{
  const o = crossing(8)
  run(o, ahead(), 1.5)
  drop(o)
  startle(o)
  run(o, ahead(), 60)
  assert.equal(o.mode, 'down')
  run(o, { x: 0, z: 0, fx: 0, fz: 1 }, 0.1)
  assert.equal(o.mode, 'away')
}

// Bullets have to go through the doorway.
const from = [0, 1.46, 0]
const toward = (x: number, y: number, z = F.lane) => {
  const d = [x - from[0], y - from[1], z - from[2]], n = Math.hypot(...d)
  return d.map(k => k / n)
}
assert.ok(clearsDoorway(from, toward(0, 1.2)))
assert.ok(clearsDoorway(from, toward(1, 1.2)))
assert.ok(!clearsDoorway(from, toward(1.6, 1.2)))
assert.ok(!clearsDoorway(from, toward(0, 4)))
assert.ok(!clearsDoorway(from, [0, 0, 1]))

console.log(`ward figure: ok, ${crossings} crossings, ${looks} looks`)
