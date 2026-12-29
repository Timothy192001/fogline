import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { footfalls } from './foley.ts'
import { WATER, splash, waterAt, wetStep } from './wetStep.ts'

const map = decayNoise()
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)

// Cross the first puddle from spawn. Even a sprint at the host's 75 ms
// limit must plant the same boot in the same spot as a slow walk.
for (const speed of [1.85, 3.6]) {
  for (const dt of [1 / 144, 1 / 30, 0.075]) {
    let hits = 0
    for (let from = 0; from < 2.6; from += speed * dt) {
      const stride = from + speed * dt
      const step = wetStep(from, {
        stride, speed, yaw: 0, position: { x: 0, z: -stride }, velocity: { x: 0, z: -speed },
      }, map, 256)
      if (!step) continue
      hits++
      assert.deepEqual(footfalls(from, stride), [1])
      close(step.x, 0.1)
      close(step.z, -1.575)
      assert.equal(step.water, 1)
    }
    assert.equal(hits, 1)
  }
}

// A left foot, walking across the hall. Standing still and backing the
// stride counter down at a wall cannot replay the contact.
const wet = new Uint8Array(16).fill(255)
const walker = { stride: 0.75, speed: 1, yaw: Math.PI / 2, position: { x: -0.75, z: 0 }, velocity: { x: -1, z: 0 } }
const left = wetStep(0.6, walker, wet, 2)!
close(left.x, -0.675)
close(left.z, 0.1)
assert.equal(wetStep(0.75, walker, wet, 2), undefined)
assert.equal(wetStep(0.9, walker, wet, 2), undefined)
assert.equal(wetStep(0.6, { ...walker, speed: 0 }, wet, 2), undefined)

// At the texture seam the two blue texels blend evenly, including on
// negative repeats. Hold the green channel constant to isolate the edge.
const edge = new Uint8Array([0, 128, 130, 255, 0, 128, 190, 255, 0, 128, 130, 255, 0, 128, 190, 255])
const sample = (u: number) => waterAt(edge, 2, (u - WATER.offset) / WATER.scale, 0)
assert.equal(sample(0.25), 0)
assert.equal(sample(-0.25), 1)
assert.ok(sample(0) > 0.5 && sample(0) < 0.6)
close(sample(-1), sample(0))

for (const sr of [44100, 48000]) {
  const d = splash(sr, 31)
  assert.deepEqual(splash(sr, 31), d)
  assert.ok(splash(sr, 48).some((s, i) => s !== d[i]))
  assert.ok(d.every(s => Math.abs(s) <= 0.75))
  const energy = (start: number, end: number) =>
    d.subarray(start * sr, end * sr).reduce((sum, s) => sum + s * s, 0)
  assert.ok(energy(0, 0.06) > energy(0.12, 0.18))
  assert.ok(energy(0.12, 0.18) > 0.1)
  close(d[d.length - 1], 0)
}
