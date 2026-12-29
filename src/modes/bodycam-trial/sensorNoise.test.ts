import assert from 'node:assert/strict'
import { BODYCAM_POSTFX } from './postfx.ts'
import { NOISE_SIZE, NOISE_UNIT, SENSOR, grainPixels, noiseLevel, noiseOffset, noiseTile } from './sensorNoise.ts'

// Every channel is centred, so noise never lifts or tints the picture, and has
// the spread the shader divides by.
const tile = noiseTile(), count = NOISE_SIZE * NOISE_SIZE
const at = (x: number, y: number, c: number) =>
  tile[4 * ((y % NOISE_SIZE) * NOISE_SIZE + x % NOISE_SIZE) + c] - 127.5
for (let c = 0; c < 4; c++) {
  let sum = 0, square = 0, next = 0, seam = 0, cross = 0
  for (let y = 0; y < NOISE_SIZE; y++) {
    seam += at(NOISE_SIZE - 1, y, c) * at(NOISE_SIZE, y, c) / NOISE_SIZE
    for (let x = 0; x < NOISE_SIZE; x++) {
      const v = at(x, y, c)
      sum += v / count
      square += v * v / count
      next += v * at(x + 1, y, c) / count
      cross += v * at(x, y, (c + 1) % 4) / count
    }
  }
  assert.ok(Math.abs(sum) < 0.02 * NOISE_UNIT, `mean ${sum}`)
  assert.ok(Math.abs(Math.sqrt(square) / NOISE_UNIT - 1) < 0.03, `spread ${Math.sqrt(square)}`)
  // Neighbours share some light, across the tile's edge too. Colours share none.
  assert.ok(next / square > 0.35 && next / square < 0.6, `neighbours ${next / square}`)
  assert.ok(seam / square > 0.15, `seam ${seam / square}`)
  assert.ok(Math.abs(cross / square) < 0.03, `colours ${cross / square}`)
}
assert.deepEqual(noiseTile(16), noiseTile(16))

// Shot noise grows with light, but far slower than the light itself.
assert.equal(noiseLevel(0), SENSOR.read)
assert.equal(noiseLevel(-1), SENSOR.read)
for (let light = 0.01; light < 2; light *= 2) {
  assert.ok(noiseLevel(2 * light) > noiseLevel(light))
  assert.ok(noiseLevel(2 * light) / (2 * light) < noiseLevel(light) / light)
}

// On screen it must be visible in the shadows, gentler on a lit wall, and gone
// in a lamp. Follow one grey through the tone curve and sRGB, in 8-bit steps.
const { black, highlightGain } = BODYCAM_POSTFX
function shown(light: number) {
  const c = 1 - Math.exp(-light * (1 + highlightGain * light))
  const out = Math.max(0, c + black[0] * (1 - c))
  return 255 * (out <= 0.0031308 ? 12.92 * out : 1.055 * out ** (1 / 2.4) - 0.055)
}
const spread = (light: number) => (shown(light + noiseLevel(light)) - shown(light - noiseLevel(light))) / 2
assert.ok(spread(0) > 2 && spread(0) < 5, `dark ${spread(0)}`)
assert.ok(spread(0.01) > spread(0) && spread(0.01) < 7, `shadow ${spread(0.01)}`)
assert.ok(spread(0.3) < spread(0.01), `wall ${spread(0.3)}`)
assert.ok(spread(1.2) < 1, `lamp ${spread(1.2)}`)
// The pedestal holds one deviation of read noise, so black stays black.
assert.ok(black[1] > SENSOR.read)

// Grain keeps its size in the picture, and is never finer than a pixel.
assert.equal(grainPixels(540), 1)
assert.equal(grainPixels(720), 1)
assert.equal(grainPixels(1440), 2)

// One pattern per video frame at any refresh rate, each clear of the last.
const seen = new Set<string>()
for (let i = 0; i < 144; i++) seen.add(noiseOffset((i + 0.5) / 144).join())
assert.equal(seen.size, SENSOR.rate)
for (let frame = 0; frame < 2000; frame++) {
  const a = noiseOffset((frame + 0.5) / SENSOR.rate), b = noiseOffset((frame + 1.5) / SENSOR.rate)
  a.forEach((from, axis) => {
    assert.ok(from >= 0 && from < 1 && Number.isInteger(from * NOISE_SIZE))
    const step = Math.abs(from - b[axis])
    assert.ok(Math.min(step, 1 - step) > 0.2)
  })
}
console.log('Bodycam sensor noise tests passed')
