import assert from 'node:assert/strict'
import { TorchWrist } from './partnerTorch.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

for (const hz of [15, 30, 60, 120]) {
  const wrist = new TorchWrist()
  const dt = 1 / hz
  // A chest off the reaching arm's centre line. Reconstruct the beam
  // vector at the target's depth to check both axes together.
  for (let i = 0; i < hz; i++) wrist.update(dt, -0.32, -0.55, 1.2)
  near(1.2 * Math.tan(wrist.yaw), -0.32)
  near(1.2 / Math.cos(wrist.yaw) * Math.tan(wrist.pitch), -0.55)
  const { yaw, pitch } = wrist
  wrist.update(0, 1, 2, 0.5)
  near(wrist.yaw, yaw)
  near(wrist.pitch, pitch)

  // Retarget across the hall and above the wrist's reach.
  for (let i = 0; i < hz; i++) {
    const { yaw, pitch } = wrist
    wrist.update(dt, 1, 2, 0.5)
    assert.ok(Math.hypot(wrist.yaw - yaw, wrist.pitch - pitch) <= 3.2 * dt + 1e-9)
  }
  near(wrist.yaw, 0.42)
  near(wrist.pitch, 0.28)

  // A contact crossing behind the wrist should not wrench it sideways.
  for (let i = 0; i < hz; i++) wrist.update(dt, i % 2 ? 0.01 : -0.01, -0.5, -1)
  near(wrist.yaw, 0)
  near(wrist.pitch, 0)
  wrist.update(dt, 0, 0, 0)
  assert.ok(Number.isFinite(wrist.pitch + wrist.yaw))
}
