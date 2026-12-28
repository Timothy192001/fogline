import assert from 'node:assert/strict'
import { FLASHLIGHT as F, beamProfile, mistSlices } from './flashlight.ts'

assert.equal(beamProfile(0), 1)
assert.ok(beamProfile(0.2) > 0.5)
assert.ok(beamProfile(0.6) > 0.1 && beamProfile(0.6) < 0.2)
assert.ok(beamProfile(0.99) < 0.001)
assert.equal(beamProfile(1), 0)
assert.equal(beamProfile(Math.SQRT2), 0)
for (let i = 1; i <= 100; i++) {
  assert.ok(beamProfile(i / 100) < beamProfile((i - 1) / 100))
}

assert.ok(mistSlices(true).layers.length < mistSlices(false).layers.length)
for (const low of [false, true]) {
  const { layers, opacity } = mistSlices(low)
  assert.ok(Math.abs(layers.length * opacity - F.haze) < 1e-9)
  let previous: number = F.nearMist
  for (const { depth, radius } of layers) {
    assert.ok(depth > previous && depth < F.farMist && depth < F.range)
    assert.ok(Math.abs(Math.atan2(radius, depth) - F.angle) < 1e-9)
    previous = depth
  }
}
