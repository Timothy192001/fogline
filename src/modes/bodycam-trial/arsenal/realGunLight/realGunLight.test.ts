import assert from 'node:assert/strict'
import { bounceFrom, type Vec } from '../../bounce.ts'
import { FLASHLIGHT } from '../../lighting.ts'
import { finishFor, lampWash, spill } from './response.ts'

// Exercise the same finite-area patch returned by the hall sampler.
// Its raw intensity is actually much lower near the plaster.
function returnAt(from: Vec, direction: Vec) {
  const { position, intensity } = bounceFrom(from, direction)
  const d = Math.hypot(position[0] - from[0], position[1] - from[1], position[2] - from[2])
  return spill(FLASHLIGHT.intensity, intensity, d, 1)
}
const wall = returnAt([1.2, 1.5, -1.7], [1, 0, 0])
const open = returnAt([0, 1.5, 1.5], [0, 0, -1])
assert.ok(wall > 0.65 && wall <= 1)
assert.ok(open < wall * 0.2)
assert.ok(returnAt([1.2, 0.7, -1.7], [1, 0, 0]) < wall) // dark panelling

const power = FLASHLIGHT.intensity
assert.equal(spill(0, 1, 1, 1), 0)
assert.equal(spill(power, 0, 1, 1), 0)
assert.equal(spill(power, 1, 1, -0.1), 0) // old patch behind us after a pivot
assert.equal(spill(power / 2, 1, 1, 1), 0.5 * spill(power, 1, 1, 1))
assert.ok(spill(power * 10, 1000, 0, 1) <= 1)
assert.ok(spill(power, 1, 3, 1) > spill(power, 1, 6, 1))

assert.ok(lampWash(1.5, 0.8, 4.2) > lampWash(1.5, 1.5, 4.2))
assert.equal(lampWash(1.5, 3, 4.2), 0)
assert.equal(lampWash(1.5, 1.2, 1), 0)
assert.equal(lampWash(0, 0.1, 5), 0)
assert.equal(finishFor('', 0.5, 0.42), 'steel')
assert.equal(finishFor('Worn blued slide', 0.1, 0.55), 'steel')
assert.equal(finishFor('Slide', 0.15, 0.41), 'steel')
assert.equal(finishFor('Steel charging handle', 0.8, 0.32), 'steel')
assert.equal(finishFor('Polymer handguard', 0.1, 0.62), 'polymer')
assert.equal(finishFor('Rubber slide pad', 0, 0.7), 'rubber')
assert.equal(finishFor('', 0, 0.72), 'polymer')
assert.equal(finishFor('bodycam-viewmodel-v2-rubber', 0, 0.55), 'rubber')
assert.equal(finishFor('Left glove', 0, 0.76), 'knit')
assert.equal(finishFor('bodycam-viewmodel-v2-twill', 0, 0.95), 'cloth')
