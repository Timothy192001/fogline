import assert from 'node:assert/strict'
import { bearsWeight, bodyHeight } from './bodySupport.ts'

for (const floor of [0, -1.5, 3]) {
  // A settled solver pose across the hall, thighs turned down the aisle.
  const lower = new Float32Array(18 * 3)
  lower.set([0, floor + 0.11, 0, 0.4, floor + 0.12, 0, 0.52, floor + 0.07, 0, 0.7, floor + 0.10, 0])
  for (const [point, x] of [[10, -0.1], [14, 0.1]]) {
    lower.set([x, floor + 0.08, 0, x, floor + 0.06, -0.42], point * 3)
  }

  const at = (x: number, z: number) => bodyHeight(lower, x, z, floor)
  assert.ok(Math.abs(at(0.2, 0) - 0.245) < 1e-6)
  assert.ok(Math.abs(at(0.7, 0) - 0.20) < 1e-6)
  assert.equal(at(0.9, 0), 0)
  for (const x of [-0.1, 0.1]) assert.ok(Math.abs(at(x, -0.21) - 0.15) < 1e-6)
  assert.equal(at(0, -0.6), 0)
  for (let cm = 1; cm <= 24; cm++) assert.ok(at(0.2, cm / 100) < at(0.2, (cm - 1) / 100))
  assert.equal(at(0.2, 0.24), 0)

  // A planted boot starts between the tiles and the chest. Even over
  // the thickest part it may only rise two centimetres per physics step.
  assert.equal(bodyHeight(lower, 0.2, 0, floor, 0), 0)
  assert.equal(bodyHeight(lower, 0.2, 0, floor, 1 / 60), 0.02)
  assert.equal(bodyHeight(lower, 0.2, 0, floor, 0.4), at(0.2, 0))

  // A limb settles on the chest, then slides off it onto the tiles.
  const upper = new Float32Array([1, floor + 0.11, 0, 0.2, floor + 1, 0])
  assert.equal(bearsWeight(lower, upper, floor), false)
  upper[4] = floor + at(0.2, 0) + 0.06
  assert.equal(bearsWeight(lower, upper, floor), true)
  upper.set([0.2, floor + 0.06, 0.3], 3)
  assert.equal(bearsWeight(lower, upper, floor), false)

  // Seen from above, a vertical spine collapses to a point.
  lower[3] = 0
  lower[4] = floor + 1
  lower[9] = 0
  assert.ok(at(0, 0) > 0 && at(0, 0) <= 0.46)
}
