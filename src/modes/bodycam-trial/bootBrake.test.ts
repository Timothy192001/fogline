import assert from 'node:assert/strict'
import { bootScrape, makeBootBrake } from './bootBrake.ts'

// Use the trial controls' exponential velocity response, including the
// longest simulated frame. Count crossing sounds, not individual steps.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const brake = makeBootBrake()
  let speed = 0
  function move(target: number) {
    let sounds = 0
    for (let t = 0; t < 0.6; t += dt) {
      speed += (target - speed) * (1 - Math.exp(-13 * dt))
      if (brake(dt, { speed: Math.abs(speed), down: false })) sounds++
    }
    return sounds
  }
  assert.equal(move(1.85) + move(0), 0)
  assert.equal(move(3.6) + move(1.85) + move(0), 0)
  assert.equal(move(3.6), 0)
  assert.equal(move(0), 1)
  assert.equal(move(3.6), 0)
  assert.equal(move(-3.6), 1)
  assert.equal(move(0), 1)
}

{
  const brake = makeBootBrake()
  const tick = (speed: number, down = false, dt = 0.05) => brake(dt, { speed, down })
  for (let i = 36; i >= 0; i--) assert.ok(!tick(i / 10)) // feather the stick
  assert.ok(!tick(3.6) && !tick(0, true) && !tick(0))
  assert.ok(!tick(3.6) && !tick(0, false, 0))
  assert.ok(tick(0) && !tick(0)) // stop against a wall
  assert.ok(!tick(3.6) && !tick(1.7, false, 0.058))
  assert.ok(tick(0.64, false, 0.075)) // slow frame straddles the crossing
}

for (const sr of [44100, 48000]) {
  const samples = bootScrape(sr, 31)
  assert.deepEqual(samples, bootScrape(sr, 31))
  assert.ok(bootScrape(sr, 48).some((v, i) => samples[i] !== v))
  assert.ok(samples.every(v => Math.abs(v) < 1))
  assert.equal(samples[0], 0)
  assert.ok(Math.abs(samples.at(-1)!) < 1e-6)
  const energy = (start: number) => samples.subarray(sr * start).reduce((sum, x) => sum + x * x, 0)
  assert.ok(energy(0.06) > 0.1 * energy(0)) // sustained friction after the attack
  assert.ok(energy(0.15) < 0.01 * energy(0))
}
