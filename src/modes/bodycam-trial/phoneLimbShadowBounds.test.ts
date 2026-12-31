import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FALLEN, FEET, REACH } from './contacts.ts'
import { alignLimbBounds, MIN_PROJECTION, useLimbBounds } from './modules/phoneLimbShadowBounds.ts'

for (const quality of ['auto', 'low', 'medium', 'high', 'unknown']) {
  assert.equal(useLimbBounds(quality, false), false)
  assert.equal(useLimbBounds(quality, true), quality === 'auto' || quality === 'low')
}

// Read the real shader as text so changes to contacts.ts cannot silently
// disable this optimization. No renderer or scene is needed.
const source = readFileSync(new URL('./modules/contacts.ts', import.meta.url).pathname, 'utf8')
const original = source.match(/vertexShader:[^`]*`([^`]+)`/)?.[1]
if (!original) throw new Error('Missing Floor contacts vertex shader')
const material = { vertexShader: original, needsUpdate: false }
const restore = alignLimbBounds(material)
if (!restore) throw new Error('Floor contacts bounds did not match')
assert.ok(material.needsUpdate)
const shader = material.vertexShader
assert.ok(shader.startsWith(original.slice(0, original.indexOf('vec2 lo'))))
assert.ok(shader.endsWith(original.slice(original.indexOf('point = (vec3'))))
assert.ok(shader.includes('vec2 delta = endPoint.xz - a.xz;'))
assert.ok(shader.includes('float span = length(delta);'))
assert.ok(shader.includes(`if (span < ${MIN_PROJECTION})`))
assert.ok(shader.includes('floorXZ = mix(lo, hi, position.xy);'))
assert.ok(shader.includes('vec2 along = delta / span;'))
assert.ok(shader.includes('vec2 across = vec2(-along.y, along.x);'))
assert.ok(shader.includes('vec2 offset = (position.xy * 2.0 - 1.0) * (REACH * radius);'))
assert.ok(shader.includes('mix(a.xz, endPoint.xz, position.x) + along * offset.x + across * offset.y'))
material.needsUpdate = false
assert.equal(alignLimbBounds(material), undefined)
assert.equal(material.needsUpdate, false)
restore()
assert.equal(material.vertexShader, original)
assert.ok(material.needsUpdate)
const changed = { vertexShader: original.replace('mix(lo, hi', 'mix(hi, lo'), needsUpdate: false }
assert.equal(alignLimbBounds(changed), undefined)
assert.equal(changed.needsUpdate, false)

// Mirror the four vertex invocations in the mesh's actual index order.
// A positive area below means both triangles face up in Three's XZ plane.
type XZ = [number, number]
const corners: XZ[] = [[0, 0], [0, 1], [1, 1], [1, 0]]
function quad([x, z]: XZ, [ex, ez]: XZ, radius: number, stock = false): XZ[] {
  const span = Math.hypot(ex - x, ez - z), pad = REACH * radius
  if (stock || span < MIN_PROJECTION) {
    return corners.map(([u, v]) => [
      u ? Math.max(x, ex) + pad : Math.min(x, ex) - pad,
      v ? Math.max(z, ez) + pad : Math.min(z, ez) - pad,
    ])
  }
  const ax = (ex - x) / span, az = (ez - z) / span
  return corners.map(([u, v]) => {
    const along = (2 * u - 1) * pad, across = (2 * v - 1) * pad
    return [(u ? ex : x) + ax * along - az * across, (u ? ez : z) + az * along + ax * across]
  })
}

function side(a: XZ, b: XZ, p: XZ) {
  return (b[1] - a[1]) * (p[0] - a[0]) - (b[0] - a[0]) * (p[1] - a[1])
}

function area([a, b, c, d]: XZ[]) {
  const first = side(a, b, c), second = side(a, c, d)
  assert.ok(first > 0 && second > 0)
  return (first + second) / 2
}

const knee: XZ = [1.25, -4.5]
const diagonal = 0.4 / Math.sqrt(2)
const heel: XZ = [knee[0] + diagonal, knee[1] - diagonal]
const before = area(quad(knee, heel, 0.07, true))
const after = area(quad(knee, heel, 0.07))
assert.ok(Math.abs(after - 0.75 * 0.35) < 1e-12)
assert.ok(after <= 0.7 * before)

// For every edge, the inward distance to BOTH cap centres must be
// at least the full soft radius. Convexity then covers every intermediate
// disk, including the worst case of a bone lying flat on the floor.
function check(a: XZ, b: XZ, radius: number) {
  const q = quad(a, b, radius)
  assert.ok(area(q) <= area(quad(a, b, radius, true)) + 1e-12)
  q.forEach((p, i) => {
    const next = q[(i + 1) % 4]
    const length = Math.hypot(next[0] - p[0], next[1] - p[1])
    for (const cap of [a, b]) assert.ok(side(p, next, cap) / length >= REACH * radius - 1e-12)
  })
}

for (const [, , radius] of [...FEET, ...FALLEN]) {
  for (const length of [0, 0.0005, 0.0011, 0.12, 0.4, 0.6]) {
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16
      const end: XZ = [knee[0] + length * Math.cos(angle), knee[1] + length * Math.sin(angle)]
      check(knee, end, radius)
      check(end, knee, radius)
      if (length < 0.001) assert.deepEqual(quad(knee, end, radius), quad(knee, end, radius, true))
    }
  }
}

console.log('bodycam phone limb shadow bounds passed')
