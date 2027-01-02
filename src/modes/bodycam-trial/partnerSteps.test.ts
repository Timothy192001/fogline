import assert from 'node:assert/strict'
import { partnerBoot } from './audioSynth.ts'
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

// Both audio paths use one short, bounded buffer per planted foot.
for (const sr of [22050, 44100, 48000, 96000]) {
  const energy = (d: Float32Array, from: number, to: number) =>
    d.subarray(Math.floor(sr * from), Math.floor(sr * to)).reduce((sum, x) => sum + x * x, 0)
  for (const seed of [31, 48, 65, 82]) {
    const walk = partnerBoot(sr, seed, 'partnerWalk'), jog = partnerBoot(sr, seed, 'partnerJog')
    for (const d of [walk, jog]) {
      assert.ok(d.length / sr < 0.38)
      assert.ok(d.every(x => Math.abs(x) <= 0.801))
      assert.equal(Math.abs(d[0]), 0)
      assert.equal(Math.abs(d[d.length - 1]), 0)
      assert.ok(energy(d, 0, 0.016) > energy(d, 0.016, 0.032), 'heel at contact')
    }
    // The toe follows much sooner on the jog. Listen for the buckle
    // between the end of that slap and the quiet tail.
    assert.ok(energy(walk, 0.061, 0.081) > energy(walk, 0.041, 0.061) * 2)
    assert.ok(energy(jog, 0.021, 0.041) > energy(walk, 0.021, 0.041) * 2)
    assert.ok(energy(jog, 0.084, 0.114) > energy(jog, 0.07, 0.084) * 1.5)
  }
}
