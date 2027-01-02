import assert from 'node:assert/strict'
import { TORCH_GRIP, TorchWrist } from './partnerTorch.ts'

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

// Reconstruct the four knuckles from rb_soldier_2's bind offsets (mm).
// The index should sit towards the lens and the little finger at the tail.
// Pointing the hand straight down the beam would stack them at one depth.
{
  const { fingers, palm, wrist, radius } = TORCH_GRIP
  const f = fingers.map(v => v / Math.hypot(...fingers))
  const p = palm.map(v => v / Math.hypot(...palm))
  assert.ok(Math.abs(f.reduce((sum, v, i) => sum + v * p[i], 0)) < 0.001)
  const across = f.map((_, i) => f[(i + 1) % 3] * p[(i + 2) % 3] - f[(i + 2) % 3] * p[(i + 1) % 3])
  let previous = 42 // start of the flared head
  for (const [along, inward, side] of [[92.8, 4.9, 23], [94.3, 0, 0], [89, -0.7, -21.7], [79.5, 4.9, -40]]) {
    const [x, y, z] = wrist.map((v, i) => v * 1000 + f[i] * along + p[i] * inward + across[i] * side)
    assert.ok(z > -68 && previous - z > 15)
    const clearance = Math.hypot(x, y) - radius * 1000
    assert.ok(clearance > 10 && clearance < 25)
    previous = z
  }
}
