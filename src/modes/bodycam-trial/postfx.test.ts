import assert from 'node:assert/strict'
import { aberrationPixels, bloomHeight, BODYCAM_POSTFX, edgeSamples, lensRadius, vignette } from './postfx.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const config = BODYCAM_POSTFX

// Round in frame-relative coordinates even when the drawing buffer is wide.
near(lensRadius(0.5, 0.5), 0)
for (const x of [0, 1]) {
  near(lensRadius(x, 0.5), Math.SQRT1_2)
  near(lensRadius(0.5, x), Math.SQRT1_2)
  for (const y of [0, 1]) near(lensRadius(x, y), 1)
}
near(lensRadius(0.13, 0.65), lensRadius(0.87, 0.35))

// Protect the beam, keep the edges legible, let corners drop by over four stops.
near(vignette(0), 1)
near(vignette(config.vignetteStart), 1)
near(vignette((1 + config.vignetteStart) / 2), 1 - config.vignetteStrength / 2)
const side = vignette(lensRadius(0, 0.5))
assert.ok(side > 0.2 && side < 0.45)
assert.ok(vignette(1) > 0 && vignette(1) < 1 / 16)
near(vignette(1.1), vignette(1))
near(vignette(1, { ...config, vignetteStrength: 0 }), 1)

// Subpixel at the point of aim. Measurable red/blue separation on outer bars.
near(aberrationPixels(0, 560), 0)
assert.ok(aberrationPixels(0.25, 560) < 0.1)
assert.ok(aberrationPixels(Math.SQRT1_2, 560) > 1)
near(aberrationPixels(1, 560), config.aberration * 560)
near(aberrationPixels(1, 560, { ...config, aberration: 0 }), 0)
for (let i = 1; i <= 100; i++) {
  const r = i / 100
  assert.ok(vignette(r) <= vignette(r - 0.01))
  assert.ok(aberrationPixels(r, 560) > aberrationPixels(r - 0.01, 560))
  near(aberrationPixels(r, 1120), 2 * aberrationPixels(r, 560))
}

// Smooth edges wherever the device can, within what it offers and can hold.
for (const quality of ['auto', 'medium', 'high']) {
  assert.equal(edgeSamples(quality, 16, 1920 * 1080), 4)
  assert.equal(edgeSamples(quality, 16, 3840 * 2160), 2)
  assert.equal(edgeSamples(quality, 2, 1920 * 1080), 2)
  assert.equal(edgeSamples(quality, 0, 1920 * 1080), 0)
}
assert.equal(edgeSamples('low', 16, 640 * 360), 0)

// Tiny windows, odd sizes and high-DPR buffers.
assert.equal(bloomHeight(1), 1)
assert.equal(bloomHeight(117), 30)
assert.equal(bloomHeight(560), bloomHeight(2160))
assert.ok(Math.abs(2.2 / bloomHeight(560) - config.bloom.radius) < 0.001)
assert.equal(bloomHeight(560, 0), 140)
assert.ok(bloomHeight(560, config.bloom.radius * 2) < bloomHeight(560))
console.log('Bodycam lens and bloom tests passed')
