import assert from 'node:assert/strict'
import { HALL, RIBS, decayNoise, generator } from './asylum.ts'
import { Crown, LEAK, LEAKS, Leak, fallTime } from './leaks.ts'

// Every leak lands in water the floor shader draws (`water` in tileSurface).
const pixels = decayNoise(), side = 256
function sample(u: number, v: number, channel: number) {
  const x = u * side - 0.5, y = v * side - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
  const wrap = (n: number) => ((n % side) + side) % side
  const at = (s: number, t: number) => pixels[4 * (wrap(t) * side + wrap(s)) + channel] / 255
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
}
for (const { x, z } of LEAKS) {
  const depth = sample(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (sample(x * 1.3, z * 1.3, 1) - 0.5)
  assert.ok(depth > 0.67, `the leak at ${x}, ${z} misses its puddle (${depth.toFixed(2)})`)
  assert.ok(Math.abs(x) < HALL.wall - 0.4)
  for (const rib of RIBS) assert.ok(Math.abs(z - rib) > 0.25, 'it comes through plaster, not a beam')
}

// The same number land, at the same pace, whatever the frame rate.
const seconds = 60
const counts = [20, 60, 144].map(fps => {
  const leak = new Leak(1.3, generator(5))
  let landed = 0
  for (let i = 0; i < seconds * fps; i++) {
    for (const y of leak.advance(1 / fps)) { assert.equal(y, 0); landed++ }
    for (const age of leak.drops) assert.ok(Leak.height(age) > 0 && Leak.height(age) <= HALL.height)
    assert.ok(leak.bead >= 0 && leak.bead <= 1)
    assert.ok(leak.drops.length <= 4, 'the module has room to draw them all')
  }
  return landed
})
assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `${counts}`)
assert.ok(counts[0] > seconds / 1.3 * 0.85 && counts[0] < seconds / 1.3 * 1.35, `${counts}`)

// A drop takes the real time to fall.
{
  const leak = new Leak(100, () => 0.001) // lets go after 0.1 s
  let time = 0
  while (!leak.advance(1 / 240).length) time += 1 / 240
  assert.ok(Math.abs(time - 0.1 - fallTime(HALL.height)) < 0.01, `${time}`)
}

// Someone underneath catches it, unless it is already past their head.
{
  const leak = new Leak(100, () => 0.001)
  let hit: number[] = []
  while (!hit.length) hit = leak.advance(1 / 60, LEAK.head)
  assert.deepEqual(hit, [LEAK.head])
  const late = new Leak(100, () => 0.001)
  while (!late.drops.length || Leak.height(late.drops[0]) > 1) late.advance(1 / 60)
  hit = []
  while (!hit.length) hit = late.advance(1 / 60, LEAK.head)
  assert.deepEqual(hit, [0])
}

// The crown hops a hand's height at most, comes back down, and is reused.
const crown = new Crown(generator(9))
crown.burst(1, 0, 2)
assert.equal(crown.drops.filter(d => d.live).length, LEAK.crown)
let top = 0
for (let i = 0; i < 60; i++) {
  crown.advance(1 / 60)
  for (const { at, live } of crown.drops) {
    if (!live) continue
    top = Math.max(top, at[1])
    assert.ok(Math.hypot(at[0] - 1, at[2] - 2) < 0.25)
  }
}
assert.ok(top > 0.02 && top < 0.13, `${top}`)
assert.equal(crown.drops.filter(d => d.live).length, 0)
for (let i = 0; i < 20; i++) crown.burst(0, 0, 0)
assert.equal(crown.drops.filter(d => d.live).length, crown.drops.length)
console.log('leaks ok')
