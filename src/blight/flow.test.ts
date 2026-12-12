// Realism Stage 6: the flow field leads round walls, through gaps, and never through a house.
import assert from 'node:assert/strict'
import { FlowField } from './flow.ts'
import { slide, type Walkable } from '../engine/collide.ts'

// a flat field with a long wall across it (z = 0, from x = -30 to 30) with a 3 m gap at x = 20
const walk: Walkable = {
  ground: () => 0,
  boxes: [
    { minX: -30, maxX: 18.5, minZ: -0.5, maxZ: 0.5, top: 3 },
    { minX: 21.5, maxX: 30, minZ: -0.5, maxZ: 0.5, top: 3 },
    { minX: -6, maxX: 6, minZ: 8, maxZ: 14, top: 5 }, // a house
  ],
  ladders: [],
  minX: -60, maxX: 60, minZ: -60, maxZ: 60,
}

const f = new FlowField(walk)
f.update(0, 20, 1) // the player beyond the house, on the far side of the wall
assert.equal(f.builds, 1)

// walk a body from (0, -10) by the field: it must reach the player without entering a box
let x = 0, z = -10
const out = { x: 0, z: 0 }
let steps = 0, viaGap = false
const inBox = (x: number, z: number) => walk.boxes.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)
while (steps++ < 2000) {
  if (!f.dir(x, z, out)) break
  ;[x, z] = slide(walk, x, z, out.x * 0.1, out.z * 0.1, 0, 0.3) // as the game moves the dead
  assert.ok(!inBox(x, z), `walked into a box at ${x.toFixed(2)}, ${z.toFixed(2)}`)
  if (Math.abs(z) < 0.6 && x > 18 && x < 22) viaGap = true
}
assert.ok(viaGap, 'went through the gap in the wall')
assert.ok(Math.hypot(x, z - 20) < 1.6, `reached the player (ended at ${x.toFixed(1)}, ${z.toFixed(1)})`)
// the walking distance counts the detour (straight line is 30 m)
assert.ok(f.distAt(0, -10) > 40, 'distance goes round the wall')

// no rebuild while the player stays in the same square; a rebuild when they move on
f.update(0.3, 20.2, 1)
assert.equal(f.builds, 1)
f.update(5, 20, 1)
assert.equal(f.builds, 2)

// outside the field: no direction (the caller steers straight)
assert.equal(f.dir(59, -59, out), false)

// a steep drop is not walked down: ground with a 2 m step at x > 10
const cliff: Walkable = { ground: (x) => (x > 10 ? -2 : 0), boxes: [], ladders: [], minX: -40, maxX: 40, minZ: -40, maxZ: 40 }
const g = new FlowField(cliff)
g.update(20, 0, 1)
assert.equal(Number.isFinite(g.distAt(0, 0)), false, 'cannot step down a 2 m bank')
console.log('flow field ok')
