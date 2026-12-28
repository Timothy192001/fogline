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
