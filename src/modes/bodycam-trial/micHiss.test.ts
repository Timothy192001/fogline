import assert from 'node:assert/strict'
import { seeded } from './foley.ts'
import { MIC_HISS, micHiss } from './micHiss.ts'

const sr = 48000
const hiss = micHiss(sr, seeded(5))
const rms = (d: Float32Array) => Math.sqrt(d.reduce((sum, x) => sum + x * x, 0) / d.length)

assert.equal(hiss.length, Math.round(sr * MIC_HISS.length))
assert.ok(hiss.every(Number.isFinite))
assert.ok(Math.abs(rms(hiss) - 1) < 1e-3, 'level is the RMS level')
assert.ok(Math.abs(hiss.reduce((sum, x) => sum + x, 0) / hiss.length) < 1e-3, 'no DC to thump when it starts')
assert.deepEqual(micHiss(sr, seeded(5)), hiss, 'repeatable')

// Steady all the way round, the seam included: nothing pulses once a loop.
const block = Math.round(sr * 0.06)
for (let at = 0; at + block <= hiss.length; at += block) {
  const level = rms(hiss.subarray(at, at + block))
  assert.ok(level > 0.8 && level < 1.25, `block at ${(at / sr).toFixed(2)} s is ${level.toFixed(2)}`)
}
// The step from the last sample to the first is like any other step.
let widest = 0
for (let i = 1; i < hiss.length; i++) widest = Math.max(widest, Math.abs(hiss[i] - hiss[i - 1]))
assert.ok(Math.abs(hiss[0] - hiss[hiss.length - 1]) <= widest)

// More low end than white noise, but still mostly hiss.
let low = 0, bass = 0
const k = 1 - Math.exp(-2 * Math.PI * 300 / sr)
for (const x of hiss) bass += (low += (x - low) * k) ** 2
const share = bass / hiss.length, white = k / (2 - k)
assert.ok(share > 2 * white && share < 0.35, `low share ${share.toFixed(3)} against ${white.toFixed(3)}`)

console.log('bodycam mic hiss ok')
