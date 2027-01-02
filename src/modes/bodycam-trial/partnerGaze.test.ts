import assert from 'node:assert/strict'
import { PartnerGaze } from './partnerGaze.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-4, `${a} vs ${b}`)
const face = (yaw: number, y = 0) => ({ x: Math.sin(yaw), y, z: Math.cos(yaw) })

for (const hz of [15, 30, 60, 120]) {
  const dt = 1 / hz
  const gaze = new PartnerGaze()
  // An unopposed sweep keeps the existing neck pose exactly.
  gaze.update(dt, Math.PI, 0.3)
  near(gaze.yaw, 0.3)
  gaze.update(dt, Math.PI, 0)
  near(gaze.yaw, 0)

  // Look across the angle wrap before the arm can follow at 6.2 rad/s.
  const target = face(-Math.PI + 1, -0.4)
  gaze.update(dt, Math.PI, 0, target)
  assert.ok(gaze.yaw > 6.2 * dt && gaze.yaw <= 8.5 * dt)
  assert.ok(gaze.pitch < 0 && gaze.pitch >= -4 * dt)
  for (let i = 0; i < hz; i++) gaze.update(dt, Math.PI, 0, target)
  near(gaze.yaw, 1)
  near(gaze.pitch, Math.atan(-0.4) + 0.12)

  // As the shoulders catch up, the face stays on the same bearing.
  for (let i = 1; i <= hz; i++) {
    gaze.update(dt, -Math.PI + i / hz, 0, target)
    near(gaze.yaw + i / hz, 1)
  }
  gaze.update(0, 0, 0, face(-1))
  near(gaze.yaw, 0)

  // A head bobbing just across the rear seam shouldn't flip the neck.
  const rear = new PartnerGaze()
  for (let i = 0; i < hz; i++) {
    rear.update(dt, 0, 0, face(Math.PI + (i % 2 ? 0.02 : -0.02), -3))
    assert.ok(rear.yaw > 0 && rear.yaw <= 1.08 && rear.pitch >= -0.48)
  }
  // Retarget, then let the head ease back to patrol after a kill.
  const before = rear.yaw
  rear.update(dt, 0, 0, face(-1))
  assert.ok(rear.yaw < before && rear.yaw >= before - 8.5 * dt)
  for (let i = 0; i < hz; i++) rear.update(dt, 0, -0.25)
  near(rear.yaw, -0.25)
  near(rear.pitch, 0)
}
