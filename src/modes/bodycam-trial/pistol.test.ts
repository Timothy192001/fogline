import assert from 'node:assert/strict'
import { pistolAction, pistolPose } from './pistolMotion.ts'

const ready = Object.freeze({ ammo: 11, reloadRemaining: 0, reloadTime: 1.25 })
const rest = pistolAction(ready, Infinity)
const shot = pistolAction(ready, 0)
assert.equal(shot.flash, 1)
assert.ok(shot.slide > 0 && shot.kick > 0)
assert.equal(pistolAction(ready, 0.065).flash, 0)
assert.equal(pistolAction(ready, 0.09).slide, 0)
assert.ok(pistolAction(ready, 0.09).kick > 0)
assert.deepEqual(pistolAction(ready, 0.2), rest)

function reload(fraction: number, ammo: number, reloadTime = 1.25) {
  return pistolAction({ ammo, reloadTime, reloadRemaining: (1 - fraction) * reloadTime }, Infinity)
}

// Only an empty pistol locks back. Release after insertion and before the
// host refills the magazine. A partial reload never racks the slide.
assert.equal(reload(0, 0).slide, shot.slide)
assert.equal(reload(0.72, 0).slide, shot.slide)
assert.equal(reload(0.72, 0).magazine, 0)
assert.equal(reload(0.82, 0).slide, 0)
assert.deepEqual(reload(1, 12), rest)
assert.ok(reload(0.4, 4).magazine > 300)
assert.ok(reload(0.4, 4).lift > 0)
for (let i = 0; i < 100; i++) {
  const t = i / 100
  const a = reload(t, 4)
  assert.equal(a.slide, 0)
  assert.ok(a.magazine >= 0 && a.support >= 0)
  assert.ok(Math.abs(a.magazine - reload(t, 4, 2).magazine) < 1e-8)
  if (t >= 0.44 && t <= 0.7) {
    assert.ok(Math.abs(a.support - a.magazine - 72) < 1e-8)
    assert.equal(a.separate, 0)
    assert.ok(a.magazine <= reload(t - 0.01, 4).magazine)
  }
}

const idle = { stride: 0, speed: 0 }
for (const [fov, aspect] of [[68, 16 / 9], [83, 16 / 9], [98, 390 / 844], [68, 390 / 844]]) {
  const pose = (action: typeof rest, reduced = false) => pistolPose(action, idle, fov, aspect, reduced)
  const held = pose(rest)
  const half = Math.tan(fov * Math.PI / 360)
  const down = held.y / (held.z * half)
  assert.ok(down > 0.45 && down < 0.65)
  assert.ok(held.x > 0 && held.x < -held.z * half * aspect * 0.5)
  assert.ok(pose(shot).pitch > pose(shot, true).pitch && pose(shot, true).pitch > held.pitch)
  assert.ok(pose(reload(0.5, 4)).y > held.y)
  assert.ok(pistolPose(rest, { stride: 1, speed: 3.6 }, fov, aspect, false).y < held.y)
}
