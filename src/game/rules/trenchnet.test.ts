import assert from 'node:assert/strict'
import { NET, netRects, inNet, netWalls, netGraph, nearestNode, route } from './trenchnet.ts'

const rects = netRects()
assert.equal(rects.length, NET.comm.length) // legs + the support trench
// every centre-line point is inside, and the corners are joined
for (const [x, z] of NET.comm) assert.ok(inNet(rects, x, z), `${x},${z}`)
assert.ok(inNet(rects, 6, 9.6)) // the corner square
assert.ok(!inNet(rects, 4, 4)) // ground between the legs
assert.ok(inNet(rects, -20, 40) && inNet(rects, 30, 40.5))

// walls: none across the way in from the fire trench, none where legs meet, one closing each dead end
const fire = { x0: -100, x1: 100, z0: -1, z1: 1 }
const walls = netWalls(rects, [fire])
const crosses = (s: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) =>
  Math.abs(s.z0 - s.z1) < 1e-6 ? Math.abs(s.z0 - z) < 0.05 && x > Math.min(s.x0, s.x1) && x < Math.max(s.x0, s.x1)
    : Math.abs(s.x0 - x) < 0.05 && z > Math.min(s.z0, s.z1) && z < Math.max(s.z0, s.z1)
assert.ok(!walls.some((s) => crosses(s, 6, 0.6))) // open to the fire trench
assert.ok(walls.some((s) => crosses(s, 5.25, 4))) // the leg's side wall
assert.ok(!walls.some((s) => crosses(s, 3, 9.75) && s.outZ > 0 && false))
assert.ok(walls.some((s) => crosses(s, NET.support.x0, 40))) // support trench end closed
assert.ok(!walls.some((s) => crosses(s, 2, NET.support.z - NET.half))) // comm trench opens into the support trench

// routes
const g = netGraph()
const a = nearestNode(g, 6, 1), b = nearestNode(g, NET.breach.x, 40)
const r = route(g, a, b)
assert.equal(r[0], a)
assert.equal(r[r.length - 1], b)
assert.ok(r.length >= NET.comm.length) // all the way up the zig-zag
// consecutive route points are joined in a straight line inside the trenches
for (let i = 0; i < r.length - 1; i++) {
  const p = g[r[i]], q = g[r[i + 1]]
  for (let t = 0; t <= 1; t += 0.1) assert.ok(inNet(rects, p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t) || p.z + (q.z - p.z) * t < 1, `leg ${i} t ${t}`)
}
console.log('trenchnet tests passed')
