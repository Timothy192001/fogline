import assert from 'node:assert/strict'
import { haloFalloff, haloRadius, lampGain, shadeCoverage, shadeOf, shadeProfile, visibleHall } from './lampHalos.ts'

const trial = { name: 'Trial corridor', visible: true }
const hall = { name: 'Asylum corridor', visible: false }
const ward = { name: 'Asylum', visible: false }
const clutter = { name: 'Asylum lit', visible: true }
const roots = [trial, clutter, hall, ward]
assert.equal(visibleHall(roots), trial)
hall.visible = true
assert.equal(visibleHall(roots), hall)
assert.equal(visibleHall(roots.slice().reverse()), hall)
trial.visible = false
ward.visible = true
assert.equal(visibleHall(roots), ward)
assert.equal(visibleHall(roots.filter(root => root !== ward)), hall)
hall.visible = ward.visible = false
assert.equal(visibleHall(roots), undefined)
trial.visible = true
assert.equal(visibleHall(roots), trial)

const warm = { type: 'PointLight', color: { r: 1, g: 0.52, b: 0.19 }, distance: 4.2 }
const wall = shadeProfile(hall.name, warm)!
assert.equal(wall.width, 0.26)
assert.equal(shadeProfile(trial.name, { ...warm, distance: 3.5 })?.width, 0.30)
const desk = shadeProfile(ward.name, { ...warm, distance: 4.8 })!
assert.equal(desk.width, 0.472)
assert.equal(1.66 + desk.rise, 1.68)
const upper = shadeProfile(ward.name, { ...warm, distance: 4.55 })!
assert.ok(Math.abs(4.216 + upper.rise - 4.14) < 1e-6)
assert.equal(shadeProfile(ward.name, { ...warm, distance: 5.1 }), undefined) // chandelier
assert.equal(shadeProfile(hall.name, { ...warm, distance: 10 }), undefined) // muzzle
assert.equal(shadeProfile('Scene', warm), undefined)
assert.equal(shadeProfile(hall.name, { ...warm, color: { r: 0.8, g: 0.9, b: 1 } }), undefined)
for (const distance of [19, 17, 4.2]) {
  assert.equal(shadeProfile(hall.name, { ...warm, type: 'SpotLight', distance }), undefined)
}

// The pleated sconces are plain buffer geometry, not cylinders. The lamp must
// find its own shade whatever it is made of, and never a glow laid over it.
const at = { x: -1.93, y: 2.13, z: -5.6 }
const cloth = { isMeshBasicMaterial: true, transparent: false }
const pleated = { name: 'pleated', isMesh: true, position: { ...at }, material: cloth, geometry: { type: 'BufferGeometry' } }
const others = [
  { ...pleated, name: 'light', isMesh: false, material: undefined },
  { ...pleated, name: 'core', material: { ...cloth, transparent: true } },
  { ...pleated, name: 'lit wall', material: { transparent: false } },
  { ...pleated, name: 'next lamp', position: { ...at, z: -3.25 } },
]
assert.equal(shadeOf([...others, pleated], at), pleated)
assert.equal(shadeOf(others, at), undefined)
const plain = { ...pleated, name: 'plain', geometry: { type: 'CylinderGeometry' } }
assert.equal(shadeOf([plain], at), plain)

// Starting on a sag must not reset the exposure. No time-smoothed tail on blackout.
for (const level of [0.25, 1, 0.85, 0, 0.5]) {
  for (const lamp of [desk, upper, wall]) {
    assert.ok(Math.abs(lampGain(lamp.power * level, lamp.power) - level) < 1e-6)
  }
}
assert.equal(lampGain(-1, wall.power), 0)
assert.equal(lampGain(NaN, desk.power), 0)
assert.equal(lampGain(100, desk.power), 1.25)

// Move a jamb over the shade. Once it covers all the cloth, even the
// exposed portion of the much wider halo must contribute nothing.
const pan = [-0.6, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3, 0.6].map(edge =>
  shadeCoverage(desk.width, x => x > edge * desk.width))
assert.deepEqual(pan, [1, 6 / 7, 5 / 7, 4 / 7, 3 / 7, 2 / 7, 1 / 7, 0])
assert.equal(shadeCoverage(wall.width, (_, y) => y > 0), 3 / 7)
assert.equal(shadeCoverage(wall.width, () => true), 1)
assert.equal(shadeCoverage(wall.width, () => false), 0)

assert.equal(haloFalloff(0), 1)
assert.ok(haloFalloff(0.5) > 0.35)
assert.ok(haloFalloff(1) < 0.12)
assert.ok(haloRadius >= 2 && haloRadius <= 3)
for (let i = 1; i <= 300; i++) {
  assert.ok(haloFalloff(i / 100) <= haloFalloff((i - 1) / 100))
}
assert.equal(haloFalloff(haloRadius), 0)
assert.equal(haloFalloff(3), 0)
console.log('bodycam lamp halo tests passed')
