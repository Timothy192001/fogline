import assert from 'node:assert/strict'
import { buildAsylum, HALL } from './asylum.ts'
import { WARD } from './wardWarningLamp.ts'
import { transomLayout, transomSheet } from './wardTransom.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
const timber = new Float32Array(buildAsylum().get('wood')!.position)
const layout = transomLayout(timber)
if (!layout) throw new Error('Missing transom on the asylum header')

// Remove only the open pair's header. The other two matching headers,
// jambs and ribs must not be enough to mount a grille on their own.
const otherWood: number[] = []
let headerTop = -Infinity
for (let i = 0; i < timber.length; i += 3) {
  const [x, y, z] = timber.subarray(i, i + 3)
  if (Math.abs(x) < 1.07 && Math.abs(z - HALL.far) < 0.14 && y > 2.76) {
    headerTop = Math.max(headerTop, y)
  } else otherWood.push(x, y, z)
}
near(headerTop, 2.935)
assert.equal(transomLayout(otherWood), undefined)
assert.equal(transomLayout(), undefined)
assert.equal(transomLayout([]), undefined)

const { bottom, top, width, uprights, rails, bar, rail, pitch } = layout
near(bottom - headerTop, 0.012)
near(HALL.height - 0.12 - top, 0.018)
near(width / 2, 0.92 + 0.13 / 2)
assert.equal(rails.length, 2)
near(rails[0] - rail / 2, bottom)
near(rails[1] + rail / 2, top)
assert.ok(rails[1] - rails[0] - rail > 0.3)
assert.equal(uprights.length, 15)
assert.ok(pitch - bar > 0.09)
uprights.forEach((x, i) => {
  near(x, -uprights[uprights.length - 1 - i])
  if (i) near(x - uprights[i - 1], pitch)
  assert.ok(Math.abs(x) + bar / 2 < width / 2)
})

// Check actual vertices, including fasteners. Nothing crosses the clear
// opening, the leaves, the lamp or the front plane of the timber trim.
const sheet = transomSheet(layout)
const { position, normal, color, index, uv } = sheet
assert.deepEqual(sheet, transomSheet(layout))
assert.equal(position.length, normal.length)
assert.equal(position.length, color.length)
assert.equal(position.length * 2, uv.length * 3)
assert.ok(index.length > 0 && index.length % 3 === 0)
assert.ok(index.every(i => i >= 0 && i < position.length / 3))
let plateFront = -Infinity, barBack = Infinity
const centres = new Set<number>(), crossrails = new Set<number>()
for (let i = 0; i < position.length; i += 3) {
  const [x, y, z] = position.slice(i, i + 3)
  assert.ok(Math.abs(x) <= width / 2 && y >= bottom - 1e-6 && y <= top + 1e-6)
  assert.ok(z >= HALL.far && z < WARD.trimFront)
  assert.ok(y > 2.76 && y > 2.73 + 0.01 && y > WARD.lens.y + WARD.glassHalfHeight)
  const [across, half] = uv.slice(i / 3 * 2, i / 3 * 2 + 2)
  assert.ok(Math.abs(across) <= half + 1e-6)
  if (!half) plateFront = Math.max(plateFront, z)
  if (half === bar / 2) {
    centres.add(Math.round((x - across) * 1000))
    barBack = Math.min(barBack, z)
    assert.ok(y > rails[0] && y < rails[1])
  }
  if (half === rail / 2) crossrails.add(Math.round((y - across) * 1000))
}
assert.deepEqual(centres, new Set(uprights.map(x => Math.round(x * 1000))))
assert.deepEqual(crossrails, new Set(rails.map(y => Math.round(y * 1000))))
assert.ok(plateFront > HALL.far && barBack - plateFront > 0.025)
