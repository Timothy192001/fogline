import assert from 'node:assert/strict'
import { kelvinRgb, candela, moonLux, LIGHTS } from './light.ts'
const fire = kelvinRgb(1900), day = kelvinRgb(6600), moon = kelvinRgb(4100)
assert.equal(fire[0], 1) // fire is red-heavy
assert.ok(fire[1] < 0.6 && fire[2] < 0.25, `fire ${fire}`)
assert.ok(Math.abs(day[0] - day[2]) < 0.05, `6600 K near white ${day}`)
assert.ok(moon[2] > fire[2] && moon[2] < 1)
// a 150 lm torch is ~12 cd before the night gain
assert.ok(Math.abs(candela(150) / LIGHTS.nightGain - 11.94) < 0.01)
assert.ok(candela(LIGHTS.beacon.lm) > candela(LIGHTS.brazier.lm) && candela(LIGHTS.brazier.lm) > candela(LIGHTS.torch.lm))
assert.ok(moonLux() > 1 && moonLux() < 4)
console.log('light tests passed')
