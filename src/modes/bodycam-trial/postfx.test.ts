import assert from 'node:assert/strict'
import {
  aberrationPixels, bloomHeight, BODYCAM_POSTFX, lensRadius, shutterScale, smearPixels, smearTaps, vignette,
} from './postfx.ts'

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

// Tiny windows, odd sizes and high-DPR buffers.
assert.equal(bloomHeight(1), 1)
assert.equal(bloomHeight(117), 30)
assert.equal(bloomHeight(560), bloomHeight(2160))
assert.ok(Math.abs(2.2 / bloomHeight(560) - config.bloom.radius) < 0.001)
assert.equal(bloomHeight(560, 0), 140)
assert.ok(bloomHeight(560, config.bloom.radius * 2) < bloomHeight(560))

// The same pan leaves the same streak at any frame rate.
const pan = (rate: number, fps: number) => smearPixels(rate / fps, 0, 1 / fps, 560, 83)
for (const fps of [20, 30, 60, 144]) near(pan(2, fps), pan(2, 60))
near(pan(4, 60), 2 * pan(2, 60))
near(smearPixels(0.03, 0, 1 / 60, 1120, 83), 2 * smearPixels(0.03, 0, 1 / 60, 560, 83))

// Mirror the shader on a horizontal row of the 640 x 360 chest view. Compare
// to projecting a door jamb at the two actual ends of a centred exposure.
const focal = 180 / Math.tan(95 * Math.PI / 360)
function panPath(x: number, rate: number, fps: number) {
  const angle = rate / fps, c = Math.cos(angle), s = Math.sin(angle)
  const previousX = c * x - s * focal, previousW = c + s * x / focal
  return (x * previousW - previousX) * shutterScale(1 / fps)
}
for (const rate of [-2.5, 2.5]) {
  const half = rate * config.smear.shutter / 2
  for (const x of [0, 98, 196]) {
    const bearing = Math.atan(x / focal)
    const span = focal * (Math.tan(bearing + half) - Math.tan(bearing - half))
    for (const fps of [15, 30, 60, 144]) {
      const path = panPath(x, rate, fps)
      near(path, panPath(-x, rate, fps))
      assert.ok(Math.abs(path - span) < 0.2)
    }
  }
}

// Standing still costs nothing, and neither does a frame with no time in it.
near(smearPixels(0, 0, 1 / 60, 560, 83), 0)
near(shutterScale(0), 0)
near(smearPixels(0.1, 0.1, 0, 560, 83), 0)
// A walk is visible, a brisk turn more so, and a flick hits the limit.
const { smear } = config
assert.ok(smearPixels(0, 1.85 / 60, 1 / 60, 560, 83) > 5)
assert.ok(pan(2, 60) > 12 && pan(2, 60) < smear.limit * 560)
assert.ok(pan(8, 60) > smear.limit * 560)
// The pistol and sleeves end 0.2 m out. Zombies stop 0.6 m away.
assert.ok(smear.held[0] > 0.2 && smear.held[0] < smear.held[1] && smear.held[1] < 0.6)
assert.ok(smearTaps('low') < smearTaps('auto'))
console.log('Bodycam lens, bloom and shutter tests passed')
