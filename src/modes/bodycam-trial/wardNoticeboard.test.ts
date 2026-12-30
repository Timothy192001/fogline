import assert from 'node:assert/strict'
import { DOORS, HALL, RIBS } from './asylum.ts'
import { hallSolids } from './hallSolids.ts'
import { wardAttachment } from './wardGenerator.ts'
import { BOARD, FORMS, buildWardNoticeboard, paperPoint } from './wardNoticeboard.ts'

const batch = buildWardNoticeboard()
assert.deepEqual(buildWardNoticeboard(), batch)
const { position, uv, color, index } = batch
const count = position.length / 3
assert.equal(uv.length, count * 2)
assert.equal(color.length, position.length)
assert.ok(uv.every(t => t >= 0 && t <= 1))
assert.ok(index.every(v => Number.isInteger(v) && v >= 0 && v < count))
assert.equal(index.length % 3, 0)
assert.ok(index.length / 3 < 2000)

// Measure the finished batch, including both the outer moulding and the curl.
const door = DOORS.find(d => d.side === -1 && !d.ajar && d.at > -1)!
const trim = door.at + (door.width + 0.3) / 2 // lintel overhangs the uprights
const rib = Math.min(...RIBS.filter(z => z > trim)) - 0.1
const radiator = hallSolids().find(s => s.x1 < 0 && s.z0 > trim && s.z1 < rib && s.y1 < HALL.dado)!
let near = -Infinity, far = Infinity, bottom = Infinity, top = -Infinity
for (let i = 0; i < position.length; i += 3) {
  const x = position[i], y = position[i + 1], z = position[i + 2]
  assert.ok(x >= -HALL.wall && x < -HALL.wall + 0.08)
  assert.ok(y > HALL.dado + 0.045 / 2 && y < HALL.height)
  assert.ok(z > trim && z < rib)
  near = Math.max(near, z)
  far = Math.min(far, z)
  bottom = Math.min(bottom, y)
  top = Math.max(top, y)
}
assert.ok(Math.abs((near + far) / 2 - 1.25) < 0.01)
assert.ok(far < radiator.z0 + 0.05 && near > radiator.z1 && bottom > radiator.y1)
assert.ok(top > 1.9 && bottom < 1.3)

// The three different silhouettes fit inside the reveal. Keep more than half
// the dark bed exposed even before accounting for overlaps.
assert.equal(FORMS.length, 3)
assert.equal(new Set(FORMS.map(f => f.angle)).size, 3)
assert.equal(FORMS.filter(f => f.curl).length, 1)
let area = 0
FORMS.forEach((form, i) => {
  area += form.width * form.height
  assert.ok(form.pins.length && form.pins.every(u => u > 0.05 && u < 0.95))
  for (const u of [0, 1]) for (const v of [0, 1]) {
    const [x, y, depth] = paperPoint(i, u, v)
    assert.ok(x > BOARD.rim && x < BOARD.width - BOARD.rim)
    assert.ok(y > BOARD.rim && y < BOARD.height - BOARD.rim)
    assert.ok(depth > BOARD.bed)
    const lifted = form.curl && u === 1 && v === 1
    assert.ok(lifted ? depth > BOARD.bed + 35 : depth < BOARD.bed + 15)
  }
})
assert.ok(area < 0.5 * (BOARD.width - 2 * BOARD.rim) * (BOARD.height - 2 * BOARD.rim))

// A missing or still compiling ward must not even allocate the prop.
const mounted: object[] = [], removed: object[] = []
const sync = wardAttachment(hall => {
  mounted.push(hall)
  return () => { removed.push(hall) }
})
const plain = { name: 'Trial corridor' }
const a = { name: 'Asylum corridor' }, b = { ...a }
sync([])
sync([plain])
assert.equal(mounted.length, 0)
sync([plain, a])
sync([a])
assert.equal(mounted.length, 1)
sync([b])
assert.equal(removed[0], a)
assert.equal(mounted[1], b)
sync([plain])
sync([])
assert.equal(removed[1], b)
assert.equal(removed.length, 2)
console.log('ward noticeboard: ok,', index.length / 3, 'triangles')
