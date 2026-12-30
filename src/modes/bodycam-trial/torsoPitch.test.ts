import assert from 'node:assert/strict'
import { advanceCamera, cameraPose, startCamera } from './cameraMotion.ts'

const still = { pitch: 0, yaw: 0, stride: 0, speed: 0 }
const near = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`)

// The mount turns with the wearer. Looking down brings it closer to the
// floor and out over the boots, looking up draws it back toward the spine.
for (const yaw of [0, Math.PI / 2, -2.1, Math.PI]) {
  for (const pitch of [-1.48, -0.65, 0, 0.65, 1.48]) {
    const m = startCamera({ ...still, pitch, yaw })
    const p = cameraPose(m, 0, false)
    const forward = -p.x * Math.sin(yaw) - p.z * Math.cos(yaw)
    near(p.x * Math.cos(yaw) - p.z * Math.sin(yaw), 0)
    near(p.pitch, pitch)
    near(p.yaw, yaw)
    near(p.roll, 0)
    if (pitch < 0) assert.ok(forward > 0.05 && p.y < -0.025)
    if (pitch > 0) assert.ok(forward < -0.05 && p.y > 0)
    assert.ok(Math.abs(forward) < 0.105 && Math.abs(p.y) < 0.06)
    // The strap stays the same distance from the waist through the arc.
    near(Math.hypot(0.125 + forward, 0.30 + p.y), 0.325)
    const reduced = cameraPose(m, 0, true)
    for (const key of ['x', 'y', 'z'] as const) near(reduced[key], 0.16 * p[key])
  }
}

// The lens can pitch immediately, but the torso follows over several
// frames. A fast reversal must not teleport the mount to the other side.
{
  const down = { ...still, pitch: -1.4 }
  let m = advanceCamera(startCamera(still), down, 1 / 60)
  const first = cameraPose(m, 0, false)
  assert.ok(first.pitch < -1.2 && first.z < 0 && first.z > -0.01)
  m = advanceCamera(m, down, 0.5)
  const low = cameraPose(m, 0, false)
  assert.ok(low.z < -0.08)
  const up = { ...still, pitch: 1.4 }
  m = advanceCamera(m, up, 1 / 60)
  assert.ok(cameraPose(m, 0, false).z < -0.07)
  m = advanceCamera(m, still, 1 / 60)
  m = advanceCamera(m, still, 1)
  near(cameraPose(m, 0, false).z, 0)
}

// Sample a simultaneous tilt and turn through the yaw wrap.
function pan(hz: number) {
  let m = startCamera({ ...still, yaw: 3 })
  for (let i = 1; i <= hz / 2; i++) {
    const yaw = 3 + i / hz
    m = advanceCamera(m, { ...still, pitch: -2 * i / hz, yaw: yaw > Math.PI ? yaw - 2 * Math.PI : yaw }, 1 / hz)
  }
  // Subtract the same turn at level pitch to isolate the torso arc
  // from the lateral bank, which has its own response to frame rate.
  const level = cameraPose({ ...m, pitch: startCamera(still).pitch }, 0, false)
  const tilted = cameraPose(m, 0, false)
  return { x: tilted.x - level.x, y: tilted.y - level.y, z: tilted.z - level.z }
}
const reference = pan(240)
for (const hz of [30, 60, 90, 144]) {
  const p = pan(hz)
  for (const key of ['x', 'y', 'z'] as const) near(p[key], reference[key])
}
