import assert from 'node:assert/strict'
import { DOORS, HALL as SHELL, LAMPS, RIBS, generator } from './asylum.ts'
import { CAREEN, careen, careenGoal, careenPose, makeCareen, pickWall, resetCareen, wallFace } from './careen.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, strike, type Viewer } from './zombieBrain.ts'

// It hits plaster, a shut door or a timber, never a hole or anything fragile.
for (const side of [1, -1] as const) {
  assert.ok(LAMPS.filter(l => l.side === side).every(l => wallFace(side, l.z) === null), 'lamps')
  assert.ok(DOORS.filter(d => d.side === side && d.ajar).every(d => wallFace(side, d.at) === null), 'open doors')
}
assert.equal(wallFace(1, -4.55), null, 'the statue')
assert.equal(wallFace(1, 40), null, 'nothing past the end of the hall')
assert.ok(Math.abs(wallFace(-1, -0.1)! - SHELL.wall) < 0.06, 'a shut door will do')
assert.ok(RIBS.filter(z => z > -3).every(z => wallFace(-1, z)! < wallFace(-1, -0.1)! - 0.1), 'timbers stand proud')

// Every spot is ahead, at a slant, and short of the player.
const random = generator(5)
for (let i = 0; i < 500; i++) {
  const o = { x: 2.4 * random() - 1.2, z: -6 + 9 * random() }, v = { x: 0, z: -6 + 9 * random() }
  const spot = pickWall(o, v, random)
  if (!spot) continue
  const way = Math.sign(v.z - o.z)
  assert.ok((spot.z - o.z) * way >= CAREEN.ahead[0] - 1e-9)
  assert.ok((v.z - spot.z) * way >= CAREEN.clear - 1e-9)
  assert.notEqual(wallFace(spot.side, spot.z), null)
}
assert.equal(pickWall({ x: 0, z: 0 }, { x: 0, z: 2 }, random), null, 'no room between it and the player')

/** Without the sign on a zero. */
const still = (p: ReturnType<typeof careenPose>) => ({ lean: p.lean + 0, head: p.head + 0, hand: p.hand + 0 })
const watching = (x: number, z: number): Viewer => ({ x, z, fx: 0, fz: -1 })
/** One charge at a player who stands still. */
function run(seed: number, dt: number, from = -6.3, to = 0.5) {
  const o = makeZombie(seed), c = makeCareen(generator(seed * 7 + 1)), v = watching(0, to)
  place(o, 0.8 * generator(seed)() - 0.4, from, 0, 'shamble')
  o.mode = 'sprint'
  o.timer = 5
  let slams = 0, arrived = Infinity, lastPress = 0
  for (let t = 0; t < 20 && arrived === Infinity; t += dt) {
    const distance = Math.hypot(o.x - v.x, o.z - v.z)
    const goal = careenGoal(c, o, v)
    assert.ok(Math.abs(Math.hypot(o.x - goal.x, o.z - goal.z) - distance) < 1e-9, 'the brain always knows how far off the player is')
    const landed = advance(o, goal, [], dt)
    if (careen(c, o, dt)) {
      slams++
      assert.ok(Math.abs(o.x) > HALL.x - 0.03 && wallFace(Math.sign(o.x) as 1 | -1, o.z) !== null)
      assert.ok(Math.hypot(o.x - v.x, o.z - v.z) > 1.3, 'clear of the player')
      assert.ok(c.force >= 0.55 && c.force <= 1 && o.speed < 1.5)
      const shoulder = HALL.x + c.press + CAREEN.body
      assert.ok(Math.abs(shoulder - wallFace(c.hit, o.z)!) < 1e-6, 'it reaches the wall and stops there')
    } else assert.ok(Math.abs(c.press - lastPress) < 0.2, 'it leans over smoothly')
    lastPress = c.press
    assert.ok(c.press >= 0 && c.press < 0.4 && Number.isFinite(o.x + o.z))
    if (landed) arrived = t
  }
  return { slams, arrived }
}
for (const dt of [1 / 120, 1 / 60, 1 / 30, 0.075]) {
  const runs = Array.from({ length: 200 }, (_, i) => run(i + 1, dt))
  const hit = runs.filter(r => r.slams).length / runs.length
  assert.ok(hit > 0.25 && hit < 0.8, `some charges, not all: ${hit} at ${dt}`)
  assert.ok(runs.every(r => r.arrived < 15), 'every one still gets to the player')
}

// Off the wall, back into the hall, and up to speed again.
{
  const o = makeZombie(3), c = makeCareen(() => 0), v = watching(0, 3)
  place(o, 0.4, -2.2, 0.5, 'shamble')
  Object.assign(o, { mode: 'sprint', timer: 5, speed: 3.5 })
  let slammed = -1, away = 0, top = 0
  for (let t = 0; t < 2.5 && o.mode === 'sprint'; t += 1 / 60) {
    advance(o, careenGoal(c, o, v), [], 1 / 60)
    if (careen(c, o, 1 / 60)) slammed = t
    if (slammed < 0) continue
    if (t < slammed + 0.35) away = Math.max(away, HALL.x - Math.abs(o.x))
    top = Math.max(top, o.speed)
  }
  assert.ok(slammed > 0 && away > 0.1, `thrown back ${away}`)
  assert.ok(top > 0.8 * ZOMBIE.sprint * 0.85)
}

// A round that staggers it ends the veer, and a reused body starts clean.
{
  const o = makeZombie(9), c = makeCareen(() => 0), v = watching(0, 1)
  place(o, 0, -6, 0, 'shamble')
  o.mode = 'sprint'
  assert.equal(careenGoal(c, o, v), v, 'nothing to hit from here')
  o.z = -3
  assert.notEqual(careenGoal(c, o, v), v)
  assert.ok(c.side)
  strike(o, 'torso', 0, -1)
  assert.equal(careenGoal(c, o, v), v)
  assert.equal(careen(c, o, 1 / 60), false)
  assert.equal(c.side, 0)
  c.press = c.brace = 0.2
  resetCareen(c)
  assert.deepEqual([c.press, c.age, c.charging], [0, Infinity, false])
  assert.deepEqual(still(careenPose(c)), { lean: 0, head: 0, hand: 0 })
}

// Into the wall, then off it, then upright without a jump.
{
  const c = { ...makeCareen(() => 0), force: 1 }
  const at = (age: number) => careenPose({ ...c, age })
  assert.ok(at(0).lean > 0.15 && at(0).hand === 1 && at(0.26).lean < -0.2)
  for (let age = 0; age < 1; age += 1 / 120) {
    const a = at(age), b = at(age + 1 / 120)
    assert.ok(Math.abs(a.lean - b.lean) < 0.05 && Math.abs(a.hand - b.hand) < 0.06, `${age}`)
  }
  assert.deepEqual(still(at(CAREEN.recover)), { lean: 0, head: 0, hand: 0 })
}
console.log('bodycam careen: ok')
