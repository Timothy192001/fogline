import assert from 'node:assert/strict'
import { closeOutfit, soleLift, soleSamples } from './zombieSoles.ts'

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

// The same rig uses different vertex indices for its boots on Low.
// Reversing direction in the overlap band must keep the current mesh.
{
  const geometry = (heights: number[]) => ({
    attributes: { position: {
      count: heights.length, getX: () => 0, getY: (i: number) => heights[i], getZ: () => 0,
    } },
  })
  const low = geometry([0, 1]), full = geometry([1, 1, 0.02, 0])
  const original = soleSamples(low.attributes.position)
  const outfit = { mesh: { geometry: low }, samples: original }
  const update = closeOutfit(outfit, full)
  update(2.6)
  assert.equal(outfit.mesh.geometry, low)
  update(2.4)
  const detailed = outfit.samples
  assert.deepEqual(detailed, [3])
  for (const distance of [0.72, 2.55, 2.99, 2.6]) {
    update(distance)
    assert.equal(outfit.mesh.geometry, full)
    assert.equal(outfit.samples, detailed)
  }
  update(3)
  assert.equal(outfit.mesh.geometry, low)
  assert.equal(outfit.samples, original)
  update(1)
  assert.equal(outfit.samples, detailed)
  update(7) // the actor is reused at the other end of the hall
  assert.equal(outfit.mesh.geometry, low)
  assert.equal(outfit.samples, original)
}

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
