import assert from 'node:assert/strict'
import { partnerRate } from './partnerStride.ts'

const walk = 40 / 30, jog = 28 / 30

// Both shoes, in both directions. Sweep speeds sampled from low points
// on the skinned partner's boots in the middle of each contact.
for (const side of [0, 0.5]) for (const sign of [-1, 1]) {
  for (const [phase, sweep] of [[0.06, 1.27], [0.19, 0.95], [0.36, 0.93]]) {
    const speed = sign * 1.85
    const rate = partnerRate('Walk_Loop', (side + phase) * walk, walk, speed, 1 / 60)
    assert.ok(Math.abs(speed - rate * sweep) < 0.05)
  }
  for (const [phase, sweep] of [[0.07, 5.46], [0.145, 5.75]]) {
    const speed = sign * 3.6
    const rate = partnerRate('Jog_Fwd_Loop', (side + phase) * jog, jog, speed, 1 / 60)
    assert.ok(Math.abs(speed - rate * sweep) < 0.1)
  }
}

// Distance, including fractional steps, should be independent of how
// frames divide up a landing. Reversing must retrace the same pose.
for (const clip of ['Walk_Loop', 'Jog_Fwd_Loop'] as const) {
  const duration = clip === 'Walk_Loop' ? walk : jog
  const speed = clip === 'Walk_Loop' ? 1.85 : 4.15
  const start = duration * 0.98
  function advance(time: number, velocity: number, frames: number) {
    const dt = 3 / frames
    for (let i = 0; i < frames; i++) {
      time += dt * partnerRate(clip, time, duration, velocity, dt)
    }
    return time
  }

  const end = advance(start, speed, 360)
  assert.ok(end > start + duration)
  for (const frames of [40, 90, 180, 432]) {
    assert.ok(Math.abs(advance(start, speed, frames) - end) < 1e-9)
    assert.ok(Math.abs(advance(end, -speed, frames) - start) < 1e-9)
  }
  assert.equal(partnerRate(clip, start, duration, 0, 0.075), 0)
  assert.ok(Number.isFinite(partnerRate(clip, 0, duration, speed, 0)))
  // Compare cadence over complete cycles, since contact and flight run at different rates.
  if (clip === 'Jog_Fwd_Loop') {
    const threeLoops = advance(start, duration * 3.4, 180)
    assert.ok(Math.abs(threeLoops - start - 3 * duration) < 0.002)
  }
}
