import assert from 'node:assert/strict'
import { LOST, certainty, followFall, startFall } from './lostSubject.ts'

/** Seconds until the box is gone, and every opacity on the way. */
function watch(fps: number, head: (t: number) => number) {
  const seen: number[] = []
  let fall = startFall()
  for (let i = 1; i <= 5 * fps; i++) {
    fall = followFall(fall, head(i / fps), 1 / fps)
    seen.push(certainty(fall))
    if (!seen.at(-1)) return { time: i / fps, seen }
  }
  throw new Error('never let go')
}

assert.equal(certainty(startFall()), 1, 'nothing changes on the frame of the kill')

// A head dropped from standing height by gravity.
const drop = (t: number) => Math.max(0.12, 1.6 - 4.9 * t * t)
const lands = Math.sqrt((1.6 - LOST.low) / 4.9)
for (const fps of [15, 30, 60, 144]) {
  const { time, seen } = watch(fps, drop)
  assert.ok(seen[Math.floor(lands * fps) - 1] === 1, `whole on the way down at ${fps} fps`)
  assert.ok(time >= lands + LOST.fade - 1e-9 && time <= lands + LOST.fade + 2 / fps + 1e-9, `${time} s at ${fps} fps`)
  assert.ok(seen.every((a, i) => !i || a <= seen[i - 1]), 'only ever fades')
}

// Slumped sitting against a wall, it still lets go.
const propped = watch(60, () => 0.95).time
assert.ok(propped >= LOST.longest && propped < LOST.longest + LOST.fade + 0.05)

// Bouncing back up does not bring the lock back.
let bounce = followFall(startFall(), 0.4, 0.016)
bounce = followFall(bounce, 1.5, 0.1)
assert.ok(certainty(bounce) < 1)
assert.equal(certainty(followFall(bounce, 1.5, 0.3)), 0)

// Paused, or a clock that steps back, holds everything where it is.
const held = followFall(startFall(), 1.5, 0)
assert.deepEqual(followFall(held, 1.5, -1), held)
console.log('bodycam lost subject: ok')
