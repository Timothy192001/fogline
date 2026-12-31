import assert from 'node:assert/strict'
import { pose } from '../../shared/arsenal/handling.ts'
import { advanceCamera, cameraPose, fireCamera, startCamera } from '../bodycam-trial/cameraMotion.ts'
import { TrenchMount } from './mount.ts'

const still = { yaw: 0, pitch: 0, speed: 0, stride: 0 }
const axes = ['x', 'y', 'z', 'roll', 'yaw', 'pitch'] as const

// Compare actual trial gait samples over four strides, including the second
// harmonic at a run. Check each axis so roll can't hide a vertical spike.
function measure(speed: number, hz: number) {
  const mount = new TrenchMount()
  const player = { ...still, speed }
  let motion = startCamera(player)
  const before = pose(), after = pose()
  for (let i = 1; i <= Math.ceil(4 * 1.8 * hz / speed); i++) {
    player.stride = i * speed / hz
    motion = advanceCamera(motion, player, 1 / hz)
    const raw = cameraPose(motion, player.stride, false)
    const offset = mount.step(raw, 0, 0, i / hz, 1 / hz, false)
    for (const axis of axes) {
      before[axis] += raw[axis] ** 2
      after[axis] += offset[axis] ** 2
    }
  }
  for (const axis of axes) {
    const ratio = Math.sqrt(after[axis] / before[axis])
    assert.ok(ratio > 0.08 && ratio < 0.46, `${speed} m/s at ${hz} Hz, ${axis} ratio ${ratio}`)
  }
}
for (const speed of [1.25, 1.85, 3.6]) {
  for (const hz of [30, 60, 144]) measure(speed, hz)
}

// Drive the Trial and the mount together. Compare with the same mount fed
// full walking speed, keeping footfall timing and breathing identical.
function travel(speed: number, hz: number, mode: 'full' | 'carry' | 'aim' | 'reduced') {
  const mount = new TrenchMount()
  const dt = 1 / hz, reduced = mode === 'reduced'
  const rms = pose()
  let motion = startCamera(still)
  let lastY = 0, lastRoll = 0, verticalRate = 0, rollRate = 0
  for (let i = 1; i <= 6 * hz; i++) {
    const stride = i * dt * speed
    const pace = mode === 'full' ? speed : mount.gaitSpeed(speed, mode === 'aim', dt)
    motion = advanceCamera(motion, { ...still, speed: pace, stride }, dt)
    const raw = cameraPose(motion, stride, reduced)
    const offset = mount.step(raw, 0, 0, i * dt, dt, reduced)
    if (i > hz) {
      for (const axis of axes) rms[axis] += offset[axis] ** 2
      verticalRate = Math.max(verticalRate, Math.abs(offset.y - lastY) / dt)
      rollRate = Math.max(rollRate, Math.abs(offset.roll - lastRoll) / dt)
    }
    lastY = offset.y
    lastRoll = offset.roll
  }
  for (const axis of axes) rms[axis] = Math.sqrt(rms[axis] / (5 * hz))
  return { rms, verticalRate, rollRate }
}

for (const hz of [30, 60, 144]) {
  for (const speed of [1.85, 3.6]) {
    const full = travel(speed, hz, 'full')
    const carry = travel(speed, hz, 'carry')
    const reduced = travel(speed, hz, 'reduced')
    for (const axis of axes) {
      const ratio = carry.rms[axis] / full.rms[axis]
      assert.ok(ratio > 0.35 && ratio < 0.68, `${axis} at ${speed} m/s, ${hz} Hz: ${ratio}`)
      assert.ok(reduced.rms[axis] < carry.rms[axis] * 0.2)
    }
    // Bound fast changes as well as total travel. A single sharp step
    // could otherwise disappear in a five-second average.
    assert.ok(carry.verticalRate < 0.16 && carry.rollRate < 0.1)
  }
  const hip = travel(1.25, hz, 'carry')
  const aimed = travel(1.25, hz, 'aim')
  for (const axis of axes) assert.ok(aimed.rms[axis] < hip.rms[axis] * 0.75)
}

const zero = pose()
// Raising and lowering the rifle must ease both the stride and the
// breathing without resetting their phase, even after a long frame.
{
  const mount = new TrenchMount()
  const carry = mount.gaitSpeed(1.25, false, 0)
  const breath = mount.step(zero, 0, 0, 1, 0, false).y
  const raising = mount.gaitSpeed(1.25, true, 0.075)
  const steady = mount.gaitSpeed(1.25, true, 1)
  assert.ok(steady < raising && raising < carry)
  const held = mount.step(zero, 0, 0, 1, 0, false).y
  assert.ok(held > 0 && held < breath * 0.5)
  const lowering = mount.gaitSpeed(1.25, false, 0.075)
  assert.ok(steady < lowering && lowering < carry)
  assert.ok(Math.abs(mount.gaitSpeed(1.25, false, 2) - carry) < 0.0001)
}

{
  const mount = new TrenchMount()
  const breath = mount.step(zero, 0, 0, 1, 1 / 60, false)
  assert.ok(breath.y > 0 && breath.y < 0.002 && breath.pitch < 0.0015)
  assert.deepEqual(mount.step(zero, 0, 0, 1, 1 / 60, true), zero)
  const start = pose(0.05, 0.04, 0.01, 0.01, 0.01, 0.04)
  const peak = mount.step(start, 0, 0, 0, 1 / 60, false).x
  assert.ok(peak > 0 && peak < 0.005)
  const next = mount.step(zero, 0, 0, 0, 1 / 60, false).x
  assert.ok(next > 0 && next < peak, 'no snap when hitting a wall')
  for (let i = 0; i < 30; i++) mount.step(zero, 0, 0, 0, 1 / 60, false)
  assert.ok(mount.step(zero, 0, 0, 0, 0, false).x < 0.00001)
}

// A pan across the +/- pi boundary takes the short way.
{
  const mount = new TrenchMount()
  mount.step(zero, Math.PI - 0.01, 0, 0, 0, false)
  const turn = mount.step(zero, -Math.PI + 0.01, 0, 0, 1 / 60, false)
  assert.ok(turn.yaw < 0 && turn.yaw > -0.02)
}

// A trigger press has exactly the Trial's recoil, even on a long frame,
// with the push back along the view axis. No residual after recovery.
for (const dt of [1 / 144, 1 / 60, 0.075]) {
  const mount = new TrenchMount()
  const yaw = Math.PI / 2
  const aim = { ...still, yaw }
  mount.fire(1)
  let motion = fireCamera(startCamera(aim), 1)
  for (let t = 0; t < 0.45; t += dt) {
    motion = advanceCamera(motion, aim, dt)
    const expected = cameraPose(motion, 0, false)
    expected.yaw -= yaw
    const out = mount.step(zero, yaw, 0, 0, dt, false)
    for (const axis of axes) assert.ok(Math.abs(expected[axis] - out[axis]) < 1e-9)
  }
}

function impact(distance: number, reduced = false) {
  const mount = new TrenchMount()
  mount.blast(1, distance, 1)
  const y = mount.step(zero, 0, 0, 0, 0.055, reduced).y
  for (let i = 0; i < 40; i++) mount.step(zero, 0, 0, 0, 1 / 60, reduced)
  assert.deepEqual(mount.step(zero, 0, 0, 0, 0, reduced), zero)
  return Math.abs(y)
}
assert.ok(impact(5) > 0.02 && impact(1200) < 0.002 && impact(5, true) < 0.003)
console.log('bodycam trench warfare camera motion tests passed')
