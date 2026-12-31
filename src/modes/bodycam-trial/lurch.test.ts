import assert from 'node:assert/strict'
import { LURCH, lurch, lurchPose, makeLurch, type Lurch } from './lurch.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting, strike, type Viewer, type Zombie } from './zombieBrain.ts'

const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const own = (seed: number) => makeZombie(9000 + seed).random

/** One long charge down the hall, with or without the lurches. */
function charge(seed: number, dt: number, l: Lurch | null, x = 0) {
  const o = makeZombie(seed)
  place(o, x, HALL.far, 0, 'shamble')
  o.mode = 'sprint'
  let time = 0, wide = 0, count = 0, last = Infinity
  const sides: number[] = []
  while (sighting(o, viewer).distance >= ZOMBIE.reach && time < 8) {
    o.timer = 9
    advance(o, viewer, [], dt)
    time += dt
    if (o.mode !== 'sprint') break
    const { distance } = sighting(o, viewer)
    if (l && lurch(l, o, distance, dt)) {
      assert.ok(distance >= LURCH.clear, 'the last rush is clean')
      count++
      sides.push(l.side)
      last = distance
    }
    assert.ok(Math.abs(o.x) <= HALL.x && Number.isFinite(o.x + o.z + o.speed))
    wide = Math.max(wide, Math.abs(o.x - x * (distance / -HALL.far)))
  }
  return { time, wide, count, sides, last, speed: o.speed }
}

const mean = (a: number[]) => a.reduce((s, n) => s + n, 0) / a.length
const seeds = Array.from({ length: 80 }, (_, i) => i + 1)

// It throws the zombie well off its line, both ways, and it always arrives,
// running, only a little later. The same at any frame rate.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const plain = seeds.map(s => charge(s, dt, null)), thrown = seeds.map(s => charge(s, dt, makeLurch(own(s))))
  assert.ok(mean(thrown.map(r => r.wide)) > 1.4 * mean(plain.map(r => r.wide)), `off its line at ${dt}`)
  const late = mean(thrown.map(r => r.time)) - mean(plain.map(r => r.time))
  assert.ok(late > 0 && late < 0.6, `${late} s late at ${dt}`)
  const counts = thrown.map(r => r.count)
  assert.ok(Math.min(...counts) >= 1 && Math.max(...counts) <= 4 && mean(counts) > 1.5, `${mean(counts)} at ${dt}`)
  assert.ok(thrown.every(r => r.time < 8 && r.speed > ZOMBIE.sprint * 0.6))
  const sides = thrown.flatMap(r => r.sides)
  assert.ok(sides.includes(1) && sides.includes(-1))
}

// Beside a wall it goes the way there is room, whichever way it faces.
for (const heading of [0, Math.PI, 0.3, -2.9]) for (const wall of [-1, 1]) for (const s of seeds) {
  const l = makeLurch(own(s))
  const o: Zombie = { ...makeZombie(s), mode: 'sprint', x: wall * (HALL.x - 0.1), z: -4, heading, speed: 3.5 }
  l.wait = 0
  assert.ok(lurch(l, o, 4, 1 / 60))
  assert.ok(o.kx * wall < 0 && Math.abs(o.kx) <= LURCH.push[1])
  assert.ok(o.speed < 3.5 && o.speed > 1)
}

// Only a real run at some distance, and never a walker, a wounded or a dead one.
for (const [mode, speed, distance] of [
  ['shamble', 3, 5], ['stagger', 3, 5], ['claw', 3, 5], ['dead', 3, 5], ['sprint', 1, 5], ['sprint', 3.5, 1.5],
] as const) {
  const l = makeLurch(own(1)), o: Zombie = { ...makeZombie(1), mode, speed }
  for (let i = 0; i < 300; i++) assert.equal(lurch(l, o, distance, 1 / 60), false)
  assert.deepEqual([o.speed, o.kx, o.kz], [speed, 0, 0])
  assert.deepEqual(lurchPose(l), { knee: 0, trunk: 0, head: 0 })
}
{
  const l = makeLurch(own(2)), o: Zombie = { ...makeZombie(2), mode: 'sprint', speed: 3.5 }
  assert.equal(lurch(l, o, 5, 0), false, 'nothing happens while paused')
  // A shot breaks it off as before.
  l.wait = 0
  lurch(l, o, 5, 1 / 60)
  strike(o, 'torso', 0, -1)
  assert.equal(o.mode, 'stagger')
  assert.equal(lurch(l, o, 5, 1 / 60), false)
}

// The body goes down fast, comes back slower, and ends where it began.
{
  const l: Lurch = { ...makeLurch(own(3)), age: 0, force: 1 }
  let last = lurchPose(l), peak = 0, down = 0
  for (; l.age <= LURCH.lasts + 0.1; l.age += 1 / 60) {
    const now = lurchPose(l)
    for (const k of ['knee', 'trunk', 'head'] as const) {
      assert.ok(now[k] >= 0 && now[k] <= 1 && Math.abs(now[k] - last[k]) < 0.35, `${k} at ${l.age}`)
    }
    if (now.trunk > peak) [peak, down] = [now.trunk, l.age]
    last = now
  }
  assert.ok(peak > 0.95 && down < 0.2)
  assert.deepEqual(last, { knee: 0, trunk: 0, head: 0 })
}
console.log('Bodycam zombie lurch tests passed')
