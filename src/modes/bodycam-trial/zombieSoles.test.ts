import assert from 'node:assert/strict'
import { soleLift, soleSamples, sprintRate } from './zombieSoles.ts'

// Two shoes, with distinct heels and toes. Ignore the uppers, keep the
// lowest point within a patch even if it appears later in the mesh.
const points = [
  [-0.10, 0.022, -0.06], [-0.11, -0.001, -0.07], [-0.10, 0.012, 0.18],
  [0.10, 0.001, -0.06], [0.10, 0.012, 0.18], [0.10, 0.09, 0],
]
const samples = soleSamples({
  count: points.length,
  getX: i => points[i][0], getY: i => points[i][1], getZ: i => points[i][2],
})
assert.deepEqual(samples, [1, 2, 3, 4])
assert.equal(soleLift(Infinity, 0), 0) // no shoe samples

// Extremes measured on the trial rigs, metres relative to the floor.
for (const gap of [-0.071, -0.042, 0.008, 0.075]) {
  assert.equal(gap + soleLift(gap, 0), 0)
}
for (const weight of [0, 0.25, 0.5, 0.75, 1]) {
  assert.equal(soleLift(-0.017, weight), 0.017)
  assert.ok(Math.abs(soleLift(0.225, weight)) <= 0.08)
}
assert.ok(0.225 + soleLift(0.225, 1) > 0.2) // preserve flight
assert.ok(soleLift(0.075, 0) < soleLift(0.075, 0.5))
assert.ok(soleLift(0.075, 0.5) < soleLift(0.075, 1))

// Sprint_Loop lasts 20 frames at 30 Hz. Both planted shoes sweep back
// at roughly 8 m/s at native speed, depending on the rig.
const duration = 20 / 30
for (const speed of [2.2, 3.7, 4.35]) {
  for (const frame of [1, 2.5, 3.5, 12, 13, 14]) {
    const rate = sprintRate(frame / 30, duration, speed, 1 / 60)
    for (const sweep of [7.8, 8.5]) assert.ok(Math.abs(speed - rate * sweep) < 0.25)
  }
  for (const frame of [7, 17]) assert.ok(sprintRate(frame / 30, duration, speed, 0) > speed / 4)

  // Cross several contacts and loop boundaries, including 75 ms frames.
  function advance(frames: number) {
    let time = 0
    const dt = 3 / frames
    for (let i = 0; i < frames; i++) time += dt * sprintRate(time % duration, duration, speed, dt)
    return time
  }
  const reference = advance(3000)
  for (const frames of [40, 90, 180, 432]) assert.ok(Math.abs(advance(frames) - reference) < 0.003)
}
assert.ok(sprintRate(2 / 30, duration, 0, 1 / 60) > 0) // no frozen pose on launch
