import assert from 'node:assert/strict'
import {
  DUCKBOARDS, MOUTH, START, STEPS, TRENCH, WALKWAY, WALLS, clearance, fits, floorAt, groundCells, inTrench, inside,
  move, onFloor, stepAhead, wallFace,
} from './layout.ts'

const near = (a: number, b: number, e = 1e-9) => Math.abs(a - b) <= e

// The outline is closed: each wall starts where the last one ended.
WALLS.forEach((w, i) => {
  const next = WALLS[(i + 1) % WALLS.length]
  assert.ok(near(w.x1, next.x0) && near(w.z1, next.z0), `wall ${i} meets wall ${i + 1}`)
  assert.ok(near(Math.hypot(w.nx, w.nz), 1), `wall ${i} has a unit normal`)
  // Normals point into the open trench, and the far side of each wall is earth.
  const mx = (w.x0 + w.x1) / 2, mz = (w.z0 + w.z1) / 2
  assert.ok(inTrench(mx + w.nx * 0.05, mz + w.nz * 0.05), `wall ${i} faces into the trench`)
  assert.ok(!inTrench(mx - w.nx * 0.05, mz - w.nz * 0.05), `wall ${i} has earth behind it`)
  // The normal is square to the wall.
  assert.ok(near((w.x1 - w.x0) * w.nx + (w.z1 - w.z0) * w.nz, 0))
})
// Mitred tops: neighbours share their top corner, and lean back by the batter.
WALLS.forEach((_, i) => {
  const a = wallFace(i), b = wallFace((i + 1) % WALLS.length)
  assert.ok(near(a.top[1][0], b.top[0][0]) && near(a.top[1][1], b.top[0][1]), `top corner ${i}`)
  const w = WALLS[i]
  const mid = [(a.top[0][0] + a.top[1][0]) / 2, (a.top[0][1] + a.top[1][1]) / 2]
  const lean = (mid[0] - (w.x0 + w.x1) / 2) * w.nx + (mid[1] - (w.z0 + w.z1) / 2) * w.nz
  assert.ok(near(lean, -TRENCH.batter), `wall ${i} leans back`)
})

// Duckboards and fire steps sit inside the trench.
for (const r of [...DUCKBOARDS, ...STEPS]) {
  for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z1], [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]]) assert.ok(inTrench(x, z))
}

// Start: standing room, on the boards, looking down bay 1.
assert.ok(fits(START.x, START.z))
assert.equal(floorAt(START.x, START.z), TRENCH.floor)
assert.ok(clearance(START.x, START.z, 0, -1, 20) > 10, 'a long look down the bay')

// Walls stop the chest and let it slide along.
let wall = move(START.x, START.z, START.x, START.z)
for (let i = 0; i < 100; i++) wall = move(wall.x, wall.z, wall.x - 0.03, wall.z)
assert.ok(wall.blockedX && !wall.blockedZ)
assert.ok(wall.x > STEPS[0].x1 && wall.x < STEPS[0].x1 + TRENCH.radius + 0.031, 'stops at the fire step')
assert.equal(move(START.x, START.z, -2, START.z).x, START.x, 'a step into the wall goes nowhere')
const slide = move(START.x, START.z, START.x + 2, START.z - 0.1)
assert.ok(slide.blockedX && !slide.blockedZ && near(slide.z, START.z - 0.1), 'slides along the parados')
assert.ok(fits(slide.x, slide.z))
assert.ok(!fits(-0.7, 0), 'the fire step is not floor')
assert.ok(onFloor(0.2, -10) === false && onFloor(1.9, -10), 'the traverse is solid, the passage behind it open')

// The whole trench can be walked from the start to the far end of bay 2.
{
  let x: number = START.x, z: number = START.z
  const route = [[START.x, -7.1], [1.9, -7.1], [1.9, -12.9], [0.21, -12.9], [0.21, -23.5]]
  for (const [tx, tz] of route) {
    for (let i = 0; i < 400 && Math.hypot(tx - x, tz - z) > 0.02; i++) {
      const d = Math.hypot(tx - x, tz - z), k = Math.min(1, 0.05 / d)
      const to = move(x, z, x + (tx - x) * k, z + (tz - z) * k)
      x = to.x; z = to.z
    }
    assert.ok(Math.hypot(tx - x, tz - z) <= 0.02, `reached ${tx}, ${tz}`)
  }
}

// Open trench ahead: up to the traverse, none into a wall, capped.
assert.ok(near(clearance(0.2, -6, 0, -1), 1.5))
assert.ok(clearance(0.2, -7.5, 0, -1) < 0.55)
assert.equal(clearance(0.2, 0, 1, 0, 3) < 0.8, true)
assert.equal(clearance(0, 0, 0, 0), 1.5)

// Fire steps: clearance walks over them, stepAhead stops at their near edge.
assert.ok(STEPS.some(r => r.z0 < 2.6 && r.z1 > 2.6), 'a fire step beside the start')
assert.ok(stepAhead(-0.06, 2.6, -1, 0) < 0.4, 'pressed against the fire step, the step is close ahead')
assert.equal(stepAhead(0.21, 2.6, 0, -1), 1.5, 'looking down the bay meets no step')
assert.equal(stepAhead(-0.6, 2.6, -1, 0), 1.5, 'standing on the step itself')

// Floor heights for brass: boards, mud, step, and the ground up top.
assert.equal(floorAt(0.2, -3), TRENCH.floor)
assert.equal(floorAt(0.75, -3), TRENCH.mud)
assert.equal(floorAt(-0.8, -3), TRENCH.stepHeight)
assert.equal(floorAt(-5, -3), TRENCH.ground)

// The ground cells cover everything round the mouth and nothing inside it.
const cells = groundCells(10)
for (const c of cells) {
  for (const m of MOUTH) {
    const overlap = Math.min(c.x1, m.x1) - Math.max(c.x0, m.x0) > 1e-9 && Math.min(c.z1, m.z1) - Math.max(c.z0, m.z0) > 1e-9
    assert.ok(!overlap, 'no ground over the trench')
  }
}
for (const [x, z] of [[-1.2, 0], [1.5, 0], [3.2, -10], [0.5, -10], [0, 5], [0, -25], [-8, -30]]) {
  assert.ok(cells.some(c => inside(c, x, z)), `ground at ${x}, ${z}`)
}
for (const r of WALKWAY) assert.ok(!cells.some(c => inside(c, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)))

console.log('bodycam trench warfare layout tests passed')
