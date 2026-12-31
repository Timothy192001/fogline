import assert from 'node:assert/strict'
import { GRIP_DROP, TorchArm, TorchWrist } from './partnerTorch.ts'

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

for (const hz of [15, 30, 60, 144]) {
  const arm = new TorchArm(), wrist = new TorchWrist()
  const dt = 1 / hz
  const update = (right?: number, up?: number, forward?: number) => {
    const x = arm.right, y = arm.up, z = arm.forward
    arm.update(dt, right, up, forward)
    assert.ok(Math.hypot(arm.right - x, arm.up - y, arm.forward - z) <= 1.9 * dt + 1e-9)
    assert.ok(arm.forward >= 0.17 - 1e-9 && arm.forward <= 0.38)
  }

  // No change to the long hold when the contact is across the hall.
  update(-0.2, -0.25, 3)
  assert.deepEqual(arm, new TorchArm())

  // A hunched chest just over half a metre away used to be behind the
  // lens (18.2 cm ahead of the grip). Check range and beam alignment.
  for (let i = 0; i < hz; i++) {
    update(-0.19, -0.24, 0.54)
    wrist.update(dt, -0.19 - arm.right, -0.24 - arm.up + GRIP_DROP, 0.54 - arm.forward)
  }
  const x = -0.19 - arm.right, y = -0.24 - arm.up + GRIP_DROP, z = 0.54 - arm.forward
  const along = (x * Math.sin(wrist.yaw) + z * Math.cos(wrist.yaw)) * Math.cos(wrist.pitch) + y * Math.sin(wrist.pitch)
  assert.ok(along - 0.182 > 0.17) // clear the front of the torso
  assert.ok(Math.acos(along / Math.hypot(x, y, z)) < 0.04)

  const held = { ...arm }
  arm.update(0)
  assert.deepEqual({ ...arm }, held)
  // Stay tucked as the contact passes, then extend smoothly on patrol.
  for (let i = 0; i < hz; i++) update(0.2, -0.15, -0.4)
  near(arm.right, 0)
  near(arm.forward, 0.17)
  for (let i = 0; i < hz; i++) update()
  near(arm.right, 0)
  near(arm.up, -0.1)
  near(arm.forward, 0.38)
}
