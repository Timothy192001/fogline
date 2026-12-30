import assert from 'node:assert/strict'
import {
  RELOAD, TACTICAL, WEAPON, Recoil, WeaponAnimator, flashCurve, glowCurve, magDrop, pose,
  reloadEvents, reloadFrame, rng, slideCycle,
} from './handling.ts'
import { BRASS, advanceCase, advancePuff, blast, eject, puffLook, type Aim } from './particles.ts'
import { budget, finishTile, type Finish } from './finish.ts'
import { bounceTimes, pistolReport, reloadSound, shellCasing } from './audio.ts'

const near = (x: number, y: number, tolerance = 1e-7) => assert.ok(Math.abs(x - y) < tolerance, `${x} vs ${y}`)

// Same shot seed, same camera-space impulse at phone and desktop frame rates.
function kick(rate: number) {
  const r = new Recoil(), out = pose()
  r.fire(rng(90))
  for (let n = 0; n < rate / 30; n++) r.step(1 / rate, out)
  const peak = { ...out }
  for (let n = 0; n < rate; n++) r.step(1 / rate, out)
  for (const v of Object.values(out)) near(v, 0, 1e-6)
  return peak
}
const phone = kick(30), desktop = kick(120)
assert.ok(phone.pitch > 0.05 && phone.z > 0.01)
near(phone.pitch, desktop.pitch)
near(phone.z, desktop.z)
assert.equal(flashCurve(0), 1)
assert.equal(flashCurve(0.06), 0)
assert.ok(glowCurve(0.06) > 0)
assert.equal(slideCycle(WEAPON.slideBack, false), 1)
assert.equal(slideCycle(1, false), 0)
assert.equal(slideCycle(1, true), WEAPON.slideLock)

for (const empty of [false, true]) {
  const beats = empty ? RELOAD : TACTICAL
  assert.equal(reloadFrame(beats.release, empty, 1.25).drop, 0)
  assert.ok(magDrop(0.32).along > magDrop(0.12).along)
  assert.equal(reloadFrame(0, empty, 1.25).slide, empty ? WEAPON.slideLock : 0)
  assert.equal(reloadFrame(1, empty, 1.25).slide, 0)
  const seat = reloadFrame(beats.seat, empty, 1.25)
  assert.ok(seat.mag && Math.abs(seat.mag.y) < 0.01)
  const events = reloadEvents(0, 1, empty)
  assert.equal(events.includes('rack'), empty)
  assert.deepEqual([...reloadEvents(0, beats.release, empty), ...reloadEvents(beats.release, 1, empty)], events)
}
for (const aspect of [390 / 844, 844 / 390]) {
  const animator = new WeaponAnimator(44)
  const weapon = { shots: 11, ammo: 1, reloadRemaining: 0, reloadTime: 1.25 }
  const input = { weapon, aspect, speed: 0, stride: 0, yaw: 0, pitch: 0, extend: false, fov: 68 }
  assert.equal(animator.update(0, input).shotId, 0)
  weapon.shots++
  weapon.ammo--
  const f = animator.update(0.016, input)
  assert.deepEqual(f.events, ['shot'])
  assert.ok(f.gun.y < 0 && f.gun.z < 0 && f.trigger > 0)
  assert.deepEqual(animator.update(0.016, input).events, [])
  weapon.reloadRemaining = 1.25
  animator.update(0.016, input)
  weapon.reloadRemaining = 0
  weapon.ammo = 12
  assert.deepEqual(animator.update(0.075, input).events, reloadEvents(0, 1, true))
  assert.equal(f.slide, 0)
  weapon.shots = 0
  assert.deepEqual(animator.update(0.016, input).events, [])
  weapon.shots++
  assert.deepEqual(animator.update(0.016, input).events, ['shot'])
}

const aim: Aim = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }
function path(rate: number) {
  const c = eject([8, 5.2, -26], aim, { x: 1, z: 0 }, rng(9))
  assert.ok(c.velocity[0] > 2 && c.velocity[1] > 0)
  for (let n = 0; n < rate * 3; n++) advanceCase(c, 4, 1 / rate)
  assert.equal(c.resting, true)
  near(c.at[1], 4 + BRASS.radius)
  assert.ok(c.at[0] > 8 && c.at[2] < -24)
  return c.at
}
assert.deepEqual(path(30), path(120))
const smoke = () => blast([0, 2, -30], [0, 2, -29.8], aim, rng(99))
const a = smoke(), b = smoke()
assert.equal(a.length, 5)
for (const [i, p] of a.entries()) {
  advancePuff(p, 0.3)
  for (let j = 0; j < 9; j++) advancePuff(b[i], 1 / 30)
  p.at.forEach((x, j) => near(x, b[i].at[j]))
  assert.ok(puffLook(p).opacity > 0 && puffLook(p).radius > p.size)
  assert.equal(advancePuff(p, 3), false)
}

for (const finish of ['walnut', 'blued', 'brass', 'mud', 'grime', 'polymer'] as Finish[]) {
  const tile = finishTile(finish, 'low')
  assert.ok(tile.side <= 512)
  assert.equal(tile.color.length, tile.side ** 2 * 4)
  assert.deepEqual(tile, finishTile(finish, 'low'))
  const channel = (c: number) => new Set(tile.surface.filter((_, i) => i % 4 === c))
  assert.ok(channel(0).size > 2 && channel(1).size > 2)
  assert.equal(channel(2).has(0), finish !== 'brass' && finish !== 'blued')
  if (finish === 'grime') assert.ok(tile.color.some((v, i) => i % 4 === 3 && v === 0))
}
assert.deepEqual(budget('auto'), budget('low'))
assert.ok(budget('high').smoke > budget('low').smoke)
for (const sr of [22050, 48000]) {
  const samples = [pistolReport(sr, 31), shellCasing(sr, 31),
    ...(['reach', 'release', 'clatter', 'seat', 'slide'] as const).map(k => reloadSound(sr, k, 31))]
  for (const data of samples) {
    assert.ok(data.every(x => Number.isFinite(x) && Math.abs(x) <= 1))
    assert.ok(data.some(x => Math.abs(x) > 0.25))
    near(data[data.length - 1], 0)
  }
  assert.deepEqual(samples[0], pistolReport(sr, 31))
  const alternate = pistolReport(sr, 32)
  assert.ok(samples[0].some((x, i) => x !== alternate[i]))
}
const hits = bounceTimes(1, 0.45, 3)
assert.ok(hits[0] > 0 && hits[1] - hits[0] > hits[2] - hits[1])
