import assert from 'node:assert/strict'
import { DOORS, HALL, LAMPS, RIBS, buildAsylum } from './asylum.ts'
import { BAY, REPEAT, SIDE, printInk, supportsPaper, wallpaperMaps } from './wardFadedWallpaper.ts'

const door = DOORS.find(d => d.side === -1 && d.ajar)!
assert.ok(RIBS.includes(-6.8))
assert.ok(BAY.far > -6.8 + 0.15 && BAY.far < -6.64)
const casing = door.at - (door.width + 0.3) / 2
assert.ok(BAY.near < casing && BAY.near > casing - 0.01)
assert.equal(BAY.x, -HALL.wall)
assert.ok(BAY.bottom > HALL.dado + 0.0225 && BAY.bottom < HALL.dado + 0.03)
assert.ok(BAY.top < HALL.height - 0.12 && BAY.top > HALL.height - 0.13)

// Exercise the actual batch at the same precision used in the renderer.
// A missing face must not be inferred from its neighbours or the back wall.
const sheets = buildAsylum()
const wall = sheets.get('wall')!
const positions = Float32Array.from(wall.position)
const indices = Uint32Array.from(wall.index)
assert.ok(supportsPaper(positions, indices))
assert.ok(!supportsPaper([], []))
const wood = sheets.get('wood')!
assert.ok(!supportsPaper(wood.position, wood.index))
let panels = 0
for (let i = 0; i < indices.length; i += 6) {
  if (!supportsPaper(positions, indices.subarray(i, i + 6))) continue
  panels++
  indices.fill(0, i, i + 6)
}
assert.equal(panels, 1)
assert.ok(!supportsPaper(positions, indices))

// A 60 cm swath should span several sprigs. Test the ink field, including
// the alternate rows, independently of the non-repeating wear.
assert.equal(REPEAT.width, 0.18)
assert.equal(REPEAT.height, 0.25)
assert.ok(printInk(0, 0.021) > 0.95)
assert.ok(printInk(0.09, 0.021) < 0.05)
for (let i = 0; i < 80; i++) {
  const u = 0.013 * i, v = 0.027 * i
  const ink = printInk(u, v)
  for (const [du, dv] of [[0.18, 0], [0, 0.25], [0.09, 0.125]]) {
    assert.ok(Math.abs(printInk(u + du, v + dv) - ink) < 1e-10)
  }
}

const { color, normal } = wallpaperMaps()
assert.equal(color.length, 4 * SIDE * SIDE)
assert.equal(normal.length, color.length)
const again = wallpaperMaps()
assert.deepEqual(again.color, color)
assert.deepEqual(again.normal, normal)
const alpha = (u: number, v: number) => {
  const x = Math.floor(u * SIDE / (BAY.near - BAY.far))
  const y = Math.floor(v * SIDE / (BAY.top - BAY.bottom))
  return color[4 * (y * SIDE + x) + 3]
}
const lamp = LAMPS.find(l => l.side === -1 && l.z < BAY.near && l.z > BAY.far)!
for (const dz of [-0.065, 0, 0.065]) {
  for (const dy of [-0.17, 0, 0.17]) {
    assert.equal(alpha(BAY.near - lamp.z + dz, 2 - BAY.bottom + dy), 0)
  }
}
assert.equal(alpha(0.04, 0.48), 0)
assert.equal(alpha(1.74, 0.07), 0)
assert.equal(alpha(2.05, 1.52), 0)
assert.equal(alpha(0.48, 2.2), 0)
assert.equal(alpha(0.4, 0.48), 255)
assert.equal(alpha(1.74, 0.32), 255)
let bare = 0, fibres = 0
for (let i = 3; i < color.length; i += 4) {
  if (!color[i]) bare++
  else if (color[i] < 255) fibres++
}
assert.ok(bare > SIDE * SIDE * 0.025 && bare < SIDE * SIDE * 0.09)
assert.ok(fibres > SIDE)
