import assert from 'node:assert/strict'
import { STUMBLE, covered, makeStumble, stumble, stumblePose, type Lying } from './stumble.ts'
import { ZOMBIE, advance, makeZombie, place, type Viewer } from './zombieBrain.ts'

// A body across the hall at z = -3.
const body: Lying[] = [{ ax: -0.9, az: -3, bx: 0.9, bz: -3, radius: 0.24 }]
assert.equal(covered(0, -3, body), 1)
assert.equal(covered(0, -2.7, body), 0)
assert.ok(covered(1.0, -3, body) > 0 && covered(1.2, -3, body) === 0, 'the ends are round')
assert.equal(covered(0, -3, []), 0)
assert.equal(covered(1, 1, [{ ax: 1, az: 1, bx: 1, bz: 1, radius: 0.2 }]), 1, 'a point is no division by zero')

const viewer: Viewer = { x: 0, z: 3, fx: 0, fz: -1 }
/** Send one down the hall at the player, over whatever is lying there. */
function run(bodies: Lying[], mode: 'sprint' | 'shamble', dt: number, seed = 3) {
  const o = makeZombie(seed), s = makeStumble()
  place(o, 0, -6, 0, 'shamble')
  let trips = 0, time = 0, slowest = Infinity, pitch = 0, tread = 0
  for (; time < 30 && o.z < 0; time += dt) {
    o.mode = mode
    o.timer = 9
    advance(o, viewer, [], dt)
    stumble(s, o, bodies, dt)
    if (s.age === 0) trips++
    if (s.age < STUMBLE.recover) slowest = Math.min(slowest, s.age > 0.1 ? o.speed : Infinity)
    const pose = stumblePose(s)
    for (const n of Object.values(pose)) assert.ok(n >= 0 && n <= 1)
    pitch = Math.max(pitch, pose.pitch)
    tread = Math.max(tread, s.tread)
  }
  return { trips, time, slowest, pitch, tread, speed: o.speed }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const clear = run([], 'sprint', dt), tripped = run(body, 'sprint', dt)
  assert.equal(clear.pitch + clear.tread, 0, 'nothing changes on a clear floor')
  assert.deepEqual([clear.trips, tripped.trips], [0, 1], 'one body, one trip')
  assert.ok(tripped.pitch > 0.6, `a run goes headlong at ${dt}`)
  assert.ok(tripped.slowest < 1.3, 'and loses its speed')
  assert.ok(tripped.time > clear.time + 0.3 && tripped.time < clear.time + 1.6, 'but it still arrives')
  assert.ok(tripped.speed > ZOMBIE.sprint * 0.6, 'running again')
  assert.ok(tripped.tread > 0.05 && tripped.tread <= STUMBLE.thick)

  const drag = run(body, 'shamble', dt)
  assert.ok(drag.pitch > 0.05 && drag.pitch < 0.45, 'a shamble only catches a toe')
}

// Standing over a body never sets it off again.
{
  const s = makeStumble(), o = { x: 0, z: -3, heading: 0, speed: 0, random: () => 0.5 }
  s.z = -3
  for (let i = 0; i < 300; i++) stumble(s, o, body, 1 / 60)
  assert.equal(s.force, 0)
  assert.ok(Math.abs(s.tread - STUMBLE.thick) < 1e-3, 'it stands on it')
  // Reused elsewhere, it starts clean.
  Object.assign(o, { z: 4 })
  stumble(s, o, body, 1 / 60)
  assert.ok(s.tread < 1e-6 && s.age === Infinity)
}

// A fast runner can clear a 26 cm leg between frames. Vary where the leg
// falls within one step, including a glancing pass by the rounded ankle.
const leg = { ax: -0.6, az: 0, bx: 0, bz: 0, radius: 0.13 }
const speed = ZOMBIE.sprint * makeZombie(175).pace
for (const dt of [0.075, 1 / 15, 1 / 30, 1 / 60, 1 / 144]) {
  for (const x of [-0.3, 0.125, 0.131]) {
    for (let phase = 0; phase < 32; phase++) {
      const s = makeStumble()
      let draws = 0
      const o = { x, z: 0, heading: 0, speed, random: () => { draws++; return 0.5 } }
      for (let z = -0.6 + speed * dt * phase / 32; z < 0.6; z += speed * dt) {
        o.z = z - STUMBLE.toe
        stumble(s, o, [leg], dt)
      }
      assert.equal(draws, x < leg.radius ? 2 : 0, `one catch or a clean miss at ${x}, ${dt}, ${phase}`)
    }
  }
}

// No phantom path from the origin, across a respawn, or out of a newly
// fallen leg. A real crossing with both samples clear still trips once.
{
  const s = makeStumble()
  const o = { x: -0.3, z: 0, heading: 0, speed, random: () => 0.5 }
  const step = (z: number, bodies = [leg]) => {
    o.z = z - STUMBLE.toe
    stumble(s, o, bodies, 0.075)
  }
  step(0.5)
  step(-0.5)
  step(0, [])
  step(0.14)
  assert.equal(s.force, 0)
  step(-0.14)
  assert.equal(s.age, 0)
  assert.equal(s.over, false)
  assert.ok(s.force > 0.8)
}

// Turning changes the toe path even with little hip travel. A foreshortened
// leg seen end-on still has a rounded edge. Just touching it is a miss.
for (const gap of [0.129, 0.13, 0.131]) {
  const s = makeStumble()
  const turn = 0.16
  const o = { x: 0, z: -STUMBLE.toe * Math.cos(turn), heading: -turn, speed: 0.4, random: () => 0.5 }
  const point = [{ ax: 0, az: gap, bx: 0, bz: gap, radius: 0.13 }]
  stumble(s, o, point, 0.075)
  o.heading = turn
  stumble(s, o, point, 0.075)
  assert.equal(s.force > 0, gap < 0.13)
}
