import assert from 'node:assert/strict'
import { aberrationPixels, BODYCAM_POSTFX, smearPixels, vignette } from '../bodycam-trial/postfx.ts'
import { DAYLIGHT } from './daylight.ts'

// Expose faces in the middle and retain shape in the bright sky over them.
// Match the shader's linear response at the trench renderer's default gain.
assert.ok(DAYLIGHT.reinhard)
function response(light: number) {
  const x = light * DAYLIGHT.exposure * 1.42
  return x / (1 + x)
}
assert.ok(response(0.08) > 0.15)
assert.ok(response(4) - response(2) > 0.05)
assert.ok(response(4) < 0.95)
assert.ok(vignette(1, DAYLIGHT) > 0.2 && vignette(1, DAYLIGHT) < 0.5)
assert.ok(aberrationPixels(0.25, 560, DAYLIGHT) < 0.1)
assert.ok(aberrationPixels(Math.SQRT1_2, 560, DAYLIGHT) > 1)

// Faster daylight shutter, same amount of motion at different frame rates.
const pan = (fps: number) => smearPixels(2 / fps, 0, 1 / fps, 560, 83, DAYLIGHT.smear.shutter)
assert.ok(pan(60) > 1 && pan(60) < smearPixels(2 / 60, 0, 1 / 60, 560, 83))
assert.ok(Math.abs(pan(30) - pan(144)) < 1e-9)
assert.ok(BODYCAM_POSTFX.smear.shutter > DAYLIGHT.smear.shutter)
console.log('Bodycam trench daylight tests passed')
