import assert from 'node:assert/strict'
import { OCCLUSION, hides, lightLeft, occlusionTaps, searchRadius, spiral, type Vec } from './occlusion.ts'

// Follow the shader over a simple hall: the lens at the origin looking down
// -Z, a back wall 4 m off, the ceiling 1.9 m up and, if asked for, a pistol.
const tan = Math.tan(95 * Math.PI / 360)
function look(u: number, v: number, pistol: boolean): Vec {
  const x = u * tan, y = v * tan // a square picture, -1 to 1
  if (pistol && Math.abs(u) < 0.1 && v < 0) return [x * 0.4, y * 0.4, -0.4]
  const z = y > 0 ? Math.min(4, 1.9 / y) : 4
  return [x * z, y * z, -z]
}
function light(at: Vec, normal: Vec, taps: number, tile: number, pistol = false) {
  const z = -at[2], radius = searchRadius(z)
  const across = Math.min(OCCLUSION.widest, 0.5 * radius / (tan * z)) * 2
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const s = spiral(i, taps, tile / 16, (tile * 7 % 16) / 16 + 1 / 32)
    const q = look(at[0] / z / tan + s.x * across, at[1] / z / tan + s.y * across, pistol)
    sum += hides([q[0] - at[0], q[1] - at[1], q[2] - at[2]], normal, radius)
  }
  return lightLeft(sum / taps)
}
/** The second pass averages one 4x4 tile. */
function settled(at: Vec, normal: Vec, taps: number, pistol = false) {
  let sum = 0
  for (let tile = 0; tile < 16; tile++) sum += light(at, normal, taps, tile, pistol)
  return sum / 16
}

const wall: Vec = [0, 0, 1], ceiling: Vec = [0, -1, 0]
for (const taps of [occlusionTaps('auto', false), occlusionTaps('high', false)]) {
  // Open wall keeps all its light, whichever pixel of the tile it falls on.
  for (let tile = 0; tile < 16; tile++) assert.equal(light([0.3, 0, -4], wall, taps, tile), 1)
  // It darkens steadily into the join, on both sides of it.
  const drop = [0.5, 0.3, 0.15, 0.05].map(d => settled([0, 1.9 - d, -4], wall, taps))
  assert.equal(drop[0], 1)
  for (let i = 1; i < drop.length; i++) assert.ok(drop[i] < drop[i - 1] - 0.02, String(drop))
  assert.ok(drop[3] < 0.75 && drop[3] > OCCLUSION.floor, String(drop))
  assert.ok(settled([0, 1.9, -3.9], ceiling, taps) < 0.85)
  // The pistol is held far in front of the wall. No dark halo round it.
  assert.equal(settled([0.45, -0.5, -4], wall, taps, true), 1)
}

// Depth steps of a few millimetres on a flat wall must not show as stripes.
assert.equal(hides([0.1, 0, 0.005], wall, OCCLUSION.radius), 0)
// Two pixels on one texel, and a surface with no direction, are not NaN.
assert.equal(hides([0, 0, 0], wall, OCCLUSION.radius), 0)
assert.equal(hides([0.1, 0, 0.1], [0, 0, 0], OCCLUSION.radius), 0)
assert.equal(lightLeft(1), OCCLUSION.floor)

// Gloves get small creases, the hall the full radius.
assert.ok(searchRadius(0.3) < 0.1)
assert.equal(searchRadius(4), OCCLUSION.radius)

// Low quality and phones draw exactly what they did before.
for (const coarse of [true, false]) assert.equal(occlusionTaps('low', coarse), 0)
assert.equal(occlusionTaps('auto', true), 0)
for (const quality of ['auto', 'medium', 'high']) assert.ok(occlusionTaps(quality, false) > 0)
console.log('Bodycam occlusion tests passed')
