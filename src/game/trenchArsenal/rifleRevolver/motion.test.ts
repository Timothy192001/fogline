import assert from 'node:assert/strict'
import { GUNS } from '../../rules/guns.ts'
import { trenchGuns } from '../registry.ts'
import '../guns/rifle.ts'
import '../guns/pistol.ts'
import { chamber, chamberStep, Extractor, stripTravel } from './motion.ts'

const before = ['rifle', 'pistol'].map(id => trenchGuns.profile(id)!)
await import('../rifleRevolver.register.ts')
for (const base of before) {
  const profile = trenchGuns.profile(base.id)!
  assert.equal(trenchGuns.decorators(base.id).length, 1)
  assert.deepEqual(profile.recoil, base.recoil)
  assert.deepEqual(profile.flash, base.flash)
  assert.equal(profile.worldBrass, true)
  assert.equal(profile.wear.steel?.finish, 'blued')
  assert.notEqual(profile.wear.steel?.seed, base.wear.steel?.seed)
}
assert.equal(trenchGuns.decorators('scoped').length, 0)
assert.equal(GUNS.rifle.feed, 'clip')
assert.equal(GUNS.pistol.feed, 'cylinder')

for (let mm = 270; mm >= 30; mm--) {
  const spine = mm + stripTravel(mm / 1000)
  assert.ok(Math.abs(spine - Math.max(90, mm)) < 1e-6)
}
assert.equal(stripTravel(0.03), 60)
assert.equal(stripTravel(0.15), 0)

const count = GUNS.pistol.mag
const slots = Array.from({ length: count }, (_, i) => i)
for (const i of slots) {
  const a = chamber(i), b = chamber((i+1) % count)
  assert.ok(Math.abs(Math.hypot(a.x, a.y) - 11) < 1e-6)
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 10.6)
}

const star = new Extractor()
const empty = () => slots.filter(i => star.offset(i) === null)
const open = (shots: number, y = -0.06) => star.pose(-0.85, chamberStep * shots, y)
const close = (shots: number) => star.pose(0, chamberStep * shots, -0.06)
close(2)
star.pose(-0.58, 2 * chamberStep, -0.06)
assert.ok(star.lift > 8.9)
open(2)
assert.deepEqual(empty(), [4, 5])
close(2) // interrupted before fresh brass
open(2)
assert.deepEqual(empty(), [4, 5])
open(2, 0.03)
const offsets = slots.map(i => star.offset(i))
assert.ok(offsets[4]! > 0 && offsets[5]! > offsets[4]!)
open(2, 0.03)
assert.deepEqual(slots.map(i => star.offset(i)), offsets)
open(2, 0.08)
open(2, -0.06)
assert.deepEqual(slots.map(i => star.offset(i)), [0,0,0,0,0,0])
close(2)
open(8)
assert.deepEqual(empty(), slots)
open(8, 0.08)
close(8)
open(9)
assert.deepEqual(empty(), [3])
