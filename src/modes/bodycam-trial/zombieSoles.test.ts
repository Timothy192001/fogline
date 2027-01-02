import assert from 'node:assert/strict'
import { bootSamples, bootSwing, soleLift, soleSamples } from './zombieSoles.ts'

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

// A boot can fall onto the side of its upper. Keep the outer points of
// each shoe independently, dropping interior vertices and the shins.
{
  const shoe = [
    [0.06, 0, 0], [0.16, 0, 0], [0.06, 0.12, 0], [0.16, 0.12, 0],
    [0.11, 0.05, 0], [0.12, 0.25, 0], [-0.12, 0, -0.08], [-0.12, 0.01, 0.2],
  ]
  const boots = bootSamples({
    count: shoe.length,
    getX: i => shoe[i][0], getY: i => shoe[i][1], getZ: i => shoe[i][2],
  })
  assert.deepEqual(boots.l.sort(), [0, 1, 2, 3])
  assert.deepEqual(boots.r.sort(), [6, 7])
}

// Swing around a knee 8 cm above the tiles. Check clearance using the
// actual circular arc, including a heel closer to the knee than the toe.
for (const depth of [0.001, 0.012, 0.051]) for (const reach of [0.32, 0.46, 0.58]) {
  const a = bootSwing(depth, reach, 0.43)
  const gap = 0.08 - (0.08 + depth) * Math.cos(a) + reach * Math.sin(a)
  assert.ok(Math.abs(gap) < 0.002)
}
assert.equal(bootSwing(-0.02, 0.4, 0.4), 0)
assert.equal(bootSwing(0.04, -0.1, 0.1), 0)
assert.ok(bootSwing(0.04, 0.001, 0.18) < 0.002)
assert.equal(bootSwing(0.04, 0.1, 0), 0)
assert.ok(bootSwing(0.06, 0.1, 0.01) < 0.02)
assert.ok(bootSwing(1, 0.2, 0.3) < 0.2)
