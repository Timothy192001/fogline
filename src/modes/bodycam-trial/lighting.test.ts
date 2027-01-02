import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { AIR_GAIN, FLASHLIGHT, MuzzlePulse, aimBlend, dustPool, layerDepth, lightingBudget, muzzleReach, reflector } from './lighting.ts'

const pulse = new MuzzlePulse()
assert.equal(pulse.advance(0), 0)
pulse.fire()
assert.equal(pulse.advance(0.075), FLASHLIGHT.muzzleIntensity)
const tail = pulse.advance(1 / 60)
assert.ok(tail > 0 && tail < FLASHLIGHT.muzzleIntensity * 0.5)
assert.ok(pulse.advance(1 / 60) < tail)
pulse.fire()
assert.equal(pulse.advance(1 / 30), FLASHLIGHT.muzzleIntensity)
assert.equal(pulse.advance(FLASHLIGHT.flashDuration), 0)
assert.equal(pulse.advance(1), 0)

// Shot length in seconds is independent of frame rate after the first draw.
function flashFrames(hz: number) {
  pulse.fire()
  let n = 0
  while (n < hz && pulse.advance(1 / hz) > 0) n++
  return n
}
assert.equal(flashFrames(30), 2)
assert.equal(flashFrames(60), 4)
assert.equal(flashFrames(120), 8)

assert.equal(aimBlend(0, 1), 0)
assert.equal(aimBlend(0, -1), 1)
const step = aimBlend(1 / 60, 0.99)
assert.ok(step > 0 && step < 1)
assert.ok(Math.abs(1 - (1 - step) ** 2 - aimBlend(1 / 30, 0.99)) < 1e-10)

assert.equal(reflector(0, 0), 1)
assert.equal(reflector(1, 0), 0)
assert.equal(reflector(-1, 1), 0)
for (let a = 0; a < 2 * Math.PI; a += Math.PI / 16) {
  const at = (r: number) => reflector(r * Math.cos(a), r * Math.sin(a))
  assert.ok(at(0.1) > 0.9)
  assert.ok(at(0.5) > 0.35 && at(0.5) < 0.55)
  assert.ok(at(0.9) < 0.02)
  for (let r = 0; r < 1; r += 0.01) {
    assert.ok(at(r) >= at(r + 0.01) && at(r) <= 1)
  }
}

// Integrate over the projected disc, including the shader's soft edge and
// the 8-bit reflector. Each haze slice covers the same normalised footprint.
const airGain = (x: number, y: number) =>
  AIR_GAIN.spill + (AIR_GAIN.core - AIR_GAIN.spill) * Math.round(255 * reflector(x, y)) / 255
let before = 0, after = 0
for (let i = 0; i < 128 * 128; i++) {
  const x = (i % 128 + 0.5) / 64 - 1, y = (Math.floor(i / 128) + 0.5) / 64 - 1
  const t = Math.min(1, Math.max(0, (Math.hypot(x, y) - 0.1) / 0.9))
  const weight = 1 - t * t * (3 - 2 * t)
  before += weight
  after += weight * airGain(x, y)
}
assert.ok(Math.abs(after / before - 1) < 0.01)
assert.ok(airGain(0, 0) > 1.3 && airGain(0, 0) < 1.5)
assert.ok(airGain(0.5, 0) > 0.9 && airGain(0.5, 0) < 1.1)
assert.ok(airGain(0.85, 0) > 0.5 && airGain(0.85, 0) < 0.75)

for (const quality of ['low', 'auto', 'medium', 'high']) {
  const { shadow, layers, motes } = lightingBudget(quality)
  assert.ok(shadow <= 512 && Number.isInteger(Math.log2(shadow)))
  assert.ok(layers <= 12 && motes <= 1536)
  let previous = 0
  for (let i = 0; i < layers; i++) {
    const depth = layerDepth(i, layers)
    assert.ok(depth > previous && depth < FLASHLIGHT.range)
    previous = depth
  }
  assert.ok(layerDepth(0, layers) < 0.7 && previous > 8)
}
const small = lightingBudget('low')
const normal = lightingBudget('auto')
assert.ok(small.shadow < normal.shadow && small.motes < normal.motes)
const pool = dustPool(normal.motes)
assert.equal(pool.length, normal.motes * 4)
assert.deepEqual(pool.slice(0, small.motes * 4), dustPool(small.motes))
const octants = new Array<number>(8).fill(0)
for (let i = 0; i < pool.length; i += 4) {
  let cell = 0
  for (let axis = 0; axis < 3; axis++) {
    const value = pool[i + axis] / FLASHLIGHT.dustWidth
    assert.ok(value >= 0 && value < 1)
    if (value > 0.5) cell |= 1 << axis
  }
  octants[cell]++
  assert.ok(pool[i + 3] >= 0 && pool[i + 3] < 1)
}
assert.ok(octants.every(n => n > normal.motes / 12))

// The flash only pays for shadows above low quality.
assert.equal(small.flash, 0)
for (const quality of ['auto', 'medium', 'high']) {
  const { flash } = lightingBudget(quality)
  assert.ok(flash > 0 && flash <= 512 && Number.isInteger(Math.log2(flash)))
}

// Wherever the player stands and turns, the muzzle stays off the walls, on
// the line it was held along, and at full reach in the open.
assert.equal(muzzleReach({ x: 0, z: 0 }, { x: 0.1, z: -0.58 }), 1)
for (const x of [-FOOTPRINT.x, 0, FOOTPRINT.x]) {
  for (const z of [FOOTPRINT.far, -1, FOOTPRINT.near]) {
    for (let a = 0; a < 2 * Math.PI; a += Math.PI / 12) {
      const dx = -0.6 * Math.sin(a), dz = -0.6 * Math.cos(a)
      const reach = muzzleReach({ x, z }, { x: x + dx, z: z + dz })
      assert.ok(reach > 0.3 && reach <= 1)
      assert.ok(Math.abs(x + reach * dx) < 1.95)
      assert.ok(z + reach * dz > HALL.far + 0.25 && z + reach * dz < HALL.near - 0.25)
    }
  }
}
// A camera already past the limit fires from where it is.
assert.equal(muzzleReach({ x: 2, z: 0 }, { x: 2.5, z: 0 }), 0)
