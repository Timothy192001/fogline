import assert from 'node:assert/strict'
import { JOLT, jolt } from './bodyJolt.ts'
import type { Vec } from './zombieBrain.ts'

/** Velocity in m/s of each still point after one round. */
function kicked(points: Vec[], at: Vec, way: Vec, floor = 0) {
  const now = Float32Array.from(points.flat()), last = now.slice()
  jolt(now, last, at, way, floor)
  assert.deepEqual([...now], [...Float32Array.from(points.flat())], 'a jolt changes speed, never position')
  return points.map((_, i) => [0, 1, 2].map(k => (now[i * 3 + k] - last[i * 3 + k]) * 60))
}
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 0.01, message ?? `${a} is not ${b}`)

// In the air it is carried straight along the shot.
const s = Math.SQRT1_2
const [air] = kicked([[0, 1.2, -2]], [0, 1.2, -2], [0, -s, -s])
near(air[0], 0)
near(air[1], -JOLT.speed * s)
near(air[2], -JOLT.speed * s)

// On the floor the same round lifts it, and still drives it away from the gun.
const [lying] = kicked([[0, 0.12, -2]], [0, 0.12, -2], [0, -s, -s])
assert.ok(lying[1] > 0.5, 'a body on the tiles hops')
near(lying[2], -JOLT.speed * s)

// Straight down is the hardest hop, and nothing ever leaves faster than the round gave it.
const [under] = kicked([[0, 0.1, 0]], [0, 0.1, 0], [0, -1, 0])
assert.ok(under[1] > lying[1] && Math.hypot(...under) <= JOLT.speed)

// The part that was hit jumps, its neighbour follows, the far end lies still.
const [hand, elbow, foot] = kicked([[0, 0.1, 0], [0.25, 0.1, 0], [1.3, 0.1, 0]], [0, 0.1, 0], [0, -s, -s])
  .map(v => Math.hypot(...v))
assert.ok(hand > 2 * elbow && elbow > 0.2 && foot < 1e-3)

// Height is measured from the floor underfoot, not from zero.
const [raised] = kicked([[0, 3.12, -2]], [0, 3.12, -2], [0, -s, -s], 3)
near(raised[1], lying[1])

// It adds to a fall already under way instead of stopping it.
const now = Float32Array.from([0, 1, 0]), last = Float32Array.from([0, 1.05, 0])
jolt(now, last, [0, 1, 0], [0, 0, -1], 0)
near((now[1] - last[1]) * 60, -3)
near((now[2] - last[2]) * 60, -JOLT.speed)
