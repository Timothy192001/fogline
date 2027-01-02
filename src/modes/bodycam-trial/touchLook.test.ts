import assert from 'node:assert/strict'
import { touchLookScale } from './controls.ts'

// Match the original landscape turn for a given thumb drag, even after
// rotating the phone. Both axes share the same angular sensitivity.
for (const [width, height] of [[844, 390], [1024, 768], [640, 640]]) {
  for (const sensitivity of [0.5, 1, 1.25]) {
    const landscape = touchLookScale(width, height, sensitivity)
    assert.equal(landscape, sensitivity * 2.4 / height)
    assert.equal(touchLookScale(height, width, sensitivity), landscape)
    assert.equal(touchLookScale(height, width, sensitivity, true), sensitivity * 2.4 / width)
  }
}
// Ignore pointer deltas while a resize leaves no drawable span.
assert.equal(touchLookScale(0, 844, 1), 0)
assert.equal(touchLookScale(390, 0, 1), 0)
