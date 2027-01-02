import assert from 'node:assert/strict'
import { CHEST_CAMERA as C, advanceCamera, cameraPose, startCamera, turnSpring } from './cameraMotion.ts'

const still = { yaw: 0, pitch: 0, stride: 0, speed: 0 }
const rad = Math.PI / 180
const near = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`)

// A quarter turn followed by a hard reversal. The lens can turn immediately
// but the mount must travel through level instead of snapping to the other side.
for (const sign of [-1, 1]) {
  const dt = 1 / 60
  let m = startCamera(still), roll = 0, side = 0
  for (let i = 1; i <= 60; i++) {
    const yaw = sign * (i <= 7 ? 90 : -45) * rad
    const before = m
    m = advanceCamera(m, { ...still, yaw }, dt)
    assert.deepEqual(m.yaw, turnSpring(before.yaw, yaw, dt, C.yawFrequency))
    const p = cameraPose(m, 0, false)
    const lateral = p.x * Math.cos(p.yaw) - p.z * Math.sin(p.yaw)
    assert.ok(Math.abs(p.roll - roll) < 5.2 * rad)
    assert.ok(Math.abs(lateral - side) < 0.027)
    assert.ok(Math.abs(p.roll) <= C.maxBank)
    near(cameraPose(m, 0, true).roll, 0.16 * p.roll)
    if (i === 1) assert.ok(sign * p.roll > 0 && sign * p.roll < rad)
    if (i === 8) assert.ok(sign * p.roll > 7 * rad)
    if (i === 15) assert.ok(sign * p.roll < -8 * rad)
    roll = p.roll
    side = lateral
  }
  near(roll, 0, 0.00001)
  near(side, 0, 0.00001)
}

// Match a fine-grained sweep at common instants, including a direction
// change and a wrap across pi. The input covers the same arc every time.
function sweep(hz: number, wrap: boolean) {
  let m = startCamera(still)
  const samples: number[] = []
  for (let i = 1; i <= hz; i++) {
    const yaw = 7 * Math.min(i / hz, 1 - i / hz)
    m = advanceCamera(m, { ...still, yaw: wrap && yaw > Math.PI ? yaw - 2 * Math.PI : yaw }, 1 / hz)
    if (i % (hz / 6) === 0) samples.push(cameraPose(m, 0, false).roll)
  }
  return samples
}
const reference = sweep(960, false)
for (const hz of [30, 60, 90, 120, 144, 240]) {
  const samples = sweep(hz, true)
  samples.forEach((roll, i) => near(roll, reference[i], 0.01 * rad))
}
