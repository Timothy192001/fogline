import assert from 'node:assert/strict'
import { DOORS, FOOTPRINT, HALL } from './asylum.ts'
import { buildWardGenerator, wardAttachment } from './wardGenerator.ts'

// Check the actual baked vertices, including bends, feet and control protrusions.
const batches = buildWardGenerator()
const door = DOORS.find(d => d.side === -1 && !d.ajar && d.at > -2.35)!
const jamb = door.at - door.width / 2 - 0.11
const rib = -2.35 + 0.27 / 2
const contacts = new Map<string, number>()
let top = 0, triangles = 0
for (const [name, data] of Object.entries(batches)) {
  const { position, normal, color, local, index } = data
  assert.ok(position.length > 0 && index.length % 3 === 0)
  for (const values of [normal, color, local]) {
    assert.equal(values.length, position.length)
    assert.ok(values.every(Number.isFinite))
  }
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && 3 * i < position.length))
  triangles += index.length / 3
  for (let i = 0; i < position.length; i += 3) {
    const x = position[i], y = position[i + 1], z = position[i + 2]
    assert.ok(x > -HALL.wall + 0.056 && x < -FOOTPRINT.x, name + ' crosses baseboard or walking lane')
    assert.ok(z > rib && z < jamb, name + ' overlaps rib or door trim')
    assert.ok(y >= 0, name + ' below floor')
    top = Math.max(top, y)
    if (y === 0) {
      assert.equal(normal[i + 1], -1)
      const corner = [x < -1.94 ? 'back' : 'front', z < -1.41 ? 'far' : 'near'].join(',')
      contacts.set(corner, (contacts.get(corner) ?? 0) + 1)
    }
  }
}
assert.ok(top > 0.48 && top < 0.62)
assert.ok(triangles < 6500)
assert.ok(Object.keys(batches).length <= 3)
// A four-corner flat patch per rubber foot, on both rails at both ends.
assert.deepEqual(contacts, new Map([['back,near', 4], ['back,far', 4], ['front,near', 4], ['front,far', 4]]))

// The pilot is just one small lens on the aisle face.
const pilot = batches.lens.position
for (let i = 0; i < pilot.length; i += 3) {
  assert.ok(Math.hypot(pilot[i] + 1.738, pilot[i + 1] - 0.328, pilot[i + 2] + 1.318) < 0.012)
}

// Same names, different identities. Include fallback, unrelated scene changes,
// direct replacement, reuse of an old hall and repeated cleanup.
{
  const fallback = { name: 'Trial corridor', props: 0 }
  const a = { name: 'Asylum corridor', props: 0 }
  const b = { ...a }
  let mounts = 0, removals = 0
  const sync = wardAttachment<typeof a>(hall => {
    mounts++
    hall.props++
    return () => { removals++; hall.props-- }
  })
  sync([fallback])
  assert.equal(mounts, 0)
  sync([fallback, a])
  sync([a])
  sync([a, b])
  assert.deepEqual([a.props, b.props, mounts], [1, 0, 1])
  sync([b])
  assert.deepEqual([a.props, b.props, removals], [0, 1, 1])
  sync([fallback])
  assert.equal(b.props, 0)
  sync([a])
  assert.equal(a.props, 1)
  sync([])
  sync([])
  assert.deepEqual([fallback.props, a.props, b.props, mounts, removals], [0, 0, 0, 3, 3])
}
console.log(`ward generator: ok, ${triangles} triangles`)
