import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { FLASHLIGHT } from './lighting.ts'
import { verticalReflections } from './verticalReflections.ts'

const at = { x: 1, y: 1.46, z: -3 }
const right = { x: 1, y: 0, z: 0 }
const tip = { ...at, z: at.z - 0.6 }
const [floor, ceiling] = verticalReflections(at, right, tip)
const delay = (height: number) => (Math.hypot(2 * height, 0.6) - 0.6) / 343
assert.ok(Math.abs(floor.delay - delay(at.y)) < 1e-10)
assert.ok(Math.abs(ceiling.delay - delay(HALL.height - at.y)) < 1e-10)
assert.ok(floor.pan === 0 && ceiling.pan === 0)

// Rolling the mic moves opposite surfaces to opposite ears.
for (const y of [-0.2, 0.2]) {
  const [low, high] = verticalReflections(at, { x: Math.sqrt(1 - y * y), y, z: 0 }, tip)
  assert.ok(low.pan * y < 0 && high.pan * y > 0)
  assert.equal(low.delay, floor.delay)
  assert.equal(high.delay, ceiling.delay)
}

const [x, y, z] = FLASHLIGHT.muzzleOffset
function aim(pitch: number, height = at.y) {
  const c = Math.cos(pitch), s = Math.sin(pitch)
  return verticalReflections({ ...at, y: height }, right, {
    x: at.x + x, y: height + y * c - z * s, z: at.z + y * s + z * c,
  })
}
const down = aim(-1), up = aim(1)
assert.ok(down[0].delay < up[0].delay && down[0].gain > up[0].gain)
assert.ok(down[1].delay > up[1].delay && down[1].gain < up[1].gain)

// Each return clears before another shot can reuse the same delay line.
for (const height of [1.18, 1.46, 1.65]) {
  for (let pitch = -1.5; pitch <= 1.5; pitch += 0.1) {
    const taps = aim(pitch, height)
    assert.ok(taps.every(t => t.delay > 0 && t.delay < 0.08 && t.delay + 0.055 < 0.15))
    assert.ok(taps.every(t => t.gain > 0 && Math.abs(t.pan) <= 0.8))
    assert.ok(taps[0].gain + taps[1].gain < 0.2)
  }
}
