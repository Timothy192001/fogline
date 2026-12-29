import assert from 'node:assert/strict'
import { HALL, LAMPS, flicker } from './asylum.ts'
import { reflector } from './lighting.ts'
import { BRACKET, bracketMask } from './sconceShadows.ts'

const pixels = bracketMask()
const { size, width, height, bottom, reach } = BRACKET
assert.equal(pixels.length, size * size)

// Sample the actual R8 image with the GPU's half-texel offset, linear
// filtering and clamped border. The ray is lamp minus receiver in hall space.
function sample(lamp: typeof LAMPS[number], x: number, y: number, z: number) {
  const dx = lamp.side * 1.93 - x
  if (Math.abs(Math.abs(dx) - reach) > 0.002) return 0
  const u = (0.5 + (lamp.z - z) / width) * size - 0.5
  const v = (2.13 - y) / (height - bottom) * size - 0.5
  const i = Math.floor(u), j = Math.floor(v)
  const clamp = (t: number) => Math.max(0, Math.min(size - 1, t))
  function row(k: number) {
    const base = size * clamp(k)
    return pixels[base + clamp(i)] * (1 - (u - i)) + pixels[base + clamp(i + 1)] * (u - i)
  }
  return (row(j) * (1 - (v - j)) + row(j + 1) * (v - j)) / 255
}

assert.deepEqual(LAMPS.map(l => [l.side * HALL.wall, l.z]), [[-2.25, -5.6], [2.25, -3.25], [-2.25, 3.4]])
for (const lamp of LAMPS) {
  const x = lamp.side * HALL.wall
  const at = (y: number, offset = 0) => sample(lamp, x, y, lamp.z + offset)
  assert.equal(sample(lamp, -x, 1.6, lamp.z), 0)
  assert.equal(sample(lamp, x + lamp.side * 0.12, 1.6, lamp.z), 0)
  assert.equal(at(2.2), 0)
  assert.equal(at(2.02), 0)
  assert.ok(at(1.87) > 0.96)
  assert.ok(at(1.87, 0.095) < 0.02)

  // The shoulders open below the backplate, with a softer edge lower down.
  assert.ok(at(1.65, 0.095) > 0.85)
  assert.ok(at(1.65, 0.21) < 0.15)
  assert.ok(at(1.4, 0.21) > 0.38)
  assert.ok(at(1.4, 0.3) > 0.04 && at(1.4, 0.3) < 0.2)
  for (const y of [1.87, 1.65, 1.4, 1.28]) {
    let previous = at(y)
    for (let mm = 5; mm <= 550; mm += 5) {
      const value = at(y, mm / 1000)
      assert.ok(Math.abs(value - at(y, -mm / 1000)) < 1e-10)
      assert.ok(value <= previous + 1e-10)
      previous = value
    }
    assert.equal(previous, 0)
  }

  assert.ok(at(1.34) > at(1.26) && at(1.26) > at(1.2) && at(1.2) > 0)
  assert.ok(bottom > HALL.dado + 0.0225)
  for (const y of [bottom, HALL.dado + 0.0225, HALL.dado, 0.7]) assert.equal(at(y), 0)
}

// One linear-light channel at the right-hand fixture. Hold distance,
// incidence and albedo fixed. Only the sconce term loses light. Use the
// flashlight's real reflector profile at centre, shoulder and outside.
const faulty = LAMPS.find(l => l.faulty)!
const blocked = sample(faulty, 2.25, 1.48, -3.25)
function exposure(level: number, beamRadius = 1) {
  const lamp = faulty.power * level
  const fill = 0.075 + 6 * reflector(beamRadius, 0)
  const lit = lamp + fill
  const shaded = lamp * (1 - blocked) + fill
  return { shaded, lost: lit - shaded, contrast: (lit - shaded) / lit }
}
const steady = exposure(1)
assert.ok(steady.lost > 1.1 && steady.lost < 1.2)
assert.equal(exposure(0).lost, 0)
for (const time of [4, 4.1, 4.22, 4.75, 5]) {
  const level = flicker(time)
  assert.ok(Math.abs(exposure(level).lost / steady.lost - level) < 1e-10)
}
assert.ok(exposure(flicker(4.1)).lost < steady.lost * 0.35)
const edge = exposure(1, 0.54), hot = exposure(1, 0)
assert.ok(steady.contrast > 0.8 && steady.contrast > edge.contrast && edge.contrast > hot.contrast)
assert.ok(hot.contrast < 0.17)
assert.ok(Math.abs(hot.shaded - steady.shaded - 6) < 1e-10)
assert.equal(exposure(0, 0).shaded, 6.075)
console.log('bodycam sconce bracket shadow tests passed')
