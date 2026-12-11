import assert from 'node:assert/strict'
import { COMPASS, heading, bearing, relative, stripAt, stripMarks, toMap, distLabel } from './compass.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`)
// facing: yaw 0 looks at the enemy (north); yaw −π/2 looks along +x (east); +π/2 west
near(heading(0), 0); near(heading(-Math.PI / 2), 90); near(heading(Math.PI / 2), 270)
// the view's forward vector (−sin yaw, −cos yaw) points along the heading
for (const yaw of [0.3, -1.2, 2.5]) near(heading(yaw), bearing(0, 0, -Math.sin(yaw), -Math.cos(yaw)))
// bearings: north is −z, east +x, south +z (home, from no-man's-land)
near(bearing(0, 0, 0, -10), 0); near(bearing(0, 0, 10, 0), 90); near(bearing(0, -50, 0, 0), 180); near(bearing(0, 0, -5, 0), 270)
// relative: right is +, left −, wraps round north
near(relative(90, 0), 90); near(relative(350, 10), -20); near(relative(10, 350), 20); near(relative(180, 0), 180)
// the strip: straight ahead in the middle, 90° right at the right edge, behind you off it
near(stripAt(0)!, 0.5); near(stripAt(90)!, 1); near(stripAt(-45)!, 0.25); assert.equal(stripAt(120), null)
// facing north the strip runs W .. N .. E; facing east, N at the left edge and S at the right
const n = stripMarks(0)
assert.deepEqual(n.filter(([, l]) => l).map(([, l]) => l).sort(), ['E', 'N', 'NE', 'NW', 'W'].sort())
near(n.find(([, l]) => l === 'N')![0], 0.5)
const e = stripMarks(90)
near(e.find(([, l]) => l === 'N')![0], 0); near(e.find(([, l]) => l === 'S')![0], 1)
// the map: north up (the enemy's side at the top), west on the left, and in proportion
const M = COMPASS.map
const [ax, ay] = toMap(-50, -100), [bx, by] = toMap(50, 0)
assert.ok(ax < bx && ay < by)
near(toMap(M.x0, M.z0)[0], 0); near(toMap(M.x1, M.z1)[1], M.h)
near((bx - ax) / (by - ay), (M.w / (M.x1 - M.x0)) / (M.h / (M.z1 - M.z0)))
assert.ok(Math.abs(M.w / (M.x1 - M.x0) - M.h / (M.z1 - M.z0)) < 0.05, 'same scale both ways')
assert.equal(distLabel(12.4), '12 m'); assert.equal(distLabel(73), '75 m')
console.log('compass ok')
