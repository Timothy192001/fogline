import assert from 'node:assert/strict'
import { TornSleeve } from './tornSleeve.ts'

const point = (x = 0, y = 0, z = 0) => ({ x, y, z })
type Point = ReturnType<typeof point>
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
function near(a: Point, b: Point, tolerance = 1e-8) {
  assert.ok(distance(a, b) < tolerance, JSON.stringify({ a, b, tolerance }))
}
const outer = point(1)
const elbow = point(0, 1)
const wrist = point(0, 1, 0.26)
const cloth = new TornSleeve()

// The seam follows both endpoints, including wrist-only rotation. An axial
// component in the bone's outer vector must not slide it toward the cuff.
assert.ok(cloth.pose(elbow, wrist, point(1, 0, 0.2), true, false, 0))
near(cloth.seam, point(0.033, 1, 0.26 * 0.34))
assert.ok(cloth.tip.y < cloth.seam.y - 0.045)
cloth.pose(elbow, point(0, 0.74), outer, true, false, 1 / 60)
near(cloth.seam, point(0.033, 1 - 0.26 * 0.34))
assert.ok(distance(cloth.tip, cloth.rest) <= 0.060001)
assert.equal(cloth.pose(elbow, elbow, outer, true, false, 1 / 60), false)
assert.equal(cloth.pose(elbow, wrist, point(0, 0, 1), true, false, 1 / 60), false)
cloth.pose(elbow, wrist, outer, true, false, 1 / 60)
near(cloth.tip, cloth.rest)

function flinch(hz: number) {
  const s = new TornSleeve()
  const trace: Point[] = []
  const step = (x: number, y: number, z: number) => {
    s.pose(point(x, y, z), point(x, y, z + 0.26), outer, true, false, 1 / hz)
    near(s.seam, point(x + 0.033, y, z + 0.26 * 0.34))
    assert.ok(distance(s.tip, s.rest) <= 0.06 + 1e-10)
    assert.ok(s.tip.x > s.seam.x)
    assert.ok(s.tip.z < z + 0.21) // clear of wrist and fingers
  }
  step(0, 1, 0)
  for (let i = 1; i <= hz / 5; i++) step(0, 1, i * 1.6 / hz)
  assert.ok(s.rest.z - s.tip.z > 0.03, 'the strip trails a fast reach')
  // Same 33 ms recoil at either sample rate.
  for (let i = 1; i <= hz / 30; i++) {
    const t = i * 30 / hz
    step(0.11 * t, 1 + 0.07 * t, 0.32 - 0.08 * t)
  }
  assert.ok(distance(s.tip, s.rest) > 0.04)
  for (let i = 1; i <= hz / 2; i++) {
    step(0.11, 1.07, 0.24)
    if (i % (hz / 30) === 0) trace.push({ ...s.tip })
  }
  near(s.tip, s.rest, 0.0001)
  assert.ok(s.tip.y < s.seam.y - 0.045)
  return trace
}

const slow = flinch(30), fast = flinch(60)
slow.forEach((p, i) => near(p, fast[i], 0.005))

// Falling is continuous. Reuse clears both displacement and velocity, even
// if the pool picks exactly the same spot.
cloth.pose(point(0, 0.83), point(0, 0.83, 0.26), outer, false, false, 1 / 60)
assert.ok(distance(cloth.tip, cloth.rest) > 0.02)
cloth.pose(point(0, 0.15), point(0, 0.15, 0.26), point(-1), false, false, 1 / 60)
near(cloth.seam, point(-0.033, 0.15, 0.26 * 0.34))
for (let i = 0; i < 3; i++) {
  cloth.pose(point(0, 0.15), point(0, 0.15, 0.26), point(-1), true, false, 1 / 60)
  near(cloth.tip, cloth.rest)
}

// Reduced motion keeps the crease fixed to the forearm without inertia.
cloth.pose(elbow, wrist, outer, true, true, 1 / 60)
near(cloth.tip, cloth.rest)
const fixed = { ...cloth.tip }
cloth.pose(point(2, 1), point(2, 1, 0.26), outer, false, true, 1 / 60)
near(cloth.tip, point(fixed.x + 2, fixed.y, fixed.z))
