import assert from 'node:assert/strict'
import { barrelNdc, CHEST_CAMERA } from './cameraMotion.ts'
import { lensWeights } from './lensProjection.ts'
import { aberrationPixels, lensRadius, vignette } from './postfx.ts'

// Reuse the uniform through rotation, resolution changes and a skipped camera.
const weights = new Float32Array(3)
function sample(x: number, y: number) {
  const scale = weights[2] / (1 - x * x * weights[0] - y * y * weights[1])
  return { x: x * scale, y: y * scale }
}

for (const [w, h] of [[1920, 1080], [390, 844], [844, 390], [511, 511], [1200, 360]]) {
  const aspect = w / h
  lensWeights(weights, w, h, CHEST_CAMERA.barrel(aspect))
  // The centre channel must agree with the HUD's forward projection,
  // and the fringes must land the requested number of sensor pixels away.
  for (const [x, y] of [[0, 0], [0.05, -0.1], [0.92, 0.6], [-0.8, 0.91], [1, 0], [0, -1], [1, 1]]) {
    const radius = lensRadius((1 + x) / 2, (1 + y) / 2)
    const shift = aberrationPixels(radius, h)
    const length = Math.hypot(x * w, y * h)
    for (const channel of [-1, 0, 1]) {
      const scale = 1 + channel * 2 * shift / (length || 1)
      const src = sample(x * scale, y * scale)
      const pixel = barrelNdc(src.x, src.y, aspect)
      assert.ok(Math.abs(pixel.x - x * scale) * w < 0.001)
      assert.ok(Math.abs(pixel.y - y * scale) * h < 0.001)
    }
  }
  // Applying the vignette at the source would brighten the top of a wide
  // frame or the sides of a tall one. Check the difference is meaningful.
  const edge = sample(0, 1)
  assert.ok(vignette(lensRadius(0.5, (1 + edge.y) / 2)) > vignette(lensRadius(0.5, 1)))
  lensWeights(weights, w, h, 0)
  assert.deepEqual(sample(0.34, -0.73), { x: 0.34, y: -0.73 })
}
