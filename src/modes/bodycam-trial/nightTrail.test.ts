import assert from 'node:assert/strict'
import { TRAIL, keep, memorySize, remember } from './nightTrail.ts'

type RGB = readonly [number, number, number]
const grey = (v: number): RGB => [v, v, v]
const wall = grey(0.05), body = grey(0.45)

/** Brightness left over the wall `after` seconds since a body moved off it. */
function left(rate: number, after: number, now = wall, before = body) {
  let memory: RGB = before
  for (let i = 0; i < Math.round(after * rate); i++) memory = remember(now, memory, keep(1 / rate))
  return memory[0] - now[0]
}

// A body crossing a dark wall leaves a visible copy, which fades and is gone.
assert.ok(left(60, 1 / 60) > 0.05)
assert.ok(left(60, 0.2) < left(60, 0.1))
assert.ok(left(60, 0.1) > 0.02)
assert.ok(left(60, 1) < 1 / 255)

// It lasts as long on any screen.
for (const rate of [30, 120, 240]) assert.ok(Math.abs(left(rate, 0.2) - left(60, 0.2)) < 0.012, `${rate}`)

// Nothing trails across lit walls, or over a body that steps into the light.
assert.equal(left(60, 1 / 60, grey(0.35), grey(0.9)), 0)
assert.deepEqual(remember(body, wall, keep(1 / 60)), body)
// Half-lit walls get less than dark ones.
const half = left(60, 1 / 60, grey(0.24), grey(0.3))
assert.ok(half > 0 && half < left(60, 1 / 60, wall, grey(0.11)))

// A muzzle flash cannot leave the hall glowing, and colour keeps its hue.
for (const before of [grey(1), [1, 0.7, 0.4] as const]) {
  const lit = remember(wall, before, 1)
  const trail = lit.map((c, i) => c - wall[i])
  assert.ok(Math.max(...trail) <= TRAIL.most + 1e-9)
  assert.ok(Math.abs(trail[2] / trail[0] - (before[2] - wall[2]) / (before[0] - wall[0])) < 1e-9)
}

// A still picture is left exactly alone, and a cleared memory adds nothing.
assert.deepEqual(remember(wall, wall, keep(1 / 60)), wall)
assert.deepEqual(remember(wall, body, 0), wall)
assert.equal(keep(0), 1)
assert.equal(keep(-1), 1)

assert.deepEqual(memorySize(1920, 1080), { width: 480, height: 270 })
assert.deepEqual(memorySize(1, 1), { width: 1, height: 1 })
