import assert from 'node:assert/strict'
import { CarbineMotion, spec, type State } from './motion.ts'

function state(): State {
  return {
    player: { speed: 0, stride: 0, yaw: 0, pitch: 0 },
    weapon: { ammo: spec.capacity, shots: 0, reloadTime: spec.reloadTime, reloadRemaining: 0 },
  }
}

assert.equal(spec.capacity, 20)
assert.equal(spec.interval, .18)
assert.equal(spec.reloadTime, 1.9)
assert.ok(spec.falloffEnd >= 35 && spec.spread < .01 && !spec.automatic)

function kick(reduced: boolean) {
  const m = new CarbineMotion(), s = state()
  s.weapon.shots++
  s.weapon.ammo--
  assert.ok(m.fire(s))
  assert.equal(m.fire(s), false)
  m.update(.025, s, 2, 95, reduced)
  assert.equal(m.bolt, 1)
  assert.ok(m.trigger > .5)
  const peak = m.gun.pitch
  m.update(.075, s, 2, 95, reduced)
  assert.equal(m.bolt, 0)
  assert.equal(m.trigger, 0)
  m.update(.08, s, 2, 95, reduced)
  assert.ok(m.gun.pitch < 0)
  s.weapon.shots++
  s.weapon.ammo = 0
  assert.ok(m.fire(s))
  m.update(.1, s, 2, 95, reduced)
  assert.equal(m.bolt, .9)
  return peak
}
const peak = kick(false)
assert.ok(peak > .02 && peak < .06)
assert.ok(kick(true) < peak * .45)

for (const empty of [true, false]) {
  const s = state(), m = new CarbineMotion()
  s.weapon.ammo = empty ? 0 : 6
  function frame(u: number) {
    s.weapon.reloadRemaining = (1 - u) * spec.reloadTime
    m.update(.016, s, 844 / 390, 95, false)
  }
  frame(0)
  const initial = m.hand.slice()
  assert.equal(m.indexReach, 0)
  frame(.073)
  assert.equal(m.indexReach, 1)
  assert.ok(m.release < 1e-8)
  frame(.12)
  assert.equal(m.indexReach, 1)
  assert.equal(m.release, 1)
  assert.ok(m.seated && m.drop < 0)
  frame(.19)
  assert.ok(!m.seated && m.drop > 0)
  frame(.38)
  assert.equal(m.release, 0)
  assert.equal(m.indexReach, 1)
  assert.ok(m.seated && m.hold === 1 && m.mag[1] < -.2)
  frame(.492)
  assert.ok(Math.abs(m.mag[0]) < 1e-8 && m.mag[1] < -.08)
  frame(.6)
  assert.deepEqual(m.mag.slice(0, 3), [0, 0, 0])
  assert.equal(m.bolt, empty ? .9 : 0)
  frame(.71)
  const contact = m.hand[2]
  frame(.795)
  assert.equal(m.indexReach, 1)
  assert.equal(m.hold, 0)
  assert.equal(m.handle, empty ? 1 : 0)
  assert.equal(m.bolt, m.handle)
  if (empty) assert.ok(Math.abs(m.hand[2] - contact - .071) < 1e-6)
  frame(.86)
  assert.equal(m.bolt, 0)
  assert.equal(m.handle, 0)
  s.weapon.ammo = spec.capacity
  frame(1)
  assert.equal(m.indexReach, 0)
  assert.ok(m.seated && m.drop < 0)
  assert.deepEqual(m.hand, initial)
}

// Check the projected top of the front sight as well as the grip. Portrait
// should leave more room for the beam above the muzzle even at peak kick.
function sight(aspect: number, fov: number) {
  const m = new CarbineMotion(), s = state()
  s.weapon.shots++
  m.fire(s)
  m.update(.032, s, aspect, fov, false)
  const { y, z, pitch } = m.gun
  assert.ok(z < -.27 && y < -.14)
  return (y + .084 * Math.cos(pitch) + .414 * Math.sin(pitch)) / ((.414 - z) * Math.tan(fov * Math.PI / 360))
}
const wide = sight(844 / 390, 95)
assert.ok(wide < -.05)
assert.ok(sight(390 / 844, 98) < wide - .07)
