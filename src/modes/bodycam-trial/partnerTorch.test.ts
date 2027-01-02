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

// On level aim the torch dips, drifts toward the planted boot, rebounds a
// little and settles. Check the same motion across the trial's frame rates.
for (const hz of [15, 30, 60, 120]) {
  const left = new TorchWrist(), right = new TorchWrist()
  const walking = new TorchWrist(), braced = new TorchWrist()
  left.land(0, 4.15, false)
  right.land(1, 4.15, false)
  walking.land(0, 1.45, false)
  braced.land(0, 4.15, true)
  let low = 0, high = 0, side = 0
  for (let i = 0; i < hz; i++) {
    for (const wrist of [left, right, walking, braced]) wrist.update(1 / hz, 0, 0, 1)
    near(left.pitch, right.pitch)
    near(left.yaw, -right.yaw)
    near(walking.pitch, left.pitch * 1.45 / 4.15)
    near(braced.pitch, left.pitch * 0.35)
    near(braced.yaw, left.yaw * 0.35)
    low = Math.min(low, left.pitch)
    high = Math.max(high, left.pitch)
    side = Math.min(side, left.yaw)
  }
  assert.ok(low < -0.035 && low > -0.04 && side < -0.013)
  assert.ok(high > 0.004 && high < 0.007)
  assert.ok(Math.hypot(left.yaw, left.pitch) < 0.00001)
}

// Even the shortest accepted spacing between boot plants cannot override
// the wrist's travel or rate limits as the partner changes targets.
{
  const wrist = new TorchWrist()
  for (let i = 0; i < 120; i++) {
    const { yaw, pitch } = wrist
    if (i % 12 === 0) wrist.land((i / 12) % 2, 4.15, false)
    const side = i < 60 ? 1 : -1
    wrist.update(1 / 60, 2 * side, 6 * side, 0.5)
    assert.ok(Math.hypot(wrist.yaw - yaw, wrist.pitch - pitch) <= 3.2 / 60 + 1e-9)
    assert.ok(Math.abs(wrist.yaw) <= 0.42 && wrist.pitch >= -0.85 && wrist.pitch <= 0.28)
  }
}
