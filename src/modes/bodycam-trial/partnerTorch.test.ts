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

for (const hz of [15, 30, 60, 120, 240]) {
  const dt = 1 / hz, target = {}
  // Follow a chest moving sideways and down. Compare the beam centre at
  // two metres with the same angular sweep during an empty-hall patrol.
  const lock = new TorchWrist(), sweep = new TorchWrist()
  for (let i = 0; i <= hz; i++) {
    const x = 0.7 * i / hz, y = -0.55 * i / hz
    lock.update(dt, x, y, 2, target)
    sweep.update(dt, x, y, 2)
    const miss = (w: TorchWrist) => Math.hypot(x - 2 * Math.tan(w.yaw), y - 2 * Math.tan(w.pitch) / Math.cos(w.yaw))
    assert.ok(miss(lock) < 0.02, `beam trails by ${miss(lock)} m at ${hz} Hz`)
    if (i > hz / 2) assert.ok(miss(lock) < 0.3 * miss(sweep))
  }

  // Losing or changing the target must discard the old motion, even
  // if the next chest lies just ahead along the same path.
  for (const next of [undefined, {}, target]) {
    const a = new TorchWrist(), b = new TorchWrist()
    for (let i = 0; i < 8; i++) a.update(dt, i * 0.01, 0, 1, target)
    b.yaw = a.yaw
    const x = next === target ? -0.04 : 0.11 // reversal on the same actor
    a.update(dt, x, 0, 1, next)
    b.update(dt, x, 0, 1)
    near(a.yaw, b.yaw)
  }

  // A fast lunge and a hard stop still respect the joint's combined
  // turn rate and never throw the light beyond the stationary chest.
  const fast = new TorchWrist()
  for (let i = 0; i < hz; i++) {
    const { yaw, pitch } = fast
    const t = Math.min(1, i * dt * 9)
    fast.update(dt, t, -2 * t, 1, target)
    assert.ok(Math.hypot(fast.yaw - yaw, fast.pitch - pitch) <= 3.2 * dt + 1e-9)
    assert.ok(fast.yaw >= yaw && fast.yaw <= 0.42 && fast.pitch <= pitch && fast.pitch >= -0.85)
  }
}
