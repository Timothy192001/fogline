import assert from 'node:assert/strict'
import { FOOTPRINT, buildAsylum } from './asylum.ts'
import { FLOOR_WEAR as W, LIFTED, floorTiles, wearMap } from './floorWear.ts'

const tiles = floorTiles()
const at = (n: number) => ({
  x: (n % W.columns + W.left + 0.5) * W.tile,
  z: (Math.floor(n / W.columns) + W.far + 0.5) * W.tile,
})

// Repeatable, and one entry for every tile of the slab that is really built.
assert.deepEqual(floorTiles(), tiles)
assert.equal(tiles.length, W.columns * W.rows)
{
  const { position } = buildAsylum().get('floor')!
  for (let i = 0; i < position.length; i += 3) {
    const column = Math.floor(position[i] / W.tile) - W.left, row = Math.floor(position[i + 2] / W.tile) - W.far
    assert.ok(column >= 0 && column < W.columns && row >= 0 && row < W.rows, `no tile at ${column}, ${row}`)
  }
}

// Every patch lifts something, and nothing comes up away from one.
for (const patch of LIFTED) {
  assert.ok(tiles.some((t, n) => t.gone && Math.hypot(at(n).x - patch.x, at(n).z - patch.z) < patch.radius * 1.25))
}
tiles.forEach((t, n) => {
  if (t.gone) assert.ok(LIFTED.some(p => Math.hypot(at(n).x - p.x, at(n).z - p.z) < p.radius * 1.25))
})

// Still a tiled floor where the player walks, and nearly whole down the middle.
const share = (list: typeof tiles, test: (t: typeof tiles[number]) => boolean) => list.filter(test).length / list.length
const walked = tiles.filter((_, n) => Math.abs(at(n).x) < 2 && at(n).z > FOOTPRINT.far && at(n).z < FOOTPRINT.near)
const middle = tiles.filter((_, n) => Math.abs(at(n).x) < 0.5 && at(n).z > FOOTPRINT.far && at(n).z < FOOTPRINT.near)
assert.ok(share(walked, t => t.gone) > 0.04 && share(walked, t => t.gone) < 0.2)
assert.ok(share(middle, t => t.gone) < 0.08)
assert.ok(share(walked, t => t.reach > 0) > 0.12 && share(walked, t => t.reach > 0) < 0.45)

// A break keeps to its own tile. Beside a hole it is at a corner on the hole.
const pixels = wearMap(tiles)
tiles.forEach((t, n) => {
  if (t.gone) assert.equal(t.reach, 0)
  if (!t.reach) return
  assert.ok(t.reach >= W.break[0] && t.reach <= W.break[1] && W.break[1] < W.tile)
  const open = pixels[n * 4 + 3]
  if (open) assert.ok(open & (t.corner & 1 ? 1 : 2) || open & (t.corner & 2 ? 4 : 8))
})

// The map says what the list does, and neighbours agree about each other.
tiles.forEach((t, n) => {
  const [gone, corner, reach, open] = pixels.subarray(n * 4, n * 4 + 4)
  assert.equal(gone, t.gone ? 255 : 0)
  assert.equal(corner, t.corner)
  assert.ok(Math.abs(reach / 255 * W.tile - t.reach) < 0.001)
  const i = n % W.columns
  assert.equal(Boolean(open & 1), i + 1 < W.columns && tiles[n + 1].gone)
  assert.equal(Boolean(open & 2), i > 0 && tiles[n - 1].gone)
  assert.equal(Boolean(open & 4), Boolean(tiles[n + W.columns]?.gone))
  assert.equal(Boolean(open & 8), Boolean(tiles[n - W.columns]?.gone))
})
