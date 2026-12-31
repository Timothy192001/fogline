import assert from 'node:assert/strict'
import { BAYS, EXITS, EXIT_HALF, PORTS, RAMP_TOP, SHELTERS, holeRelief, shellHoles } from './line.ts'
import {
  DUCKBOARDS, MOUTH, START, STEPS, TREADS, TRENCH, WALKWAY, WALLS, clearance, fits, floorAt, inTrench, move, standingHeight,
} from './layout.ts'
import { LANES } from './assault.ts'
import { POSTS } from './battlefield.ts'

// Walk straight at the wearer's own pace, sliding nowhere: every leg must arrive.
function walk(x: number, z: number, tx: number, tz: number) {
  const steps = Math.ceil(Math.hypot(tx - x, tz - z) * 24)
  for (let i = steps; i > 0; i--) {
    const p = move(x, z, x + (tx - x) / i, z + (tz - z) / i)
    assert.ok(fits(p.x, p.z), 'walkable throughout')
    x = p.x
    z = p.z
  }
  assert.ok(Math.hypot(x - tx, z - tz) < 1e-6, `blocked at ${x.toFixed(2)},${z.toFixed(2)} on the way to ${tx},${tz}`)
}

// The whole line, bay by bay, round every traverse by its rear passage.
assert.equal(BAYS.length, 7)
assert.ok(-Math.min(...WALKWAY.map(r => r.z0)) > 100, 'more than a hundred metres of trench')
walk(START.x, START.z, START.x, -7.1)
for (const [i, z] of BAYS.entries()) {
  assert.equal(floorAt(0.21, z), TRENCH.floor)
  if (i === BAYS.length - 1) { walk(0.21, z + 3, 0.21, z - 7.5); break }
  walk(0.21, z + 3, 0.21, z - 7.1)
  assert.ok(!inTrench(0.21, z - 10), 'a solid traverse')
  walk(0.21, z - 7.1, 1.9, z - 7.1)
  walk(1.9, z - 7.1, 1.9, z - 12.9)
  walk(1.9, z - 12.9, 0.21, z - 12.9)
}
assert.ok(clearance(0.21, -40, 0, 1, 20) < 12, 'each bay ends at its traverse')

// Dugouts: through the door into a roofed room, solid beyond.
for (const z of SHELTERS) {
  walk(0.21, z, 4.4, z)
  assert.ok(clearance(0.3, z, 1, 0, 5) > 4)
  assert.ok(!fits(5, z))
  assert.ok(BAYS.some(b => z < b + 2.2 && z > b - 6.2), 'the door is in a bay wall, clear of the traverse')
  assert.ok(z < -25, 'never in the bays a captured trench is entered by')
}

// Sap ramps climb to the lip on duckboards and stop at the crest.
for (const z of EXITS) {
  walk(0.21, z, RAMP_TOP + 0.3, z)
  assert.ok(Math.abs(standingHeight(RAMP_TOP + 0.3, z) - TRENCH.ground * (RAMP_TOP + 1.25) / (RAMP_TOP + 0.95)) < 1e-9)
  assert.equal(move(RAMP_TOP + 0.3, z, RAMP_TOP - 1, z).x, RAMP_TOP + 0.3, 'the crest stops the wearer')
  assert.ok(!STEPS.some(s => z > s.z0 && z < s.z1), 'the step is cut for the ramp')
  for (const lane of LANES) assert.ok(Math.abs(lane - z) > EXIT_HALF + 0.3, 'not under a ladder')
}
assert.equal(standingHeight(0.21, -3), 0)
for (const post of POSTS) assert.ok(!EXITS.some(z => Math.abs(post - z) < EXIT_HALF + 0.3), 'the section posts keep their step')

// Firing gaps: treads up the step, solid to the feet, never in the jumping-off bays.
assert.equal(TREADS.length, PORTS.length)
for (const r of TREADS) {
  const z = (r.z0 + r.z1) / 2
  assert.ok(z < -25)
  assert.ok(!fits(r.x1 - 0.05, z), 'the treads are not floor')
  assert.ok(fits(0.21, z), 'but the lane beside them is')
  assert.ok(floorAt(r.x1 - 0.05, z) > 0 && floorAt(r.x0 + 0.05, z) > floorAt(r.x1 - 0.05, z), 'they climb toward the step')
}
for (const d of DUCKBOARDS) assert.ok(inTrench((d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2))
assert.ok(MOUTH.every(m => m.x0 > -3.6), 'the cut stays inside the level apron')
assert.ok(WALLS.filter(w => w.kind === 'crest').length === EXITS.length)

// Older shell holes: dished, rimmed, deterministic and apart.
const holes = shellHoles(7, -22.5, -5.8, -112, -27, 70)
assert.deepEqual(holes, shellHoles(7, -22.5, -5.8, -112, -27, 70))
assert.ok(holes.length > 20)
for (const h of holes) {
  assert.ok(h.x - h.r >= -22.5 && h.x + h.r <= -5.8 && h.z + h.r <= -27)
  assert.ok(holeRelief(holes, h.x, h.z) < -0.3)
  assert.ok(holeRelief(holes, h.x, h.z) < holeRelief(holes, h.x + h.r, h.z))
}
assert.equal(holeRelief(holes, -12, 0), 0, 'nothing beside the bays the assault crosses')
console.log('bodycam trench warfare line tests passed')
