import assert from 'node:assert/strict'
import { makePartnerSteps } from './partnerSteps.ts'

// Sampled ankle heights (metres) from the partner's walk and jog clips.
// Skipping intermediate poses must still yield exactly one contact.
for (const samples of [
  [0.096, 0.143, 0.221, 0.311, 0.23, 0.164, 0.143, 0.11, 0.096],
  [0.12, 0.148, 0.232, 0.471, 0.322, 0.179, 0.156, 0.118, 0.124],
  [0.096, 0.298, 0.11, 0.096],
]) {
  const landed = makePartnerSteps()
  let time = 0
  for (let stride = 0; stride < 3; stride++) {
    assert.equal(samples.filter(height => landed(0, height, true, time += 0.075)).length, 1)
  }
}

// Both feet can be airborne at a run. If they settle together during
// a transition, play one impact and consume both lifts.
const landed = makePartnerSteps()
assert.equal(landed(0, 0.32, true, 0), false)
assert.equal(landed(1, 0.24, true, 0), false)
assert.equal(landed(0, 0.14, true, 0.1), true)
assert.equal(landed(1, 0.12, true, 0.1), false)
assert.equal(landed(1, 0.12, true, 0.4), false)
assert.equal(landed(0, 0.16, true, 0.4), false)
assert.equal(landed(0, 0.14, true, 0.5), false)
assert.equal(landed(1, 0.23, true, 0.5), false)
assert.equal(landed(1, 0.12, true, 0.6), true)

// Stopping mid-stride clears the foot. A standing turn cannot arm it.
assert.equal(landed(0, 0.25, true, 1), false)
assert.equal(landed(0, 0.23, false, 1.1), false)
assert.equal(landed(0, 0.11, true, 1.2), false)
assert.equal(landed(1, 0.26, false, 1.3), false)
assert.equal(landed(1, 0.11, false, 1.4), false)
