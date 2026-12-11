import assert from 'node:assert/strict'
import * as THREE from 'three'
import { flicker, nearest } from './fire.ts'
// flicker: bounded, varies, mean just under 1, and smooth enough at 60 fps not to strobe
let lo = 9, hi = 0, sum = 0, n = 0, jump = 0
for (let t = 0; t < 120; t += 1 / 60) {
  const f = flicker(t, 4.2)
  lo = Math.min(lo, f); hi = Math.max(hi, f); sum += f; n++
  jump = Math.max(jump, Math.abs(flicker(t + 1 / 60, 4.2) - f))
}
assert.ok(lo > 0.55 && hi < 1.25, `range ${lo}..${hi}`)
assert.ok(hi - lo > 0.2, 'visible flicker')
assert.ok(Math.abs(sum / n - 0.95) < 0.06, `mean ${sum / n}`)
assert.ok(jump < 0.08, `step ${jump}`)
// two fires flicker differently
assert.notEqual(flicker(3.3, 1), flicker(3.3, 4.7))
// nearest picks the closest, nearest first
const src = [0, 10, 3, 7, 1].map((x) => ({ pos: new THREE.Vector3(x, 0, 0) }))
assert.deepEqual(nearest(src, new THREE.Vector3(0, 0, 0), 3), [0, 4, 2])
assert.deepEqual(nearest(src, new THREE.Vector3(9, 0, 0), 2), [1, 3])
console.log('fire tests passed')
