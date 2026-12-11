import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as csmShaderModule from 'three/examples/jsm/csm/CSMShader.js'
// the three types declare CSMShader as a type only; the module does export the object
const CSMShader = (csmShaderModule as unknown as { CSMShader: { lights_fragment_begin: string } }).CSMShader
import { thinness, oiliness, noGlow, smoothValues, skinDetailData, detailStrength, patchSkinShader, SKIN } from './skin.ts'

// two facing plates (a grid of points each), d apart: the front plate faces +z, the back plate -z
function plates(d: number) {
  const P: number[] = [], N: number[] = []
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
    P.push(x * 0.004, y * 0.004, 0); N.push(0, 0, 1)
    P.push(x * 0.004, y * 0.004, -d); N.push(0, 0, -1)
  }
  return { P, N }
}
const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length
const ear = plates(0.003), cheek = plates(0.02), finger = plates(0.008)
assert.ok(mean(thinness(ear.P, ear.N)) > 0.95, 'a 3 mm ear is fully thin')
assert.equal(mean(thinness(cheek.P, cheek.N)), 0, 'a 2 cm cheek passes no light')
const f = mean(thinness(finger.P, finger.N))
assert.ok(f > 0.3 && f < 0.7, `an 8 mm web of skin is partly thin (${f})`)
// a single plate alone (no other side): not thin
const one = { P: ear.P.slice(0, 3), N: ear.N.slice(0, 3) }
assert.equal(thinness(one.P, one.N)[0], 0)

// oiliness: nose tip yes, cheek no, knuckle from weights
const eye: [number, number, number] = [0, 1.6, 0.1]
const pts = [0, 1.57, 0.13, /* nose */ 0.05, 1.56, 0.09 /* cheek */]
const o = oiliness(pts, eye, () => 0)
assert.ok(o[0] > 0.9, `nose is oily (${o[0]})`)
assert.equal(o[1], 0, 'cheek is not')
assert.ok(Math.abs(oiliness([0, 0, 0], null, () => 0.8)[0] - 0.8) < 1e-6, 'knuckle weight passes through')

// no glow on the eyelids and lips; the ear (behind the eyes' plane) keeps it
const ng = noGlow([0.03, 1.6, 0.11, /* lid */ 0.075, 1.6, 0.03 /* ear */, 0.01, 1.52, 0.12 /* lip */], eye)
assert.ok(ng[0] > 0.9 && ng[1] === 0 && ng[2] > 0.9, `noGlow ${[...ng]}`)

// smoothing: a lone spike spreads over its neighbours, a flat field stays flat
const sm = smoothValues([0, 0, 0, 0.002, 0, 0, 0.004, 0, 0], new Float32Array([1, 0, 0]), 0.006)
assert.ok(sm[0] < 1 && sm[1] > 0 && sm[1] < sm[0], `smooth ${[...sm]}`)
assert.ok(smoothValues([0, 0, 0, 0.002, 0, 0], new Float32Array([0.5, 0.5]), 0.006).every((x) => Math.abs(x - 0.5) < 1e-6))

// shader patch: every shadow line in three's light chunk (point, spot, directional) and in the CSM version
const src = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader })
const a = src()
assert.equal(patchSkinShader(a, THREE.ShaderChunk.lights_fragment_begin), 3)
assert.match(a.fragmentShader, /#define RE_Direct RE_Direct_Skin/)
assert.match(a.fragmentShader, /bfSkinShadow\(/)
assert.match(a.vertexShader, /vBfSkin = skinData;/)
assert.ok(!a.fragmentShader.includes('#include <lights_fragment_begin>'), 'lights chunk expanded')
const b = src()
assert.ok(patchSkinShader(b, CSMShader.lights_fragment_begin) >= 3, 'CSM chunk shadow lines patched')
assert.ok(SKIN.wrap[0] > SKIN.wrap[2], 'red wraps further than blue')
// micro detail: tighter pores on the nose, larger on the forehead; hand lines on the hand only; tiers
const dd = skinDetailData([0, 1.57, 0.1, 0, 1.67, 0.09, 0.3, 1.0, 0], [0, 1.6, 0.08], (i) => (i === 2 ? 1 : 0), () => 0)
assert.ok(dd[0] > 1.2 && dd[3] < 0.9 && Math.abs(dd[6] - 1) < 1e-6, `pore scales ${[...dd]}`)
assert.ok(dd[7] === 1 && dd[1] === 0, 'hand lines only on the hand')
assert.equal(detailStrength('low'), 0)
assert.ok(detailStrength('medium') > 0 && detailStrength('medium') < detailStrength('ultra'))
const c = src()
patchSkinShader(c, THREE.ShaderChunk.lights_fragment_begin)
assert.match(c.fragmentShader, /bfPerturb\( - vViewPosition/)
assert.match(c.vertexShader, /attribute vec3 skinDetail;/)
console.log('skin tests passed')
