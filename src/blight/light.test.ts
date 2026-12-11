import assert from 'node:assert/strict'
import * as THREE from 'three'
import { kelvinRgb, candela, moonLux, LIGHTS, EYE, luxAt, adaptTarget, EyeAdapt, toneName } from './light.ts'
const fire = kelvinRgb(1900), day = kelvinRgb(6600), moon = kelvinRgb(4100)
assert.equal(fire[0], 1) // fire is red-heavy
assert.ok(fire[1] < 0.6 && fire[2] < 0.25, `fire ${fire}`)
assert.ok(Math.abs(day[0] - day[2]) < 0.05, `6600 K near white ${day}`)
assert.ok(moon[2] > fire[2] && moon[2] < 1)
// a 150 lm torch is ~12 cd before the night gain
assert.ok(Math.abs(candela(150) / LIGHTS.nightGain - 11.94) < 0.01)
assert.ok(candela(LIGHTS.beacon.lm) > candela(LIGHTS.brazier.lm) && candela(LIGHTS.brazier.lm) > candela(LIGHTS.torch.lm))
assert.ok(moonLux() > 1 && moonLux() < 4)
// eye adaptation: darker place -> more exposure, within limits; eases over ~1.5 s
const torch = { position: new THREE.Vector3(0, 2, 0), intensity: candela(150) }
const near = luxAt(new THREE.Vector3(0, 0, 1), [torch]), far = luxAt(new THREE.Vector3(0, 0, 40), [torch])
assert.ok(near > far * 1.8, `near ${near} far ${far}`)
assert.ok(adaptTarget(far) > 1 && adaptTarget(near) < adaptTarget(far))
assert.equal(adaptTarget(0), EYE.max)
assert.equal(adaptTarget(1e6), EYE.min)
const eye = new EyeAdapt(true)
eye.snap(near)
for (let i = 0; i < 30; i++) eye.update(far, 0.05) // 1.5 s
const goal = adaptTarget(far), start = adaptTarget(near)
assert.ok(Math.abs((eye.value - start) / (goal - start) - (1 - Math.exp(-1))) < 0.02, `eased ${eye.value}`)
const fixed = new EyeAdapt(false)
assert.equal(fixed.update(far, 1), 1)
assert.equal(toneName('?tm=aces'), 'aces')
assert.equal(toneName('?tm=nope'), EYE.tone)
console.log('light tests passed')
