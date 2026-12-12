import assert from 'node:assert/strict'
import * as THREE from 'three'
import { WetHands, Wetness, applyWet, WET } from './wet.ts'
import { probeFor } from './reflect.ts'
const w = new Wetness()
w.rain = true
for (let i = 0; i < 30 * 10; i++) w.update(0.1)
assert.ok(w.value > 0.99, `soaked after 30 s: ${w.value}`)
w.rain = false
for (let i = 0; i < 300; i++) w.update(0.1)
assert.ok(w.value > 0.8, 'still wet 30 s after the rain stops')
for (let i = 0; i < 2000; i++) w.update(0.1)
assert.equal(w.value, 0)
const m = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.9 })
applyWet([m], 1)
assert.ok(Math.abs(m.roughness - 0.9 * WET.smooth) < 1e-9)
assert.ok(m.color.r < 0.25 && m.color.r > 0.1)
applyWet([m], 0)
assert.equal(m.roughness, 0.9)
// reflection probe choice: nearest covering probe, none outside
const ps = [{ at: new THREE.Vector3(0, 0, 0), radius: 20 }, { at: new THREE.Vector3(15, 0, 0), radius: 8 }]
assert.equal(probeFor(ps, new THREE.Vector3(13, 0, 1)), ps[1])
assert.equal(probeFor(ps, new THREE.Vector3(-5, 0, 0)), ps[0])
assert.equal(probeFor(ps, new THREE.Vector3(0, 0, 40)), null)
// wet hands: held for handSeconds, dry over handDry; a new wetting restarts the hold; blood beats rain
const h = new WetHands()
assert.equal(h.update(1), 0)
h.wet('rain')
assert.equal(h.update(WET.handSeconds - 1), WET.handSources.rain)
const mid = h.update(1 + WET.handDry / 2)
assert.ok(Math.abs(mid - WET.handSources.rain / 2) < 1e-6, `drying ${mid}`)
assert.equal(h.update(WET.handDry), 0)
h.wet('blood'); h.update(1); h.wet('rain')
assert.equal(h.update(0.1), WET.handSources.blood, 'rain does not dry off blood-wet hands')
console.log('wet tests passed')
