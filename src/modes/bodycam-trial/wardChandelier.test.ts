import assert from 'node:assert/strict'
import { FOOTPRINT, HALL, RIBS } from './asylum.ts'
import { CEILING_LAMPS, SWING } from './ceilingLamps.ts'
import { chandelierGeometry, followCentreLamp } from './wardChandelier.ts'

const centre = CEILING_LAMPS.find(lamp => lamp.z === -0.3)!
assert.equal(centre.drop, 0.45)
assert.equal(centre.lean, 0)

// Late fixture, changed sibling order, replaced fixture, replaced hall and
// re-entry. The old crown must be gone before the new one is attached.
{
  const fixture = (x: number, z: number, name = 'Ceiling lamp') => ({ name, position: { x, z }, crowns: 0 })
  const hall = () => ({
    name: 'Asylum corridor',
    children: CEILING_LAMPS.map(({ x, z }) => fixture(x, z)).reverse(),
  })
  const a = hall(), b = hall(), fallback = { ...hall(), name: 'Trial corridor' }
  const lamp = a.children.splice(a.children.findIndex(l => l.position.z === centre.z), 1)[0]
  const other = b.children.find(l => l.position.z === centre.z)!
  a.children.push(fixture(0.5, centre.z), fixture(0, centre.z, 'Asylum iron'))
  let mounts = 0, releases = 0
  const sync = followCentreLamp<ReturnType<typeof fixture>>(target => {
    assert.equal(target.position.x, 0)
    assert.equal(target.position.z, centre.z)
    assert.equal(target.name, 'Ceiling lamp')
    assert.equal(mounts++, releases)
    target.crowns++
    return () => {
      assert.equal(target.crowns--, 1)
      releases++
    }
  })
  sync([fallback])
  sync([fallback, a])
  assert.equal(mounts, 0)
  a.children.push(lamp)
  sync([fallback, a])
  a.children.reverse()
  sync([a])
  assert.equal(lamp.crowns, 1)
  assert.equal(mounts, 1)

  const replacement = fixture(0, centre.z)
  a.children[0] = replacement
  sync([a])
  assert.equal(lamp.crowns, 0)
  assert.equal(replacement.crowns, 1)
  sync([b])
  assert.equal(replacement.crowns, 0)
  assert.equal(other.crowns, 1)
  sync([])
  assert.equal(other.crowns, 0)
  sync([b])
  sync([b])
  assert.equal(other.crowns, 1)
  assert.equal(mounts, 4)
  sync([])
  sync([])
  assert.equal(releases, mounts)
  for (const root of [a, b, fallback]) assert.ok(root.children.every(child => !child.crowns))
}

{
  const { position, color, index } = chandelierGeometry()
  assert.equal(position.length, color.length)
  assert.ok(position.every(Number.isFinite))
  assert.ok(color.every(tint => tint > 0 && tint < 1))
  assert.ok(index.length > 0 && index.length % 3 === 0 && index.length / 3 < 5000)
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && 3 * i < position.length))

  // ceilingLamps normalises (sin x, -cos x cos z, sin z), with hypot(x,z)
  // bounded by most. Horizontal length <= most and cos x cos z >= 1 - most²/2.
  // This cone includes every diagonal swing as well as the two axial limits.
  const tilt = Math.atan2(SWING.most, 1 - SWING.most ** 2 / 2)
  let span = 0, reach = 0
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = position.slice(i, i + 3)
    const r = Math.hypot(x, z)
    span = Math.max(span, Math.abs(x))
    reach = Math.max(reach, Math.hypot(r, y))
    assert.ok(-y * Math.cos(tilt) - r * Math.sin(tilt) > 0.01, 'swings into the plaster')
  }
  assert.ok(span > 0.6 && span < 0.7)
  assert.ok(HALL.height - reach > 2.05)
  assert.ok(Math.abs(centre.x) + reach < FOOTPRINT.x)
  assert.ok(RIBS.every(z => Math.abs(z - centre.z) > reach + 0.1))

  // Even the bounding sphere stays above the entrance sightline to the
  // top of the double doors. Use its lowest and furthest extents together.
  const eye = 1.46
  const slope = (2.76 - eye) / (FOOTPRINT.near - HALL.far)
  assert.ok(HALL.height - reach > eye + slope * (FOOTPRINT.near - centre.z + reach))
}
console.log('ward chandelier: ok')
