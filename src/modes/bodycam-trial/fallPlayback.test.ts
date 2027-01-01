import assert from 'node:assert/strict'
import { makeFallPlayback } from './fallPlayback.ts'

// A pair of joint coordinates moving in opposite directions.
function fall(limit = Infinity) {
  const points = new Float32Array(2), shown = new Float32Array(2)
  let ticks = 0, collisions = 0
  const body = {
    running: true,
    update(dt: number) {
      assert.equal(dt, 1 / 60)
      assert.equal(collisions, ticks)
      // Interpolated poses must never leak back into the next physics tick.
      assert.equal(points[0], ticks)
      assert.equal(points[1] + ticks, 0)
      points[0] = ++ticks
      points[1] = -ticks
      shown.set(points)
      this.running = ticks < limit
      return this.running
    },
  }
  const playback = makeFallPlayback(body, points, () => collisions++, sample => shown.set(sample))
  return { ...playback, shown, solved: () => collisions }
}

for (const hz of [15, 30, 60, 90, 120, 144, 240]) {
  const f = fall()
  for (let frame = 1; frame <= hz; frame++) {
    f.update(1 / hz)
    const expected = frame * 60 / hz
    assert.ok(Math.abs(f.shown[0] - expected) < 1e-5)
    assert.ok(Math.abs(f.shown[1] + expected) < 1e-5)
    assert.equal(f.solved(), Math.ceil(expected))
  }
}

// A long frame crosses several wall checks. The last pose still reaches
// the floor on time, even when the physics tick puts the body to sleep.
const stopped = fall(5)
stopped.update(0.075)
assert.equal(stopped.solved(), 5)
stopped.update(0)
assert.ok(Math.abs(stopped.shown[0] - 4.5) < 1e-5)
stopped.update(1 / 120)
stopped.update(1)
assert.equal(stopped.shown[0], 5)
assert.equal(stopped.solved(), 5)

// Reusing a character discards any remaining fraction of its old fall.
const pooled = fall()
pooled.update(1 / 240)
pooled.reset()
pooled.update(1 / 120)
assert.equal(pooled.shown[0], 1.5)

// Clip the endpoint before blending. Even the first partial frame must
// stay on the near side of the wall, without moving the solved endpoint.
const hand = new Float32Array([0.8])
let x = 0
const wall = makeFallPlayback({
  running: true,
  update() { hand[0] = 1.4; return true },
}, hand, () => { hand[0] = 1 }, sample => { x = sample[0] })
wall.update(1 / 120)
assert.ok(Math.abs(x - 0.9) < 1e-5)
assert.equal(hand[0], 1)
wall.update(1 / 120)
assert.equal(x, 1)
