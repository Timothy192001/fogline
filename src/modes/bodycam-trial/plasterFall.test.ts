import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOORS, FOOTPRINT, HALL, RIBS, decayNoise } from './asylum.ts'
import { PLASTER_FALL as F, clearFloor, dropPlaster, makePeel } from './plasterFall.ts'
import { buildWardGenerator } from './wardGenerator.ts'

const pixels = decayNoise(256)
assert.ok(F.lane > FOOTPRINT.x, 'heaps stay out of the walking lane')

// The rubble reads the shader's own peeling. If that is retuned, so must this be.
const shader = readFileSync('src/modes/bodycam-trial/asylumMaterials.ts', 'utf8')
for (const line of [
  'return 0.62 * texture2D(decay, p * 0.21).r + 0.38 * texture2D(decay, p * 0.83 + 0.37).g;',
  'float damp = texture2D(decay, p * 0.11 + 0.6).b;',
  'float threshold = 0.6 - 0.2 * smoothstep(0.45, 0.8, damp);',
  'float high = smoothstep(2.3, 3.5, p.y), low = 1.0 - smoothstep(1.1, 1.75, p.y);',
  'float threshold = 0.62 - 0.13 * damp;',
]) assert.ok(shader.includes(line), 'peeling shader changed: ' + line)

const peel = makePeel(pixels)
let bare = 0, all = 0
for (let x = -2; x <= 2; x += 0.1) for (let z = F.far; z < F.near; z += 0.1) { all++; if (peel.ceiling(x, z)) bare++ }
assert.ok(bare / all > 0.03 && bare / all < 0.6, 'some of the ceiling is down, not all: ' + bare / all)

for (const [quality, most] of [['low', 6500], ['high', 17000]] as const) {
  const data = dropPlaster(pixels, quality)
  const { position: p, normal: n, color, uv, index, heaps, powder } = data
  const count = p.length / 3
  assert.ok(data.pieces > (quality === 'low' ? 120 : 380))
  assert.ok(index.length / 3 < most, `${quality}: ${index.length / 3} triangles`)
  assert.equal(n.length, p.length)
  assert.equal(color.length, p.length)
  assert.equal(uv.length, count * 2)
  for (const list of [p, n, color, uv]) assert.ok(list.every(Number.isFinite))
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i < count))

  let tallest = 0
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i], p[i + 1], p[i + 2]]
    assert.ok(y >= -1e-9, 'nothing sinks into the floor')
    assert.ok(y <= F.heap + 1e-9)
    if (Math.abs(x) < F.lane) assert.ok(y <= F.underfoot + 1e-9, 'the lane stays flat enough to walk')
    assert.ok(Math.abs(x) <= F.skirting && z >= F.far && z <= F.near)
    for (const d of DOORS) {
      assert.ok(!(x * d.side > 1.6 && Math.abs(z - d.at) < d.width / 2), 'doorways stay clear')
    }
    for (const rib of RIBS) assert.ok(!(Math.abs(x) > 2 && Math.abs(z - rib) < 0.135))
    tallest = Math.max(tallest, y)
    assert.ok(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-6)
  }
  assert.ok(tallest > 0.1, 'heaps are deep enough to throw a long shadow: ' + tallest)

  // Every face is wound the way its normal points, or it would be culled.
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    const u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k])
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    assert.ok(face[0] * n[a] + face[1] * n[a + 1] + face[2] * n[a + 2] >= -1e-9, 'face turned inside out')
  }

  assert.ok(heaps.length >= 5 && new Set(heaps.map(h => h.side)).size === 2, 'heaps along both walls')
  assert.ok(powder.length > heaps.length && powder.every(d => d.radius > 0 && d.radius < 1))
  // Dust in the lane lies below a hole.
  for (const { x, z } of powder.slice(heaps.length)) assert.ok(peel.ceiling(x, z))
  assert.deepEqual(dropPlaster(pixels, quality), data, 'the same hall every time')
}

// The generator stands on clean tiles. So do the radiators and the figure.
const { position: g } = buildWardGenerator().body
for (let i = 0; i < g.length; i += 3) assert.ok(!clearFloor(g[i], g[i + 2]))
for (const [x, z] of [[2.09, -1.25], [-2.09, 1.05], [1.945, -4.55]]) assert.ok(!clearFloor(x, z))
assert.ok(clearFloor(0, 0) && !clearFloor(HALL.wall, 0))
console.log('bodycam fallen plaster tests passed')
