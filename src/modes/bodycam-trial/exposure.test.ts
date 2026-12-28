import assert from 'node:assert/strict'
import { exposureResponse, meterLevel } from './exposure.ts'

// The final 1x1 mip can massively over-weight a centred flashlight on odd
// dimensions. Retain enough distinct samples on phones and wide displays.
for (const grid of [6, 8]) {
  for (const [w, h] of [[96, 54], [479, 271], [128, 255], [2, 1]]) {
    const lod = meterLevel(w, h, grid)
    assert.equal(lod, meterLevel(h, w, grid))
    const size = Math.max(w, h) >> lod
    assert.ok(lod >= 0 && (lod === 0 || size >= grid) && size < grid * 2)
  }
}
assert.equal(meterLevel(96, 54, 8), 3)

// After the same time in light or darkness the gain must match at all rates.
assert.deepEqual(exposureResponse(-1), exposureResponse(0))
assert.deepEqual(exposureResponse(2), exposureResponse(0.075))
const reference = exposureResponse(1 / 60)
const afterOneSecond = (1 - reference.recover) ** 60
assert.ok(afterOneSecond > 0.04 && afterOneSecond < 0.06)
for (const hz of [15, 30, 60, 144]) {
  const { close, recover } = exposureResponse(1 / hz)
  assert.ok(0 < recover && recover < close && close < 1)
  const exposed = 1 - (1 - close) ** hz
  const remaining = (1 - recover) ** hz
  assert.ok(exposed > 0.99)
  assert.ok(Math.abs(remaining - afterOneSecond) < 1e-10)
}
