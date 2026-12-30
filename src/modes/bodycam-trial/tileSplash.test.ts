import assert from 'node:assert/strict'
import { decayNoise, generator } from './asylum.ts'
import { fallDrop, throwDrop, tileWater } from './tileSplash.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const noise = { width: 256, height: 256, data: decayNoise() }

// Deep water, bare tile and the transition between them in the opening hall.
assert.equal(tileWater(noise, -0.25, -1.5), 1)
assert.equal(tileWater(noise, 0, -2.5), 0)
const edge = tileWater(noise, -0.25, -2)
assert.ok(edge > 0.35 && edge < 0.65)
// The fine channel repeats ten times per blue-channel period.
near(tileWater(noise, -0.25 + 1 / 0.13, -2 - 1 / 0.13), edge)

// Bilinear filtering at the corner of a repeating two-by-two map.
// Average blue = 159, fine green = 134, giving depth just over 0.625.
const grid = { width: 2, height: 2, data: new Uint8Array([
  0, 134, 0, 0, 0, 134, 255, 0, 0, 134, 255, 0, 0, 134, 126, 0,
]) }
const t = ((159 + 0.1 * (134 - 127.5)) / 255 - 0.57) / 0.11
near(tileWater(grid, -0.41 / 0.13, -0.41 / 0.13), t * t * (3 - 2 * t))

const at = { x: 1, y: 0.25, z: -2 }
const straight = { x: 0, y: -1, z: 0 }, skim = { x: 0, y: -0.6, z: -0.8 }
for (let seed = 0; seed < 64; seed++) {
  const drop = throwDrop(at, straight, generator(seed))
  const forward = throwDrop(at, skim, generator(seed))
  assert.ok(forward.vz < drop.vz && forward.vy < drop.vy)
  assert.ok(drop.radius > 0 && drop.radius < 0.01)
  const slow = { ...drop }, fast = { ...drop }
  assert.ok(fallDrop(slow, 0.075) && slow.y > at.y)
  for (let i = 0; i < 9; i++) assert.ok(fallDrop(fast, 1 / 120))
  near(slow.x, fast.x)
  near(slow.y, fast.y)
  near(slow.z, fast.z)
  near(slow.vy, fast.vy)
  assert.equal(fallDrop(drop, 4 * 0.15), false, 'retire before a fifth overlapping shot')
}
