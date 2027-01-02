import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { FLASH_AIR, airLight, airShows, airSlab, airSlices } from './flashAir.ts'
import { FLASHLIGHT, MuzzlePulse, lightingBudget } from './lighting.ts'

const { near, far, core, cutoff, density } = FLASH_AIR

for (const quality of ['low', 'auto', 'medium', 'high']) {
  const count = airSlices(quality)
  assert.ok(count >= 4 && count <= 12)
  // The slices tile the view: no gap to leave a dark shell, no overlap.
  assert.ok(Math.abs(airSlab(0, count)[0] - near) < 1e-9)
  assert.ok(Math.abs(airSlab(count - 1, count)[1] - far) < 1e-9)
  for (let i = 1; i < count; i++) assert.equal(airSlab(i, count)[0], airSlab(i - 1, count)[1])

  // Every quality sees equally bright air, wherever the ray passes the flash.
  for (const [ahead, aside] of [[0.6, 0], [0.6, 0.2], [0.3, 0.9], [-0.4, 0.5], [2, 3]]) {
    let sum = 0
    for (let i = 0; i < count; i++) {
      const light = airLight(ahead, aside, ...airSlab(i, count))
      assert.ok(light > 0)
      sum += light
    }
    assert.ok(Math.abs(sum - airLight(ahead, aside, near, far)) < 1e-9)
  }
}
assert.ok(airSlices('low') < airSlices('auto') && airSlices('auto') < airSlices('high'))
assert.ok(lightingBudget('low').flash === 0, 'low has no flash shadows for the air to read')

// The closed form against adding up the inverse square law by hand.
for (const [ahead, aside, from, to] of [[0.6, 0.1, 0.3, 2], [0.6, 0.8, 0.3, 14], [-1, 0.4, 0.5, 5]]) {
  const steps = 20000, step = (to - from) / steps
  let sum = 0
  for (let i = 0; i < steps; i++) sum += step / ((from + (i + 0.5) * step - ahead) ** 2 + aside ** 2 + core ** 2)
  assert.ok(Math.abs(sum - airLight(ahead, aside, from, to)) < 1e-4)
}

// Thickest at the muzzle, thinning steadily off to the sides, never infinite.
let previous = airLight(0.6, 0, near, far)
assert.ok(previous < Math.PI / core)
for (let aside = 0.05; aside < 3; aside += 0.05) {
  const light = airLight(0.6, aside, near, far)
  assert.ok(light < previous)
  previous = light
}
// A wall close in front leaves little air to light.
assert.ok(airLight(0.2, 0.2, near, 0.4) < 0.25 * airLight(0.2, 0.2, near, far))

// It is a veil. Looking down the hall past the flash, the air gives back a
// small share of what plaster (a fifth reflective) does two metres away.
const veil = density * airLight(0.55, 0.9, near, -HALL.far)
const plaster = 0.2 / Math.PI / 2 ** FLASHLIGHT.muzzleDecay
assert.ok(veil > 0.01 * plaster && veil < 0.08 * plaster, `${veil / plaster}`)

// It is only ever paid for while a flash lasts, and the peak always shows.
assert.ok(!airShows(0, FLASHLIGHT.muzzleIntensity))
assert.ok(!airShows(1, 0))
for (const hz of [20, 30, 60, 120]) {
  const pulse = new MuzzlePulse()
  pulse.fire()
  let frames = 0
  for (let i = 0; i < hz; i++) if (airShows(pulse.advance(1 / hz), FLASHLIGHT.muzzleIntensity)) frames++
  assert.ok(frames >= 1 && frames / hz <= FLASHLIGHT.flashDuration + 1 / hz, `${frames} at ${hz}`)
}
assert.ok(cutoff > 0 && cutoff < 0.1)
console.log('bodycam trial flash air tests passed')
