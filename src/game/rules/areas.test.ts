import assert from 'node:assert/strict'
import { visibleAreas, areaAt, boxDist, type AreaDef } from './areas.ts'

const defs: AreaDef[] = [
  { id: 'fire', box: { x0: -100, x1: 100, z0: -3, z1: 3 } },
  { id: 'support', box: { x0: -30, x1: 30, z0: 38, z1: 44 } },
  { id: 'hq', box: { x0: 5, x1: 15, z0: 46, z1: 54 }, enclosed: true, door: 4 },
  { id: 'cellar', box: { x0: -40, x1: -36, z0: -60, z1: -56 }, enclosed: true, seenFrom: ['ruin'] },
  { id: 'ruin', box: { x0: -50, x1: -25, z0: -70, z1: -45 } },
]
assert.equal(areaAt(defs, 0, 0), 'fire')
assert.equal(areaAt(defs, -38, -58), 'cellar', 'the room wins over the ruin around it')
assert.equal(areaAt(defs, 0, 20), null)
assert.equal(boxDist(defs[0].box, 0, 0), 0)
assert.equal(boxDist(defs[0].box, 0, 7), 4)
// in the fire trench: the dugout is hidden, the ruin and support line drawn
let v = visibleAreas(defs, 0, 0)
assert.ok(v.has('fire') && v.has('support') && v.has('ruin'))
assert.ok(!v.has('hq') && !v.has('cellar'))
// at the HQ door
v = visibleAreas(defs, 10, 43)
assert.ok(v.has('hq'))
// inside the HQ
v = visibleAreas(defs, 10, 50)
assert.ok(v.has('hq'))
// in the ruin: the cellar is seen from there
v = visibleAreas(defs, -30, -50)
assert.ok(v.has('cellar'))
// far away open areas are culled
assert.ok(!visibleAreas([{ id: 'far', box: { x0: 500, x1: 510, z0: 0, z1: 5 } }], 0, 0).has('far'))
console.log('areas tests passed')
