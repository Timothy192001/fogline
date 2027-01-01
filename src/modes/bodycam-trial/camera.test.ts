import assert from 'node:assert/strict'
import { fitFov } from '../../engine/orient.ts'
import {
  CHEST_CAMERA as C, advanceCamera, barrelNdc, cameraPose, fireCamera,
  recoilEnvelope, startCamera, strikeCamera, turnSpring, walkBob,
} from './cameraMotion.ts'

function close(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should be within ${tolerance} of ${expected}`)
}

const idle = { yaw: 0, pitch: 0, stride: 0, speed: 0 }
const rest = startCamera(idle)

// Two footfalls per left/right cycle. Same vertical arc on opposite sides,
// passing through the middle twice with opposing vertical slopes vs lateral.
{
  const d = C.strideLength, v = C.walkSpeed
  const at = (fraction: number) => walkBob(fraction * d, v)
  close(at(0).side, at(0.5).side)
  close(at(0).up, at(0.5).up)
  close(at(0.125).side, -at(0.625).side)
  close(at(0.125).up, at(0.625).up)
  close(at(0.25).roll, -at(0.75).roll)
  assert.ok(at(0.25).side > 0.05 && at(0.125).up - at(0.375).up > 0.08)
  for (const x of Object.values(walkBob(0.4, 0))) close(x, 0)
  assert.ok(walkBob(d / 4, 0.5).side < at(0.25).side)
  assert.ok(walkBob(d / 4, 3.6).side > at(0.25).side)
  assert.ok(walkBob(d / 4, 30).side < 0.09)
  // Quarter-turn takes the sideways sway onto the world Z axis.
  const pose = cameraPose(startCamera({ ...idle, speed: v, yaw: Math.PI / 2 }), d / 4, false)
  close(pose.z, -at(0.25).side)
  const stopped = advanceCamera(startCamera({ ...idle, speed: v }), idle, 1)
  close(cameraPose(stopped, d / 4, false).x, 0, 1e-6)
}

// Exact critical damping for both constant and linearly changing targets.
{
  const spring = { target: 0, offset: -1, velocity: 0 }
  const halfway = turnSpring(spring, 0, 0.05, 20)
  close(halfway.offset, -2 / Math.E)
  close(halfway.velocity, 20 / Math.E)
  assert.deepEqual(turnSpring(spring, 1, 0, 20), spring)
  const pan = (hz: number) => {
    let m = rest
    for (let i = 1; i <= hz; i++) {
      m = advanceCamera(m, { ...idle, yaw: 2 * i / hz, pitch: -0.5 * i / hz }, 1 / hz)
    }
    return m
  }
  const slow = pan(30), fast = pan(144)
  close(slow.yaw.offset, fast.yaw.offset)
  close(slow.pitch.velocity, fast.pitch.velocity)
  const pose = cameraPose(slow, 0, false)
  assert.ok(pose.yaw < 1.94 && pose.yaw > 1.8 && pose.pitch > -0.5)
  assert.ok(pose.roll > 0.1 && pose.roll < C.maxBank)
  const turned = { ...idle, yaw: 2, pitch: -0.5 }
  const settled = cameraPose(advanceCamera(slow, turned, 0.5), 0, false)
  close(settled.yaw, turned.yaw, 0.0001)
  close(settled.roll, 0, 0.0001)
  const flick = cameraPose(advanceCamera(rest, { ...idle, yaw: -3 }, 0.01), 0, false)
  assert.ok(flick.roll < 0 && flick.yaw <= -3 + C.maxYawLag)
  const seam = turnSpring({ ...rest.yaw, target: Math.PI - 0.01 }, 0.01 - Math.PI, 0.01, 23)
  assert.ok(seam.velocity > 0 && seam.offset > -0.02 && seam.offset < 0)
}

// The first impact punches up, rattles, then leaves only the slower return.
{
  close(recoilEnvelope(0).kick, 0)
  close(recoilEnvelope(C.attack).kick, 1)
  assert.ok(recoilEnvelope(C.attack).shake > 0.5)
  assert.ok(recoilEnvelope(C.shakeTime).kick > 0)
  close(recoilEnvelope(C.shakeTime).shake, 0)
  assert.deepEqual(recoilEnvelope(C.recovery), { kick: 0, shake: 0 })
  const shot = fireCamera(rest, 1)
  const peak = advanceCamera(shot, idle, C.attack)
  const first = cameraPose(peak, 0, false)
  assert.ok(first.pitch > 0.065 && first.z > 0)
  assert.ok(Math.abs(first.roll) > 0.005)
  assert.ok(first.yaw * cameraPose(advanceCamera(peak, idle, 0.02), 0, false).yaw < 0)
  close(cameraPose(advanceCamera(shot, idle, 0.075), 0, false).pitch, first.pitch)
  const second = fireCamera(advanceCamera(peak, idle, 0.15 - C.attack), 2)
  const burst = advanceCamera(second, idle, C.attack)
  assert.ok(cameraPose(burst, 0, false).pitch > first.pitch)
  assert.deepEqual(advanceCamera(burst, idle, 0.4), rest)
  assert.equal(rest.shots.length, 0)
}

// A blow drives the wearer the way it was thrown, whichever way they face, and
// wrenches the view after the hand. Then the camera returns to exactly where it was.
{
  const peak = (yaw: number, x: number, z: number, across: number, reduced = false) => {
    const from = { ...idle, yaw }
    const pose = cameraPose(advanceCamera(strikeCamera(startCamera(from), x, z, across), from, C.blowAttack), 0, reduced)
    return { ...pose, yaw: pose.yaw - yaw }
  }
  const front = peak(0, 0, 1, 1), mirrored = peak(0, 0, 1, -1), behind = peak(0, 0, -1, 1)
  close(front.z, C.shove)
  close(front.x, 0)
  assert.ok(front.pitch < -0.04 && front.yaw < -0.08 && front.roll < -0.08)
  assert.ok(mirrored.yaw > 0.08 && mirrored.roll > 0.08)
  assert.ok(behind.pitch > 0.04 && behind.yaw > 0.08)
  close(behind.z, -C.shove)
  const turned = peak(Math.PI / 2, 1, 0, 1) // facing -X, hit from in front
  close(turned.x, C.shove)
  close(turned.pitch, front.pitch)
  close(turned.yaw, front.yaw)
  const gentle = peak(0, 0, 1, 1, true)
  assert.ok(Math.abs(gentle.yaw) < 0.03 && Math.abs(gentle.roll) < 0.035 && Math.abs(gentle.z) < 0.015)
  let m = rest
  for (let i = 0; i < 6; i++) m = strikeCamera(m, 0, 1, 1)
  assert.equal(m.blows.length, 3)
  assert.deepEqual(advanceCamera(advanceCamera(m, idle, 0.01), idle, C.blowRecovery), rest)
}

// Dampen the spring separation, banking, walk and shot without scaling the aim.
{
  const input = { yaw: 0.8, pitch: 0.3, speed: 1.85, stride: 0.3 }
  const m = advanceCamera(rest, input, 0.05)
  const full = cameraPose(m, input.stride, false), reduced = cameraPose(m, input.stride, true)
  close(reduced.yaw - input.yaw, (full.yaw - input.yaw) * 0.16)
  close(reduced.pitch - input.pitch, (full.pitch - input.pitch) * 0.16)
  close(reduced.roll, full.roll * 0.16)
  close(reduced.y, full.y * 0.16)
  const peak = advanceCamera(fireCamera(rest, 1), idle, C.attack)
  const kick = cameraPose(peak, 0, true)
  assert.ok(kick.pitch > 0 && kick.pitch < 0.02 && Math.abs(kick.roll) < 0.004)
}

// The forward projection used by a tracker must undo the sampling warp,
// including on a portrait display. No black border or stretched edge texels.
for (const aspect of [0.45, 0.8, 1, 4 / 3, 16 / 9, 2.4, 32 / 9]) {
  const k = C.barrel(aspect)
  for (const x of [-1, -0.75, 0, 0.4, 1]) {
    for (const y of [-1, 0, 0.6, 1]) {
      const r2 = ((x * aspect) ** 2 + y * y) / (1 + aspect ** 2)
      const scale = (1 - k) / (1 - k * r2)
      assert.ok(scale <= 1 && scale > 0)
      const point = barrelNdc(x * scale, y * scale, aspect)
      close(point.x, x)
      close(point.y, y)
    }
  }
  assert.ok(barrelNdc(0.7, 0, aspect).x > barrelNdc(0.7, 0.7, aspect).x)
}

// On uncapped frames a diagonal ray must follow the stereographic
// half-angle law, independently of the shader's inverse formula.
for (const aspect of [0.45, 1, 4 / 3]) {
  const diagonal = Math.tan(fitFov(C.fov, aspect) * Math.PI / 360) * Math.hypot(aspect, 1)
  for (const fraction of [0.1, 0.5, 0.9]) {
    const angle = Math.atan(fraction * diagonal)
    const expected = Math.tan(angle / 2) / Math.tan(Math.atan(diagonal) / 2)
    const point = barrelNdc(fraction, fraction, aspect)
    close(point.x, expected)
    close(point.y, expected)
  }
}

// A 59° target is now visible at 16:9. Keep the travel of a one-degree
// aim adjustment within 1% of the previous 83° source and 0.24 barrel.
{
  const aspect = 16 / 9
  const ray = (degrees: number, fov: number) =>
    Math.tan(degrees * Math.PI / 180) / (aspect * Math.tan(fov * Math.PI / 360))
  const screenX = (degrees: number) => barrelNdc(ray(degrees, C.fov), 0, aspect).x
  close(screenX(0), 0)
  close(screenX(1) / (ray(1, 83) / 0.76), 1, 0.01)
  assert.ok(screenX(59) < 1 && screenX(61) > 1)
}

// A torso lean rolls a level lens, but hardly twists one pointed at the
// tiles. The mount still travels sideways and the centre ray stays put.
{
  const sweep = (pitch: number, rate: number, hz: number) => {
    let m = startCamera({ ...idle, pitch })
    for (let i = 1; i <= hz; i++) {
      const yaw = rate * i / hz
      m = advanceCamera(m, { ...idle, pitch, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) }, 1 / hz)
    }
    return m
  }
  for (const rate of [-4, 4]) {
    const level = cameraPose(sweep(0, rate, 60), 0, false, 'chest')
    assert.ok(level.roll * Math.sign(rate) > 0.15)
    for (const hz of [15, 30, 60, 144]) {
      for (const pitch of [-1.48, -Math.PI / 3, Math.PI / 3, 1.48]) {
        const m = sweep(pitch, rate, hz)
        const tilted = cameraPose(m, 0, false, 'chest')
        // Shared camera users keep their existing lens-axis bank by default.
        close(cameraPose(m, 0, false).roll, level.roll)
        close(tilted.roll, level.roll * Math.cos(pitch))
        close(cameraPose(m, 0, true, 'chest').roll, tilted.roll * 0.16)
        close(tilted.pitch, pitch)
        close(tilted.yaw, level.yaw)
        close(tilted.x, level.x)
        close(tilted.z, level.z)
      }
    }
  }

  // On a sudden tilt the lean follows the delayed torso. Only turn roll
  // changes. A footfall and a gunshot still shake the same mount.
  const pan = sweep(0, 4, 60)
  const tilt = advanceCamera(pan, { ...idle, yaw: 4 + 4 / 60, pitch: -1.48 }, 1 / 60)
  const before = cameraPose(pan, 0, false, 'chest')
  assert.ok(cameraPose(tilt, 0, false, 'chest').roll > 0.95 * before.roll)
  const stepAndFire = (pitch: number) => {
    const m = advanceCamera(fireCamera(sweep(pitch, 4, 60), 1), { ...idle, yaw: 4, pitch }, C.attack)
    const walking = { ...m, speed: C.walkSpeed }
    return cameraPose(walking, 0.45, false, 'chest').roll - cameraPose({ ...m, shots: [] }, 0, false, 'chest').roll
  }
  close(stepAndFire(-1.48), stepAndFire(0))
}
