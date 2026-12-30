import assert from 'node:assert/strict'
import { outsideFrame } from './corpseSight.ts'

// Camera at the origin looking down -Z, with a 90 degree vertical field.
type Point = [number, number, number]
function frame(aspect: number) {
  const plane = (a: number, b: number, c: number, d = 0) => ({
    distanceToPoint: ([x, y, z]: Point) => (a * x + b * y + c * z + d) / Math.hypot(a, b, c),
  })
  return [
    plane(1, 0, -aspect), plane(-1, 0, -aspect), plane(0, 1, -1), plane(0, -1, -1),
    plane(0, 0, -1, -0.035), plane(0, 0, 1, 100),
  ]
}

for (const aspect of [9 / 16, 1, 16 / 9]) {
  const view = frame(aspect)
  const clear = (...points: Point[]) => outsideFrame(view, points)
  assert.ok(clear([0, 0, 1], [0, 0, 2]))
  assert.ok(clear([0, -1.4, -0.6], [0, -1.3, 0.25]))
  // The death spot is behind the lens, but a boot is still in frame.
  assert.ok(!clear([0, -1.3, 0.25], [0, -1.4, -2]))
  // A wrist just below the frame can still have visible fingers.
  assert.ok(!clear([0, -1.5, -1.4]))
  const edge = aspect * 2
  const left: Point = [-edge - 0.6, 0, -2], right: Point = [edge + 0.6, 0, -2]
  assert.ok(clear(left) && clear(right))
  assert.ok(!clear(left, right))
  assert.ok(!clear([edge, 0, -2]))
}
