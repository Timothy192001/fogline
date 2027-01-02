import assert from 'node:assert/strict'
import { LOCK_ON, corners, holdAt, makeLockOn, subjectOf, type Hold } from './lockOn.ts'

const full = LOCK_ON.confirm + LOCK_ON.steps / LOCK_ON.rate

// Nothing, then corners that only ever close in, then the lock for good.
assert.equal(holdAt(0), null)
assert.deepEqual(holdAt(LOCK_ON.confirm), { locked: false, spread: 1 })
assert.deepEqual(holdAt(full), { locked: true, spread: 0 })
assert.deepEqual(holdAt(60), { locked: true, spread: 0 })
const spreads = new Set<number>()
let previous = 1
for (let t = LOCK_ON.confirm; t < full - 1e-3; t += 0.002) {
  const hold = holdAt(t)!
  assert.ok(!hold.locked && hold.spread > 0 && hold.spread <= previous)
  previous = hold.spread
  spreads.add(hold.spread)
}
assert.equal(spreads.size, LOCK_ON.steps, 'one move for each detection')

// Takes about as long at any frame rate, and no longer than a glance.
assert.ok(full < 0.4)
for (const fps of [15, 24, 30, 60, 144]) {
  const step = makeLockOn<string>()
  let frames = 0
  while (!step('a', 1 / fps)?.locked) assert.ok(++frames < 200)
  assert.ok(Math.abs(frames / fps - full) <= 1 / fps + 1e-6, `${fps} fps took ${frames / fps}`)
}

const dt = 1 / 60
function run(step: (now: string | null, dt: number) => Hold, now: string | null, seconds: number) {
  let hold: Hold = null
  for (let t = 0; t < seconds; t += dt) hold = step(now, dt)
  return hold
}

// A single frame glimpsed through a gap draws nothing.
const glimpse = makeLockOn<string>()
assert.equal(glimpse('a', dt), null)
assert.equal(glimpse(null, dt), null)

// Passing behind a post keeps the lock. Going away for longer loses it.
const step = makeLockOn<string>()
assert.ok(run(step, 'a', 1)?.locked)
assert.equal(run(step, null, 0.15), null)
assert.ok(step('a', dt)?.locked)
run(step, null, 0.4)
assert.equal(step('a', dt), null)

// Being hidden is not being looked at.
const hidden = makeLockOn<string>()
run(hidden, 'a', 0.03)
run(hidden, null, 0.2)
assert.equal(hidden('a', dt), null)

// Somebody new is found from scratch, even with no gap between them.
assert.ok(run(step, 'a', 1)?.locked)
assert.equal(step('b', dt), null)
assert.ok(run(step, 'b', 1)?.locked)

// Whose box is it?
const box = { left: 100, top: 50, width: 40, height: 100 }
const at = (id: string, x: number, y = 90, alive = true) => ({ id, alive, at: { x, y } })
assert.equal(subjectOf(box, [at('a', 120), at('b', 300)], null), 'a')
assert.equal(subjectOf(box, [at('a', 300), at('b', 121)], 'a'), 'b')
assert.equal(subjectOf(box, [at('a', 105), at('b', 120)], 'a'), 'a', 'two crossing')
assert.equal(subjectOf(box, [at('a', 105), at('b', 120)], null), 'b', 'the centred one')
assert.equal(subjectOf(box, [at('a', 90), at('b', 300)], 'a'), 'a', 'a lunge ahead of the smoothing')
assert.equal(subjectOf(box, [at('a', 120, 90, false)], 'a'), 'a', 'a body going down')
assert.equal(subjectOf(box, [at('a', 120, 90, false), at('b', 125)], 'a'), 'b')
assert.equal(subjectOf(box, [{ id: 'a', alive: true, at: null }], null), null)

// Corners start outside the box, end on it, and stay in proportion.
for (const [w, h] of [[12, 30], [44, 98], [380, 560], [900, 1400]]) {
  assert.equal(corners(w, h, 0).out, 0)
  const { out, arm } = corners(w, h, 1)
  assert.ok(out >= 20 && out <= 125, `${w}x${h} starts ${out} out`)
  assert.ok(2 * arm <= w + 2 * out, 'arms never cross')
  assert.ok(arm >= 6 && arm <= 45)
}
