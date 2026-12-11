import assert from 'node:assert/strict'
import { RUIN, inRuin, ruinFlat, ruinWalls, segBox, nearestBreach, aroundRuin, skirtRuin, keepInRuin, doorOut, doorIn, ruinWaypoint, offInnerWalls } from './ruin.ts'

const boxes = ruinWalls().map((s) => segBox(s, RUIN.wallTop))
const inBox = (x: number, z: number, pad = 0) => boxes.some((b) => x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad)

// every slot is inside the walls and clear of them
for (const [k, [x, z]] of Object.entries(RUIN.slots)) {
  assert.ok(inRuin(x, z), k)
  assert.ok(!inBox(x, z), `${k} in a wall`)
}
// the door is open, and the way in from it is clear; the walls are whole elsewhere along the front
assert.ok(!inBox(RUIN.door.x, RUIN.z1))
assert.ok(inBox(RUIN.door.x - RUIN.door.w, RUIN.z1))
assert.ok(inRuin(...doorIn()) && !inRuin(...doorOut()))
// the inside doorways are open
for (const w of RUIN.inner) assert.ok(!inBox(w.x, (w.gap[0] + w.gap[1]) / 2))
// the door faces the wire lane
assert.ok(Math.abs(RUIN.door.x - RUIN.lane) < 4)
// breaches: outside point out, inside point in, neither in a wall, and each crosses one wall
for (const b of RUIN.breaches) {
  assert.ok(!inRuin(b.out[0], b.out[1]) && inRuin(b.in[0], b.in[1]))
  assert.ok(!inBox(b.out[0], b.out[1]) && !inBox(b.in[0], b.in[1]))
  assert.ok(Math.hypot(b.out[0] - b.in[0], b.out[1] - b.in[1]) < 3.5)
}
assert.equal(nearestBreach(-50, -62), RUIN.breaches[0])
assert.equal(nearestBreach(-10, -59), RUIN.breaches[3])
// spawns all round, out of the walls, and not right up at the trench
const angs = new Set<number>()
for (let a = 0; a < 1; a += 0.05) for (const r of [0, 0.5, 1]) {
  const [x, z] = aroundRuin(a, r)
  assert.ok(!inRuin(x, z, 2), `${x},${z}`)
  assert.ok(z <= -30)
  angs.add(Math.sign(x + 31) * 2 + Math.sign(z + 60.5))
}
assert.ok(angs.size >= 4) // every side
// floor levelling
assert.equal(ruinFlat(-31, -60), 1)
assert.equal(ruinFlat(-31, -40), 0)
assert.ok(ruinFlat(-31, RUIN.z1 + 1.5) > 0 && ruinFlat(-31, RUIN.z1 + 1.5) < 1)
// passers-by are pushed out and steered round
{ const [x, z] = skirtRuin(-30, -56); assert.ok(!inRuin(x, z)) }
{ const [, , s] = skirtRuin(-40, -70); assert.ok(s < 0) }
{ const [, , s] = skirtRuin(-22, -70); assert.ok(s > 0) }
{ const [, , s] = skirtRuin(-60, -70); assert.equal(s, 0) }
// those inside stay in, except through the door
{ const [x, z] = keepInRuin(-50, -50); assert.ok(inRuin(x, z)) }
{ const [, z] = keepInRuin(RUIN.door.x, RUIN.z1 + 0.5); assert.ok(z > RUIN.z1) }
console.log('ruin ok')
// inside, they go round by the doorways
{
  const w = RUIN.inner[0], mid = (w.gap[0] + w.gap[1]) / 2
  assert.deepEqual(ruinWaypoint(-38, -64, -31, -64), [w.x - 0.7, mid]) // to this side of the doorway first
  assert.deepEqual(ruinWaypoint(w.x - 0.6, mid, -31, -64), [w.x + 1.0, mid]) // then through
  assert.deepEqual(ruinWaypoint(-31, -64, -30, -58), [-30, -58]) // same room: straight there
  // walk a zombie step by step: it gets there without crossing a wall outside a doorway
  let x = -40, z = -64
  for (let i = 0; i < 400 && Math.hypot(x + 22, z + 62) > 0.3; i++) {
    const [wx, wz] = ruinWaypoint(x, z, -22, -62)
    const d = Math.hypot(wx - x, wz - z) || 1
    const nx = x + (wx - x) / d * 0.1, nz = z + (wz - z) / d * 0.1
    for (const iw of RUIN.inner) if (Math.sign(x - iw.x) !== Math.sign(nx - iw.x)) assert.ok(nz > iw.gap[0] && nz < iw.gap[1], `through the wall at ${nz}`)
    x = nx; z = nz
  }
  assert.ok(Math.hypot(x + 22, z + 62) <= 0.3)
  assert.deepEqual(offInnerWalls(w.x + 0.1, -64), [w.x + RUIN.wallT / 2 + 0.35, -64])
  assert.deepEqual(offInnerWalls(w.x + 0.1, mid), [w.x + 0.1, mid])
}
console.log('ruin paths ok')
