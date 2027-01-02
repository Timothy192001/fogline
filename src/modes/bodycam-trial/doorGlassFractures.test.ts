import assert from 'node:assert/strict'
import { buildAsylum } from './asylum.ts'
import { KINDS, kindOf } from './impacts.ts'
import { ScarCursor, fractureMaps, fractureQuad, struckPane } from './doorGlassFractures.ts'

const hall = buildAsylum()
const glass = { name: 'Asylum glass', ...hall.get('glass')! }
const tile = KINDS.indexOf(kindOf(glass.name))

// Reverse face of the left leaf at the near end. Float32, oblique print,
// roughly a centimetre clear of both a horizontal and a vertical bar.
const scar = new Float32Array([
  -0.24, 0.18, 0, 0, 0.12, 0.16, 0, 0, 0, 0, -1, 0, -0.456, 1.84, 5.03725, 1,
])
const pane = struckPane(glass, tile, scar)
if (!pane) throw new Error('Expected near pane')
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} != ${b}`)
close(pane.left, -0.012)
close(pane.top, 1.4946 + (2.605 - 1.4946) / 3 - 0.014 - 1.84)
for (let slot = 0; slot < 4; slot++) {
  const corners = fractureQuad(pane, scar, slot)
  for (const p of corners) {
    assert.ok(p.x <= -0.444 + 1e-6 && p.x >= -0.745)
    assert.ok(p.y >= 1.4946 && p.y < 1.851)
    close(p.z, scar[14])
    // Reconstruct every vertex from UV. Clipping mustn't recenter the hole.
    const s = (p.s - 0.5) * (slot & 1 ? -1 : 1), t = (p.t - 0.5) * (slot & 2 ? -1 : 1)
    close(p.x, scar[12] + s * scar[0] + t * scar[4])
    close(p.y, scar[13] + s * scar[1] + t * scar[5])
  }
  close(corners[0].x, -0.444)
  close(corners[2].y, scar[13] + pane.top)
}
const moved = (x: number, y: number, z: number) => new Float32Array([...scar.slice(0, 12), x, y, z, 1])
assert.equal(struckPane(glass, tile, moved(-0.43, 1.84, scar[14])), undefined) // muntin
assert.equal(struckPane(glass, tile, moved(-0.5, 1.8, scar[14] + 0.00225)), undefined) // wood backing
assert.equal(struckPane(glass, tile, moved(-0.746, 1.8, scar[14])), undefined) // stile
assert.equal(struckPane(glass, tile, moved(-0.5, 1.8, 5.06275)), undefined) // other side, wrong normal

// The far door is swung open. Its front is neither on a world axis nor on
// the plane of the closed doors.
const c = Math.cos(1.72), s = Math.sin(1.72)
const swung = new Float32Array([
  0.27 * c, 0, -0.27 * s, 0, 0, 0.27, 0, 0, s, 0, c, 0,
  -0.855 + 0.25 * c + 0.01275 * s, 2.42, -8.05 - 0.25 * s + 0.01275 * c, 1,
])
const open = struckPane(glass, tile, swung)
if (!open) throw new Error('Expected swung pane')
close(open.left, -0.14)
close(open.right, 0.161)

const floor = { name: 'Asylum floor', ...hall.get('floor')! }
assert.equal(KINDS.indexOf(kindOf(floor.name)), tile)
assert.equal(struckPane(floor, tile, scar), undefined)
const floorHit = new Float32Array([0.27, 0, 0, 0, 0, 0, -0.27, 0, 0, 1, 0, 0, 0, 0.0015, 0, 1])
assert.equal(struckPane(glass, tile, floorHit), undefined)

// A miss doesn't consume a slot, even at capacity. Rewrite the oldest glass
// slot with a floor hit, then clear the hall without bumping matrix.version.
const cursor = new ScarCursor()
const slots = new Map<number, typeof pane>()
function shot(version: number, count: number, matrix: Float32Array) {
  const slot = cursor.read(version, count, 2)
  if (slot === undefined) return
  slots.delete(slot)
  const face = struckPane(glass, tile, matrix)
  if (face) slots.set(slot, face)
  return slot
}
assert.equal(shot(1, 1, scar), 0)
assert.equal(shot(1, 1, scar), undefined)
assert.equal(shot(2, 2, swung), 1)
assert.equal(shot(2, 2, swung), undefined)
assert.deepEqual([...slots.keys()], [0, 1])
assert.equal(shot(3, 2, floorHit), 0)
assert.deepEqual([...slots.keys()], [1])
assert.equal(shot(4, 2, swung), 1) // an identical rewrite still counts
assert.equal(shot(5, 2, scar), 0)
assert.equal(cursor.read(5, 0, 2), undefined)
assert.equal(shot(6, 1, scar), 0)

for (const side of [128, 256]) {
  const { color, normal } = fractureMaps(side)
  let chips = 0, splits = 0
  for (let i = 0; i < side * side; i++) {
    const r = Math.hypot((i % side + 0.5) * 2 / side - 1, (Math.floor(i / side) + 0.5) * 2 / side - 1)
    const a = color[4 * i + 3]
    if (r < 0.11 || r > 0.9) assert.equal(a, 0)
    if (r < 0.3 && a > 170 && normal[4 * i + 2] < 254) chips++
    if (r > 0.4 && a > 30) splits++
  }
  assert.ok(chips > splits && splits > 0)
}
