import assert from 'node:assert/strict'
import fs from 'node:fs'
import { FLASHLIGHT } from './lighting.ts'
import { DUTY } from './partnerUniform.ts'
import { PARTNER_FLASH, meterFlash, meterPartner } from './partnerFlash.ts'

const { knee, headroom } = PARTNER_FLASH
/** Unmetered light at a distance. Leaves out the slow cut-off at the end of its range. */
const flash = (metres: number) => FLASHLIGHT.muzzleIntensity / metres ** FLASHLIGHT.muzzleDecay

// Down the hall, and as the flash dies away, nothing changes.
for (const peak of [0, 0.5, knee]) assert.equal(meterFlash(peak), peak)
assert.ok(Math.abs(meterFlash(knee + 0.001) - knee - 0.001) < 1e-6, 'no step at the knee')

// Nearer is always brighter, never boosted, and never past the limit.
let last = 0
for (let metres = 14; metres > 0.3; metres -= 0.1) {
  const lit = meterFlash(flash(metres))
  assert.ok(lit > last && lit <= flash(metres) && lit < knee + headroom, `${metres.toFixed(1)} m`)
  last = lit
}

// At the partner's usual place beside the muzzle, dark cloth stays dark. It
// used to come out near mid grey in linear light, which the sensor's highlight
// response then turned white.
const cloth = Math.max(...DUTY.cloth) / Math.PI
assert.ok(flash(1.6) * cloth > 0.35, 'the flash alone bleaches the uniform')
assert.ok(meterFlash(flash(1.6)) * cloth < 0.12)
assert.ok(meterFlash(flash(1.6)) > 2 * knee, 'the flash still lights them up')

// The shader rewrite leans on Three's own source. Fail here if an update
// renames any of it, not silently in the picture.
const chunk = (name: string) => fs.readFileSync(`node_modules/three/src/renderers/shaders/ShaderChunk/${name}.glsl.js`, 'utf8')
assert.match(chunk('lights_fragment_begin'), /getPointLightInfo\( pointLight, geometryPosition, directLight \)/)
assert.match(chunk('lights_pars_begin'), /void getPointLightInfo\( const in PointLight \w+, const in vec3 \w+, out IncidentLight \w+ \)/)
assert.match(chunk('lights_pars_begin'), /struct PointLight \{[^}]*float decay;/)
// Standard and physical materials share this one.
const physical = fs.readFileSync('node_modules/three/src/renderers/shaders/ShaderLib/meshphysical.glsl.js', 'utf8')
assert.equal(physical.match(/#include <lights_(pars|fragment)_begin>/g)?.length, 2)

const source = 'a\n#include <lights_pars_begin>\nb\n#include <lights_fragment_begin>\nc'
const metered = meterPartner(source)
const at = (text: string) => {
  assert.equal(metered.split(text).length, 2, `${text} once`)
  return metered.indexOf(text)
}
// Defined after Three's version, swapped in for the light loop only.
assert.ok(at('#include <lights_pars_begin>') < at('void partnerFlash('))
assert.ok(at('#define getPointLightInfo partnerFlash') < at('#include <lights_fragment_begin>'))
assert.ok(at('#include <lights_fragment_begin>') < at('#undef getPointLightInfo'))
assert.ok(metered.includes(`lamp.decay - ${FLASHLIGHT.muzzleDecay.toFixed(4)}`))
console.log('partner flash: ok')
