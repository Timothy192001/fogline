import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FOG, fogForWave, areaMul, meanHeightTerm, fogAmount, inscatter } from './fog.ts'
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const d = FOG.density
// thicker at the ground than on the wall-walk, looking the same distance level
const low = fogAmount(v(0, 0.5, -20), v(0, 0.5, -50), d), wall = fogAmount(v(0, 5, -20), v(0, 5, -50), d)
assert.ok(low > wall * 1.4, `ground ${low} vs wall-walk ${wall}`)
// fields thicker than the village (same ray length and height)
const field = fogAmount(v(0, 1.6, -30), v(0, 1.6, -60), d), village = fogAmount(v(0, 1.6, 10), v(0, 1.6, 40), d)
assert.ok(field > village, `field ${field} village ${village}`)
assert.equal(areaMul(80, -110), 2.6) // marsh
assert.equal(areaMul(0, 0), 1)
// more fog further away; none at zero distance
assert.equal(fogAmount(v(0, 1, 0), v(0, 1, 0), d), 0)
assert.ok(fogAmount(v(0, 1, 0), v(0, 1, -80), d) > fogAmount(v(0, 1, 0), v(0, 1, -20), d))
// height term: 1 at the ground, falls with height, symmetric
assert.equal(meanHeightTerm(0, 0), 1)
assert.ok(meanHeightTerm(5, 5) < 0.1)
assert.ok(Math.abs(meanHeightTerm(0, 4) - meanHeightTerm(4, 0)) < 1e-12)
// waves thicken the fog up to a cap
assert.equal(fogForWave(1), FOG.density)
assert.ok(fogForWave(4) > fogForWave(2))
assert.equal(fogForWave(99), FOG.maxDensity)
// in-scatter: passing right by a light glows more than passing far; matches numeric integration
const o = v(0, 1.6, 0), dir = v(0, 0, -1)
const close = inscatter(o, dir, 40, v(0.5, 1.6, -10)), far = inscatter(o, dir, 40, v(8, 1.6, -10))
assert.ok(close > far * 5, `${close} ${far}`)
let num = 0
for (let t = 0; t < 40; t += 0.001) num += 0.001 / o.clone().addScaledVector(dir, t + 0.0005).distanceToSquared(v(0.5, 1.6, -10))
assert.ok(Math.abs(num - close) / close < 0.01, `closed form ${close} vs numeric ${num}`)
console.log('fog tests passed')
