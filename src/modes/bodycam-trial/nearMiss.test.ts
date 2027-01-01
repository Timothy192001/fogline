import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { NEAR_MISS, advanceStartle, makeStartle, passing, startle, startlePose } from './nearMiss.ts'
import type { Vec } from './zombieBrain.ts'

// Four metres down the hall, facing the player: its right is the player's left.
const from: Vec = [0, 1.4, 0], head: Vec = [0, 1.6, -4], right = { x: -1, z: 0 }
const at = (x: number, y: number, z = -4): Vec => {
  const d = [x - from[0], y - from[1], z - from[2]], length = Math.hypot(...d)
  return [d[0] / length, d[1] / length, d[2] / length]
}
const past = (x: number, y = 1.6) => passing(from, at(x, y), head, right)

// A hair past the ear is a full start, and it fades to nothing with the gap.
assert.ok(past(0.15)!.strength > 0.99)
let last = 1
for (let x = 0.15; x < 0.7; x += 0.02) {
  const strength = past(x)?.strength ?? 0
  assert.ok(strength <= last + 1e-9)
  last = strength
}
assert.equal(last, 0)
assert.equal(past(NEAR_MISS.head + NEAR_MISS.reach + 0.02), null)
assert.ok(past(0, 1.85)!.strength > 0.5, 'over the top counts')
assert.equal(past(0, 0.9), null, 'at the knees does not')

// Which ear.
assert.equal(past(0.2)!.side, -1)
assert.equal(past(-0.2)!.side, 1)
assert.ok(Math.abs(past(0, 1.85)!.side) < 1e-9)

// Behind the gun, stopped short in another body, or into the wall beforehand.
assert.equal(passing(from, at(0.15, 1.6), [0.15, 1.6, 4], right), null)
assert.equal(passing(from, at(0.15, 1.6), head, right, 2), null)
assert.ok(passing(from, at(0.15, 1.6), head, right, 6))
// Fired across the hall at one with its shoulder to the wall.
const across: Vec = [-2, 1.4, 0], byWall: Vec = [HALL.wall - 0.2, 1.6, -4]
const shot = (x: number): Vec => {
  const d = [x - across[0], 0.2, -4], length = Math.hypot(...d)
  return [d[0] / length, d[1] / length, d[2] / length]
}
assert.ok(passing(across, shot(byWall[0] - 0.4), byWall, right))
assert.equal(passing(across, shot(byWall[0] + 0.55), byWall, right), null)
assert.ok(passing([0, 6.4, 0], at(0.15, 1.6), [0, 6.6, -4], right, Infinity, 5), 'measured from the floor it stands on')

/** Peak duck, when it came, and what is left after `seconds`. */
function play(dt: number, seconds: number, shots = [0], side = -1) {
  const s = makeStartle()
  let peak = 0, when = 0, fastest = 0, fired = 0, before = 0
  for (let n = 0; n * dt < seconds; n++) {
    while (fired < shots.length && shots[fired] <= n * dt + 1e-9) { startle(s, { strength: 1, side }); fired++ }
    advanceStartle(s, dt)
    const { pitch } = startlePose(s)
    fastest = Math.max(fastest, Math.abs(pitch - before) / dt)
    before = pitch
    if (s.duck > peak) [peak, when] = [s.duck, (n + 1) * dt]
  }
  return { s, peak, when, fastest }
}

// Quick to start, soon over, and the same at any frame rate.
for (const dt of [1 / 240, 1 / 60, 1 / 30, 0.075]) {
  const { peak, when } = play(dt, 0.4)
  assert.ok(peak > 0.9 && peak <= 1 + 1e-9, `${peak} at ${dt}`)
  assert.ok(Math.abs(when - 0.1) <= dt)
  assert.deepEqual(play(dt, 2).s, makeStartle(), 'stands straight again')
}
const slow = play(1 / 30, 0.3).s, fast = play(1 / 240, 0.3).s
for (const key of ['duck', 'duckRate', 'lean', 'leanRate'] as const) assert.ok(Math.abs(slow[key] - fast[key]) < 1e-9)
assert.ok(play(1 / 60, 0.55).s.duck < 0.1)

// Away from the round: past its left ear it leans right.
assert.ok(startlePose(play(1 / 60, 0.1).s).roll > 0.2)
assert.ok(startlePose(play(1 / 60, 0.1, [0], 1).s).roll < -0.2)

// As fast as the trigger goes, it neither folds in half nor snaps.
const volley = play(1 / 60, 2.5, Array.from({ length: 12 }, (_, i) => i * 0.15))
const { pitch, chin } = startlePose({ ...makeStartle(), duck: volley.peak })
assert.ok(pitch < 0.35 && chin < 0.43)
assert.ok(volley.fastest < 10)

// No time, no change.
const still = makeStartle()
startle(still, { strength: 1, side: 0 })
const copy = { ...still }
advanceStartle(still, 0)
assert.deepEqual(still, copy)
