import assert from 'node:assert/strict'
import { registerBodycamModule } from './modules/shadowBalance.ts'
import { BODYCAM_POSTFX as fx } from './postfx.ts'
import { registerModules, type BodycamContext } from './registry.ts'

type RGB = [number, number, number]

// Sample the finish shader from just after highlight compression through sRGB
// encoding. Grain is zero-mean and would mask small changes in the pedestal.
function sample(rgb: RGB, config = fx) {
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
  const t = Math.max(0, Math.min(1, (y - 0.04) / (0.48 - 0.04)))
  const fade = t * t * (3 - 2 * t)
  return rgb.map((channel, i) => {
    const colour = y + (channel - y) * config.saturation
    const gain = config.midGain[i] * (1 - fade) + fade
    const c = colour * gain + config.black[i] * (1 - y)
    return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
  })
}

const files = { './modules/shadowBalance.ts': { registerBodycamModule } }
const session = () => registerModules({} as BodycamContext, '', files)
const defaults = { ...fx }
const baseline = structuredClone(fx)
const first = session()
assert.deepEqual(fx, baseline)
first.init()
const tuned = structuredClone(fx)
assert.deepEqual({ ...fx, black: defaults.black, midGain: defaults.midGain }, baseline)

// A neutral sensor floor, with the existing vignette's darkness intact.
const black = sample([0, 0, 0])
assert.ok(black[0] >= 5 && black[0] <= 8)
assert.ok(black.every(v => Math.abs(v - black[0]) < 0.1))

// Grey picks up a restrained olive cast. Warm plaster loses red without
// turning green, including at the bottom of the gain's roll-off.
for (const level of [0.01, 0.04, 0.18]) {
  const [r, g, b] = sample([level, level, level])
  assert.ok(g > r && r > b)
  assert.ok(g / r < 1.06 && g / b < 1.14)
}
const plaster: RGB = [0.065, 0.04, 0.025]
const [r, g, b] = sample(plaster)
const [oldR, oldG] = sample(plaster, baseline)
assert.ok(r > g && g > b)
assert.ok(g / r > oldG / oldR + 0.03)

// The pedestal still has some weight above the gain cutoff. Allow less
// than one display level of drift even on the blue side of a warm lamp.
const beam: RGB = [0.72, 0.83, 0.95]
const lamp: RGB = [1, 0.65, 0.18]
for (const light of [beam, lamp]) {
  const before = sample(light, baseline)
  const after = sample(light)
  assert.ok(after.every((v, i) => Math.abs(v - before[i]) < 1))
}
assert.ok(sample(beam)[2] > sample(beam)[0])
assert.ok(sample(lamp)[0] > sample(lamp)[2])

// Live tuning must not leak into the original arrays or the next session.
fx.black[0] = 0
fx.midGain[1] = 2
first.dispose()
assert.deepEqual(fx, baseline)
assert.equal(fx.black, defaults.black)
assert.equal(fx.midGain, defaults.midGain)

const second = session()
const customBlack = [0.001, 0.001, 0.001]
const customGain = [1, 1, 1]
fx.black = customBlack
fx.midGain = customGain
second.init()
first.dispose()
assert.deepEqual(fx, tuned)
second.dispose()
assert.equal(fx.black, customBlack)
assert.equal(fx.midGain, customGain)
fx.black = defaults.black
fx.midGain = defaults.midGain
console.log('Bodycam shadow balance tests passed')
