import assert from 'node:assert/strict'
import { GRIP, RELOAD, WEAPON } from '../../weaponAnim.ts'
import { wristClearance } from './clearance.ts'
import {
  baseDepth, bore, deck, front, layout, mm, rear, seatDepth, section, sightHeight, slideWidth, stations,
} from './profile.ts'

// Sampled wrist depths on the 390 × 844 dry-reload return stroke.
for (const [progress, depth] of [[0.74, 0.076], [0.76, 0.065], [0.78, 0.077]]) {
  const near = 0.035
  const shift = wristClearance(progress, true, depth, near)
  assert.ok(depth + shift - 0.047 > near, 'cuff clears the camera')
  assert.equal(wristClearance(progress, false, depth, near), 0, 'tactical reload')
  assert.equal(wristClearance(progress, true, 0.12, near), 0, 'already clear')
}
for (const progress of [0, RELOAD.seat, RELOAD.grab, RELOAD.rack, RELOAD.regrip, 1]) {
  assert.equal(wristClearance(progress, true, 0.06, 0.035), 0, 'keep contact poses')
}

for (const fallback of [false, true]) {
  const spec = layout(fallback)
  const rows = stations(spec.port)
  const rings = rows.map(section)
  assert.equal(rows[0].z, front)
  assert.equal(rows.at(-1)?.z, rear)
  assert.ok(Math.abs((rear - front) * mm - 0.19) < 0.004)
  assert.equal(bore + spec.offsetY, fallback ? 19 : 36)
  assert.ok(spec.muzzle < front)
  assert.equal(spec.port, fallback ? -52 : -24)
  const portStart = rows.findIndex(row => row.z === spec.port - 17)
  assert.ok(portStart > 0)
  assert.equal(rows[portStart + 1].z, spec.port + 17, 'unbroken opening across the barrel hood')
  const mouth = rings[portStart]
  assert.ok(Math.abs((mouth[3][0] - mouth[12][0]) * mm - 0.03) < 0.003, 'full-width slide at port')
  assert.equal(mouth[8][1], deck)
  assert.ok(mouth[3][1] < bore, 'side cut exposes hood')
  for (const i of [portStart, portStart + 1]) {
    assert.ok(rings[i].every(p => p[2] === rows[i].z), 'square port wall')
  }
  let grooves = 0
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i]
    assert.ok(a.z < b.z, 'section order')
    // Check the actual slanted cuts at every height, including where
    // serrations meet the straight sections under the sights.
    const ring = rings[i]
    assert.ok(ring.every((p, j) => p[2] > rings[i - 1][j][2]), 'no folded facets')
    assert.ok(ring.every(p => Math.abs(p[0]) <= slideWidth / 2))
    if (!a.inset && b.inset) {
      grooves++
      assert.ok(ring[3][0] < rings[i - 1][3][0] && ring[12][0] > rings[i - 1][12][0], 'both faces cut')
      assert.equal(ring[7][1], deck, 'cuts leave the top intact')
      assert.ok(b.z < spec.port - 19 || a.z > spec.port + 19, 'raked grooves clear the opening')
    }
  }
  assert.equal(grooves, 14)
  const depth = baseDepth + spec.feed
  const height = deck + sightHeight - spec.seatY + depth * Math.cos(spec.rake) + 21 * Math.sin(spec.rake)
  assert.ok(Math.abs(height * mm - 0.135) < 0.011, 'including sights and toe')
  assert.ok(baseDepth > seatDepth)
  if (!fallback) {
    assert.equal(spec.rake, GRIP.angle)
    assert.equal(spec.muzzle * mm, -0.161)
    assert.ok(front + WEAPON.slideTravel / mm < spec.port - 17)
  }
}
