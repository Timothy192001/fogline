import assert from 'node:assert/strict'
import { HELMET, fits, helmetSolid, rim, shell } from './partnerHelmet.ts'

const { centre, half, thick } = HELMET

// The partner's bare head, measured on the model: height, then how far it
// reaches to the side, behind and in front, in the head bone's metres.
const HEAD = [
  [0.2, 0.015, -0.017, 0.044], [0.18, 0.056, -0.052, 0.081], [0.16, 0.069, -0.079, 0.091],
  [0.14, 0.074, -0.1, 0.098], [0.12, 0.076, -0.083, 0.101], [0.1, 0.082, -0.103, 0.115],
  [0.08, 0.088, -0.098, 0.127],
]
for (const [y, side, back, front] of HEAD) {
  const height = y - centre[1]
  for (const [bearing, reach] of [[0, front], [Math.PI / 2, side], [Math.PI, -back]]) {
    if (height < rim(bearing)) continue // bare below the edge
    const [x, , z] = shell(bearing, height, -thick)
    assert.ok(Math.hypot(x - centre[0], z - centre[2]) > reach + 0.003, `clear of the skull at ${y}, ${bearing}`)
  }
}

// High cut: open over the ears and the eyes, low on the nape, the same both sides.
assert.ok(centre[1] + rim(0) > 0.13 && centre[1] + rim(0) < 0.15)
assert.ok(centre[1] + rim(Math.PI / 2) > 0.115)
assert.ok(rim(Math.PI) < rim(Math.PI / 2) - 0.05)
for (let i = 0; i < 40; i++) {
  const b = i / 40 * Math.PI
  assert.ok(Math.abs(rim(b) - rim(-b)) < 1e-9)
  assert.ok(Math.abs(rim(b + 0.02) - rim(b)) < 0.006, 'no step in the edge')
}

const { positions, colors, indices } = helmetSolid()
assert.equal(positions.length, colors.length)
assert.ok([...positions, ...colors].every(Number.isFinite))
assert.ok(indices.every(i => i >= 0 && i < positions.length / 3))
assert.ok(indices.length / 3 < 4500, 'cheap enough for a phone')
const at = (i: number) => positions.slice(i * 3, i * 3 + 3)

// The first sheet is the outside of the shell. Its faces must look outward.
for (let i = 0; i < 48 * 12 * 6; i += 3) {
  const [a, b, c] = indices.slice(i, i + 3).map(at)
  const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k])
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  const out = a.map((v, k) => (v + b[k] + c[k]) / 3 - centre[k])
  if (out[1] < 0) out[1] = 0 // straight sides below the centre
  if (Math.hypot(...n) < 1e-12) continue // the crown's closing point
  assert.ok(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0, `face ${i / 3} is inside out`)
}

// Nothing hangs off it: all within a hand's width of the head, straps under the chin.
let low = Infinity
for (let i = 0; i < positions.length; i += 3) {
  const [x, y, z] = positions.slice(i, i + 3)
  low = Math.min(low, y)
  assert.ok(Math.abs(x) < half[0] + 0.012 && y < centre[1] + half[1] + 0.001 && Math.abs(z - centre[2]) < half[2] + 0.02)
}
assert.ok(low < -0.012 && low > -0.035)

assert.ok(fits(0.06847))
assert.ok(!fits(0.09)) // somebody else's head
console.log('partner helmet: ok')
