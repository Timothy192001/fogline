import assert from 'node:assert/strict'
import { FOOTPRINT, HALL, buildAsylum, type Vec } from './asylum.ts'
import { buildWardCoat, coatLifecycle } from './wardCoat.ts'

const { cloth, hook } = buildWardCoat()
const point = (p: number[], i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]
const vertices = Array.from({ length: cloth.position.length / 3 }, (_, i) => point(cloth.position, i))
const hem = vertices.reduce((a, b) => a[1] < b[1] ? a : b)
assert.ok(hem[1] > 0.45 && hem[1] < 0.65)
assert.ok(cloth.index.length + hook.index.length < 3 * 11000)
for (const batch of [cloth, hook]) {
  const { position, color, uv, index } = batch
  assert.equal(position.length, color.length)
  assert.equal(position.length * 2, uv.length * 3)
  assert.ok(index.every(i => i >= 0 && 3 * i < position.length && Number.isInteger(i)))
  for (let i = 0; i < position.length / 3; i++) {
    const [x, y, z] = point(position, i)
    assert.ok(x < -1.72 / 2 && z < HALL.far - 0.9)
    assert.ok(z > -12.90 && z < -11.99 && x >= -HALL.wall && y < HALL.height)
    if (batch === cloth && y <= HALL.dado + 0.025) {
      const trim = y >= HALL.dado - 0.025 ? 0.09 : 0.044
      assert.ok(x > -HALL.wall + trim)
    }
  }
}
assert.ok(hook.position.some((x, i) => i % 3 === 0 && x === -HALL.wall))

// Intersect finite segments with the actual hallway batches, including
// both swung leaves, knobs, casing, bars of the overturned bed and ribs.
const hall = buildAsylum()
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function blocked(from: Vec, to: Vec) {
  const dir = sub(to, from)
  for (const { position: p, index } of hall.values()) {
    for (let i = 0; i < index.length; i += 3) {
      const a = point(p, index[i])
      const ab = sub(point(p, index[i + 1]), a), ac = sub(point(p, index[i + 2]), a)
      const h = cross(dir, ac), det = dot(ab, h)
      if (Math.abs(det) < 1e-10) continue
      const s = sub(from, a), u = dot(s, h) / det
      if (u < 0 || u > 1) continue
      const q = cross(s, ab), v = dot(dir, q) / det
      if (v < 0 || u + v > 1) continue
      const t = dot(ac, q) / det
      if (t > 0 && t < 1) return true
    }
  }
  return false
}
const eye: Vec = [0, 1.46, -6.84], light: Vec = [0.054, 1.25, -7.116]
assert.ok(eye[2] >= FOOTPRINT.far && eye[2] <= FOOTPRINT.near)
const nearest = (target: Vec) => vertices.reduce((a, b) =>
  Math.hypot(...sub(a, target)) < Math.hypot(...sub(b, target)) ? a : b)
const collar = nearest([-1.94, 1.91, -12.42])
const shoulder = nearest([-1.86, 1.68, -12.61])
const cuff = nearest([-2.08, 1.18, -12.17])
assert.ok(Math.abs(Math.hypot(...sub(collar, eye)) - 6) < 0.15)
for (const target of [collar, shoulder, cuff, hem, [-2.20, 0.35, -12.48] as Vec]) {
  for (const from of [eye, light]) {
    assert.ok(!blocked(from, target), `Occluded from ${from} to ${target}`)
  }
}
// At either side the line still passes through the plaster opening but
// the respective door leaf should now hide the collar.
for (const x of [-0.46, 1.49]) {
  const atDoor = x + (collar[0] - x) * (HALL.far - eye[2]) / (collar[2] - eye[2])
  assert.ok(Math.abs(atDoor) < 0.85)
  assert.ok(blocked([x, eye[1], eye[2]], collar))
}

const hallA = { name: 'Asylum corridor', coats: 0 }, hallB = { ...hallA }
const fallback = { name: 'Trial corridor', coats: 0 }
const listeners = new Map<string, () => void>()
const scene = {
  children: [fallback],
  addEventListener(event: string, fn: () => void) { listeners.set(event, fn) },
  removeEventListener(event: string, fn: () => void) {
    assert.equal(listeners.get(event), fn)
    listeners.delete(event)
  },
}
const hooks = coatLifecycle(scene, parent => {
  parent.coats++
  return () => { parent.coats-- }
})
hooks.onInit()
assert.equal(fallback.coats, 0)
scene.children.push(hallA)
listeners.get('childadded')!()
listeners.get('childadded')!()
assert.equal(hallA.coats, 1)
scene.children.pop()
listeners.get('childremoved')!()
assert.equal(hallA.coats, 0)
scene.children.push(hallB)
listeners.get('childadded')!()
assert.equal(hallB.coats, 1)
hooks.dispose()
assert.equal(hallB.coats, 0)
assert.equal(listeners.size, 0)
