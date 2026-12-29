import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { WARD, followWard, trimReflection } from './wardWarningLamp.ts'

const { lens, glassRadius, glassHalfHeight, cageRadius } = WARD
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)

// Lens hangs entirely below the plaster and clear of the shallower wood.
near(WARD.wallBack, HALL.far - 0.12)
near(WARD.trimBottom, 2.85 - 0.17 / 2)
near(WARD.trimFront, HALL.far + 0.03 + 0.2 / 2)
near(lens.x, 0)
assert.ok(lens.y + glassHalfHeight < 2.76)
assert.ok(lens.y - glassHalfHeight > 2.5)
assert.ok(lens.z + cageRadius < WARD.wallBack)
assert.ok(glassRadius < cageRadius - 0.003)

// Both leaves reach above the lens. Check the nearest point on each swung
// leaf in plan, including the thickness of the stiles and guard wire.
for (const side of [-1, 1]) {
  const swing = side < 0 ? 1.72 : 0.85
  const dx = -side * Math.cos(swing), dz = -Math.sin(swing)
  const x = lens.x - side * 0.855, z = lens.z - (HALL.far - 0.05)
  const along = Math.max(0, Math.min(0.85, x * dx + z * dz))
  const gap = Math.hypot(x - dx * along, z - dz * along) - 0.045 / 2 - cageRadius - 0.003
  assert.ok(gap > 0.15)
}

// At the two reachable side corners, even the inner edge of the glass
// projects outside the aperture at the front of the jamb. From centre it
// projects below the lintel over the full length of the approach.
for (const edge of [-1, 1]) {
  const z = lens.z + edge * glassRadius
  const t = (FOOTPRINT.far - (HALL.far + 0.08)) / (FOOTPRINT.far - z)
  const projected = FOOTPRINT.x * (1 - t) - glassRadius * t
  assert.ok(projected > 0.855)
  for (const eyeZ of [FOOTPRINT.near, FOOTPRINT.far]) {
    const u = (eyeZ - WARD.wallBack) / (eyeZ - z)
    assert.ok(1.46 + u * (lens.y + glassHalfHeight - 1.46) < 2.76)
  }
}

// Test the actual reflection mesh, including the darkest ends and the fall
// up the fascia. Every triangle belongs to one of the three trim planes.
{
  const { position, color, index } = trimReflection()
  assert.equal(position.length, color.length)
  const peaks = new Map<number, number>()
  const planes: number[] = []
  let last = Infinity
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = position.slice(i, i + 3)
    const [r, g, b] = color.slice(i, i + 3)
    assert.ok(Math.abs(x) < 0.855 && y >= 2.765 && y < 2.9 && z >= HALL.far && z <= WARD.trimFront)
    const h = y - WARD.trimBottom, d = WARD.trimFront - z
    const onBevel = Math.abs(h + d - WARD.bevel) < 1e-8
    planes.push((h === 0 ? 1 : 0) | (onBevel ? 2 : 0) | (d === 0 ? 4 : 0))
    assert.ok(r >= 0 && r < 0.1 && g <= b && b <= r * 0.05)
    peaks.set(x, Math.max(peaks.get(x) ?? 0, r))
    if (x === 0 && d === 0) {
      assert.ok(r < last)
      last = r
    }
  }
  near(last, 0)
  assert.ok(index.length > 0)
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.slice(i, i + 3)
    assert.ok(planes[a] & planes[b] & planes[c])
  }
  last = Infinity
  for (const [x, peak] of peaks) {
    if (x < 0) continue
    near(peak, peaks.get(-x)!)
    assert.ok(peak < last)
    last = peak
  }
  near(last, 0)
  assert.ok(peaks.get(0)! > 0.04)
}

// A late arrival, direct replacements with identical names, then a gap
// and re-entry. An unchanged frame must never remount or double-dispose.
{
  const hall = (name = 'Asylum corridor') => ({ name, parts: new Set<string>() })
  const fallback = hall('Trial corridor'), a = hall(), b = hall()
  let mounts = 0, releases = 0
  const sync = followWard<ReturnType<typeof hall>>(root => {
    assert.equal(a.parts.size + b.parts.size + fallback.parts.size, 0)
    mounts++
    root.parts.add('fixture').add('tint')
    return () => {
      releases++
      assert.ok(root.parts.delete('fixture'))
      assert.ok(root.parts.delete('tint'))
    }
  })
  sync([fallback])
  assert.equal(mounts, 0)
  for (const next of [a, b, a, b]) {
    sync([fallback, next])
    sync([next])
    assert.equal(next.parts.size, 2)
  }
  sync([fallback])
  sync([])
  assert.equal(mounts, 4)
  assert.equal(releases, 4)
  sync([a])
  sync([])
  assert.equal(releases, 5)
  assert.equal(a.parts.size + b.parts.size, 0)
}
