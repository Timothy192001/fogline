import assert from 'node:assert/strict'
import { HALL, LAMPS, generator } from './asylum.ts'
import { LAMP, brokenShade, bulbPop, burst, dropShard, dying, FALL } from './lampBreak.ts'

// One rise, then only ever darker, down to nothing. Calm never brightens.
assert.ok(dying(0) > 1 && dying(0, true) === 1)
for (const calm of [false, true]) {
  let last = dying(0, calm)
  for (let t = 0; t < 2; t += 1 / 120) {
    const now = dying(t, calm)
    assert.ok(now <= last && now >= 0)
    last = now
  }
  assert.equal(last, 0)
}

// Drawn inside the old shade's clearance, facing both ways, and torn open where
// the round came out more than where it went in.
const way = [0, 0, -1] as const
for (let seed = 0; seed < 40; seed++) {
  const { index, position } = brokenShade([Math.sin(seed), 0.2, Math.cos(seed)], seed)
  assert.ok(index.length < 6 * 2 * 72 * 16 && position.every((n, i) => Number.isFinite(n) && (i % 3 !== 1 || Math.abs(n) <= 0.1001)))
}
const { position, normal, color, uv, index } = brokenShade(way, 7)
const count = position.length / 3
assert.equal(normal.length, 3 * count)
assert.equal(color.length, 3 * count)
assert.equal(uv.length, 2 * count)
assert.ok([...position, ...normal, ...color].every(Number.isFinite))
assert.ok(index.every(i => i >= 0 && i < count))
for (let i = 0; i < count; i++) {
  assert.ok(Math.hypot(position[3 * i], position[3 * i + 2]) <= 0.1301 && Math.abs(position[3 * i + 1]) <= 0.1001)
  assert.ok(Math.abs(Math.hypot(...normal.slice(3 * i, 3 * i + 3)) - 1) < 1e-9)
}
let entry = 0, exit = 0
for (let i = 0; i < index.length; i += 3) {
  const [a, b, c] = [0, 1, 2].map(k => position.slice(3 * index[i + k], 3 * index[i + k] + 3))
  const u = b.map((n, k) => n - a[k]), w = c.map((n, k) => n - a[k])
  const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  const n = normal.slice(3 * index[i], 3 * index[i] + 3)
  assert.ok(face[0] * n[0] + face[2] * n[2] > 0, 'the outside faces out and the lining faces in')
  if (a[2] > 0) entry++
  else exit++
}
assert.ok(exit < entry)
assert.ok(entry + exit < 2 * 2 * 72 * 16 && entry + exit > 0.8 * 2 * 2 * 72 * 16)

// Glass from every lamp ends on the floor, inside the walls.
for (const { side, z } of LAMPS) {
  const at = [side * (HALL.wall - 0.32), 2.13, z] as const
  const shot = [side * 0.6, 0.2, -0.77] as const
  const pieces = burst(at, shot, LAMP.shards, generator(3))
  assert.equal(pieces.length, LAMP.shards)
  for (const c of pieces) {
    for (let t = 0; t < 4; t += 1 / 60) {
      dropShard(c, 1 / 60, 0, HALL.wall - 0.03)
      assert.ok(Math.abs(c.x) <= HALL.wall - 0.03 + 1e-9)
    }
    assert.ok(c.resting && c.y >= 0 && c.y < 0.02)
  }
}

// Loud at once, then again as the pieces land.
const sr = 24000, pop = bulbPop(sr, 5)
const power = (from: number, to: number) => {
  const part = pop.subarray(from * sr, to * sr)
  return part.reduce((sum, s) => sum + s * s, 0) / part.length
}
assert.ok(pop.every(s => Number.isFinite(s) && Math.abs(s) <= 1))
assert.ok(power(0, 0.03) > power(FALL, FALL + 0.3))
assert.ok(power(FALL, FALL + 0.3) > 4 * power(FALL - 0.15, FALL))
