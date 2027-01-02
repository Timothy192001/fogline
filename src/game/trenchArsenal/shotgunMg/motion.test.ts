import assert from 'node:assert/strict'
import { GUNS } from '../../rules/guns.ts'
import { ShoulderRecoil } from '../recoil.ts'
import { trenchGuns } from '../registry.ts'
import '../guns/shotgun.ts'
import '../guns/mg.ts'
import '../shotgunMg.register.ts'
import { boltTravel, detail, gateLift, PanAction, spindleZ } from './motion.ts'

// Loading the registrations in node must leave the mesh module unloaded.
for (const id of ['shotgun', 'mg']) {
  assert.equal(trenchGuns.decorators(id).length, 1)
  const profile = trenchGuns.profile(id)!
  assert.equal(profile.wear.wood?.finish, 'walnut')
  assert.ok(profile.worldBrass && profile.flash)
}
assert.equal(trenchGuns.decorators('rifle').length, 0)
assert.equal(trenchGuns.profile('shotgun')!.recoil.mass, 3.6)

assert.equal(boltTravel(0), 0)
assert.equal(boltTravel(0.085), 0.081)
assert.ok(boltTravel(0.041) > 0 && boltTravel(0.041) < boltTravel(0.07))
assert.equal(gateLift(true, 0), 0)
assert.equal(gateLift(true, -0.022), 0.5)
assert.equal(gateLift(true, -0.05), 1)
assert.equal(gateLift(false, -0.05), 0, 'hide or interrupt closes the gate')

const pan = new PanAction()
pan.step(0, true, 0.35, true, 0)
assert.equal(pan.charge, 0)
pan.step(-0.25, true, 0.35, true, 0)
assert.equal(pan.lift, 1)
pan.step(-0.25, false, 0.35, true, 0)
assert.equal(pan.charge, 0)
pan.step(-0.05, true, 0.35, true, 0)
assert.ok(pan.charge > 0 && pan.charge < 1)
for (let i = 0; i < 2; i++) {
  pan.step(0, true, 0.35, true, 0)
  assert.equal(pan.charge, 1)
  assert.equal(pan.twist, 0)
}
pan.step(0, true, 0.2, true, 0)
assert.ok(pan.charge < 1 && pan.charge > 0)
pan.step(0, true, 0, true, 0)
assert.equal(pan.charge, 0)
pan.step(-0.25, false, 0.35, true, 0)
pan.step(0, true, 0.35, false, 0)
pan.step(0, true, 0.35, true, 0)
assert.equal(pan.charge, 0, 'interrupted exchange cannot cock on a later roll')

for (let i = 0; i <= GUNS.mg.mag; i++) {
  const angle = i * 2 * Math.PI / GUNS.mg.mag
  pan.step(0, true, 0, true, angle)
  const c = Math.cos(angle), s = Math.sin(angle)
  assert.ok(Math.abs(c * pan.x + s * pan.z) < 1e-12)
  assert.ok(Math.abs(-s * pan.x + c * pan.z - spindleZ) < 1e-12)
}

const full = detail('high', false)
for (const reduced of [detail('auto', false), detail('low', false), detail('high', true)]) {
  assert.ok(reduced.pan < full.pan && reduced.ribs < full.ribs && reduced.fins < full.fins)
}

function burst(ads: number) {
  const spring = new ShoulderRecoil(17)
  const spec = trenchGuns.profile('mg')!.recoil
  assert.equal(spec.mass, 12)
  let peak = 0
  for (let i = 0; i < 12; i++) {
    spring.fire(spec, ads, 1)
    for (let j = 0; j < 11; j++) peak = Math.max(peak, spring.step(GUNS.mg.interval / 11).pitch)
  }
  for (let i = 0; i < 180; i++) spring.step(1 / 60)
  assert.ok(Math.abs(spring.out.pitch) < 0.001 && Math.abs(spring.out.z) < 0.001)
  return peak
}
const hip = burst(0)
assert.ok(hip > 0.05 && hip < 0.17)
assert.ok(burst(1) < hip)
