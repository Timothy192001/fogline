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
assert.deepEqual(pistolAction(ready, 0.2), { ...rest, point: 1 })
assert.deepEqual(pistolAction(ready, 0.66), rest)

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

// Transform the centre of the hall three metres out into the pistol's
// frame (inverse YXZ). The model's bore runs down -Z at (0, 19) mm.
function boreError({ x, y, z, pitch, yaw, roll }: ReturnType<typeof pistolPose>) {
  const right = -x * Math.cos(yaw) + (3000 + z) * Math.sin(yaw)
  const back = -x * Math.sin(yaw) - (3000 + z) * Math.cos(yaw)
  const up = -y * Math.cos(pitch) + back * Math.sin(pitch)
  return Math.hypot(right * Math.cos(roll) + up * Math.sin(roll),
    up * Math.cos(roll) - right * Math.sin(roll) - 19)
}

for (const [fov, aspect] of [[83, 16 / 9], [98, 390 / 844], [68, 390 / 844]]) {
  for (const reduced of [false, true]) {
    for (let i = 0; i < 24; i++) {
      const runner = { speed: 3.6, stride: i * 1.8 / 24 }
      const pose = (age: number) => pistolPose(pistolAction(ready, age), runner, fov, aspect, reduced)
      const fired = pose(0), carried = pose(Infinity)
      assert.ok(boreError(fired) < 1 && fired.y < -100)
      assert.ok(pose(0.024).pitch > fired.pitch && pose(0.075).pitch > fired.pitch)
      assert.ok(boreError(pose(0.16)) < 1 && boreError(pose(0.34)) < 1)
      assert.ok(pose(0.34).pitch > pose(0.5).pitch && pose(0.5).pitch > carried.pitch)
      assert.deepEqual(pose(0.66), carried)
    }
  }
}

// On release of sprint, pass directly back to the walking pose. A reload
// takes the wrists out of the firing stance as the pistol lifts.
for (const speed of [1.85, 2, 2.4, 2.8, 3.2, 3.6]) {
  const player = { speed, stride: 0.5 }
  const pose = (a: typeof rest) => pistolPose(a, player, 83, 16 / 9, false)
  assert.ok(pose(shot).yaw <= 0.09)
  assert.deepEqual(pose(pistolAction({ ...ready, reloadRemaining: 0.75 }, 0.2)), pose(reload(0.4, ready.ammo)))
}
