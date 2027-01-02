import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { BeamAim, FLASHLIGHT, MuzzlePulse, dustPool, layerDepth, lightingBudget, muzzleReach, reflector } from './lighting.ts'

const pulse = new MuzzlePulse()
assert.equal(pulse.advance(0), 0)
pulse.fire()
assert.equal(pulse.advance(0.075), FLASHLIGHT.muzzleIntensity)
const tail = pulse.advance(1 / 60)
assert.ok(tail > 0 && tail < FLASHLIGHT.muzzleIntensity * 0.5)
assert.ok(pulse.advance(1 / 60) < tail)
pulse.fire()
assert.equal(pulse.advance(1 / 30), FLASHLIGHT.muzzleIntensity)
assert.equal(pulse.advance(FLASHLIGHT.flashDuration), 0)
assert.equal(pulse.advance(1), 0)

// Shot length in seconds is independent of frame rate after the first draw.
function flashFrames(hz: number) {
  pulse.fire()
  let n = 0
  while (n < hz && pulse.advance(1 / hz) > 0) n++
  return n
}
assert.equal(flashFrames(30), 2)
assert.equal(flashFrames(60), 4)
assert.equal(flashFrames(120), 8)

const ray = (yaw: number, pitch = 0) => ({
  x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
})
const angle = (a: ReturnType<typeof ray>, b: ReturnType<typeof ray>) =>
  Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))

// A brisk pan used to reset the beam every few frames. Hold a consistent
// trail through north, even across a mix of fast frames and long ones.
for (const sign of [-1, 1]) {
  const trails: number[] = []
  for (const frames of [[1 / 15], [1 / 30], [1 / 60], [1 / 144], [0.075, 0.012, 0.025]]) {
    const beam = new BeamAim()
    let t = 0, target = ray(0)
    assert.deepEqual(beam.update(0, target), target)
    for (let i = 0; t < 1; i++) {
      const dt = frames[i % frames.length]
      t += dt
      target = ray(sign * 7.8 * t)
      const aim = beam.update(dt, target)
      const lag = Math.asin(sign * (aim.x * target.z - aim.z * target.x))
      assert.ok(lag > 0 && lag < 0.19)
      if (t > 0.25) trails.push(lag)
    }
    let previous = Infinity
    for (let i = 0; i < 16; i++) {
      const lag = angle(target, beam.update(1 / 60, target))
      assert.ok(lag < previous)
      previous = lag
    }
    assert.ok(previous < 0.001)
  }
  assert.ok(Math.min(...trails) > 0.14)
  assert.ok(Math.max(...trails) - Math.min(...trails) < 0.005)
}

// A cut must not carry the old aim into the next view. Rapid turns on
// both axes stay inside the beam and leave a unit vector for the haze.
{
  const beam = new BeamAim()
  beam.update(0, ray(0))
  beam.update(0.02, ray(0.2))
  const back = ray(Math.PI)
  assert.ok(angle(back, beam.update(1 / 60, back)) < 1e-7)
  for (let i = 0; i < 400; i++) {
    const target = ray(1.9 * Math.sin(0.33 * i), 1.3 * Math.cos(0.27 * i))
    const aim = beam.update(0.02, target)
    assert.ok(Math.abs(Math.hypot(aim.x, aim.y, aim.z) - 1) < 1e-12)
    assert.ok(angle(aim, target) < 0.19)
  }
}

assert.equal(reflector(0, 0), 1)
assert.equal(reflector(1, 0), 0)
assert.equal(reflector(-1, 1), 0)
for (let a = 0; a < 2 * Math.PI; a += Math.PI / 16) {
  const at = (r: number) => reflector(r * Math.cos(a), r * Math.sin(a))
  assert.ok(at(0.1) > 0.9)
  assert.ok(at(0.5) > 0.35 && at(0.5) < 0.55)
  assert.ok(at(0.9) < 0.02)
  for (let r = 0; r < 1; r += 0.01) {
    assert.ok(at(r) >= at(r + 0.01) && at(r) <= 1)
  }
}

for (const quality of ['low', 'auto', 'medium', 'high']) {
  const { shadow, layers, motes } = lightingBudget(quality)
  assert.ok(shadow <= 512 && Number.isInteger(Math.log2(shadow)))
  assert.ok(layers <= 12 && motes <= 1536)
  let previous = 0
  for (let i = 0; i < layers; i++) {
    const depth = layerDepth(i, layers)
    assert.ok(depth > previous && depth < FLASHLIGHT.range)
    previous = depth
  }
  assert.ok(layerDepth(0, layers) < 0.7 && previous > 8)
}
const small = lightingBudget('low')
const normal = lightingBudget('auto')
assert.ok(small.shadow < normal.shadow && small.motes < normal.motes)
const pool = dustPool(normal.motes)
assert.equal(pool.length, normal.motes * 4)
assert.deepEqual(pool.slice(0, small.motes * 4), dustPool(small.motes))
const octants = new Array<number>(8).fill(0)
for (let i = 0; i < pool.length; i += 4) {
  let cell = 0
  for (let axis = 0; axis < 3; axis++) {
    const value = pool[i + axis] / FLASHLIGHT.dustWidth
    assert.ok(value >= 0 && value < 1)
    if (value > 0.5) cell |= 1 << axis
  }
  octants[cell]++
  assert.ok(pool[i + 3] >= 0 && pool[i + 3] < 1)
}
assert.ok(octants.every(n => n > normal.motes / 12))

// The flash only pays for shadows above low quality.
assert.equal(small.flash, 0)
for (const quality of ['auto', 'medium', 'high']) {
  const { flash } = lightingBudget(quality)
  assert.ok(flash > 0 && flash <= 512 && Number.isInteger(Math.log2(flash)))
}

// Wherever the player stands and turns, the muzzle stays off the walls, on
// the line it was held along, and at full reach in the open.
assert.equal(muzzleReach({ x: 0, z: 0 }, { x: 0.1, z: -0.58 }), 1)
for (const x of [-FOOTPRINT.x, 0, FOOTPRINT.x]) {
  for (const z of [FOOTPRINT.far, -1, FOOTPRINT.near]) {
    for (let a = 0; a < 2 * Math.PI; a += Math.PI / 12) {
      const dx = -0.6 * Math.sin(a), dz = -0.6 * Math.cos(a)
      const reach = muzzleReach({ x, z }, { x: x + dx, z: z + dz })
      assert.ok(reach > 0.3 && reach <= 1)
      assert.ok(Math.abs(x + reach * dx) < 1.95)
      assert.ok(z + reach * dz > HALL.far + 0.25 && z + reach * dz < HALL.near - 0.25)
    }
  }
}
// A camera already past the limit fires from where it is.
assert.equal(muzzleReach({ x: 2, z: 0 }, { x: 2.5, z: 0 }), 0)
