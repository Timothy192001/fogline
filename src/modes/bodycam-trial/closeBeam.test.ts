import assert from 'node:assert/strict'
import { CONVERGENCE_RANGE, REST_AIM, bodyRange, closeBeamAim, followRange, lampTuck, viewedDepth } from './closeBeam.ts'

const mount = { x: 0.145, y: -0.21, z: -0.24 }

// Intersect the light axis with a flat door at the given camera depth.
function onDoor(distance: number, aim: typeof mount, origin = mount) {
  const scale = (-distance - origin.z) / aim.z
  return { x: origin.x + scale * aim.x, y: origin.y + scale * aim.y }
}

function almost(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-10, `${value} vs ${expected}`)
}

// Before convergence a centred latch is more than 20 cm from the hotspot.
const old = onDoor(1, REST_AIM)
almost(old.x, 0.12296)
almost(old.y, -0.19632)
for (const origin of [mount, { x: -0.08, y: 0.09, z: -0.11 }]) {
  for (const depth of [0.55, 0.8, 1]) {
    const aim = closeBeamAim(origin, depth)
    if (!aim) throw new Error(`No correction at ${depth} m`)
    const spot = onDoor(depth, aim, origin)
    almost(spot.x, 0)
    almost(spot.y, 0)
  }
}

// Measure the remaining fraction of the original parallax on both axes.
function residual(distance: number) {
  const old = onDoor(distance, REST_AIM)
  const spot = onDoor(distance, closeBeamAim(mount, distance) ?? REST_AIM)
  const fraction = spot.x / old.x
  almost(fraction, spot.y / old.y)
  return fraction
}
almost(residual(1.5), 0.5)
let last = residual(1)
for (let i = 1; i <= 100; i++) {
  const next = residual(1 + i / 100)
  assert.ok(next > last && next - last <= 0.015)
  last = next
}
almost(last, 1)
// Both ends join the constant sections with zero slope.
assert.ok(residual(1.0001) < 1e-7)
assert.ok(1 - residual(1.9999) < 1e-7)

// A lost hit must instantly relinquish the target to the existing light.
// Reject surfaces behind the emitter or inside its shadow near plane.
for (const depth of [undefined, NaN, Infinity, -1, 0, 0.2, 0.35, 2, 2.01, 5]) {
  assert.equal(closeBeamAim(mount, depth), undefined)
}
assert.ok(residual(0.361) > 0.99)
almost(residual(0.51), 0)

// Reuse just the depth between samples. A turn past the door or a
// fresh miss must drop the correction instead of pulling it sideways.
const eye = { x: 3, y: 1.45, z: -4 }
const forward = { x: -1, y: 0, z: 0 }
const latch = { x: 2, y: 1.45, z: -4 }
assert.equal(viewedDepth(eye, forward, latch), 1)
assert.equal(viewedDepth({ ...eye, x: 2.875, z: -4.02 }, forward, latch), 0.875)
assert.equal(viewedDepth(eye, { x: -0.8, y: 0, z: 0.6 }, latch), undefined)
assert.equal(viewedDepth(eye, { x: 1, y: 0, z: 0 }, latch), undefined)
assert.equal(viewedDepth(eye, forward, undefined), undefined)

// The chest and head only set range. Opposite sides of the lens give the
// same correction. A nearer door still takes precedence.
{
  const face = { x: 0.03, y: 0.02, z: -0.56 }
  const close = bodyRange(face, 0.13)
  almost(close, 0.56)
  almost(bodyRange({ ...face, x: -face.x }, 0.13), close)
  for (const z of [0.5, 0, -0.23, -2, -6]) {
    almost(bodyRange({ ...face, z }, 0.13), CONVERGENCE_RANGE)
  }
  almost(bodyRange({ ...face, x: 0.24 }, 0.13), CONVERGENCE_RANGE)
  const chest = bodyRange({ x: 0, y: -0.08, z: -0.9 }, 0.165)
  almost(chest, 0.9)
  const wall = 0.65
  assert.deepEqual(closeBeamAim(mount, Math.min(wall, chest)), closeBeamAim(mount, wall))

  // Walk a face off axis. Even a grazing contact releases the beam smoothly.
  let previous = close
  for (let i = 31; i <= 250; i++) {
    const next = bodyRange({ ...face, x: i / 1000 }, 0.13)
    assert.ok(next >= previous && next - previous < 0.018)
    previous = next
  }
  almost(previous, CONVERGENCE_RANGE)
}

// Ease in and out over the same simulated time at different frame rates.
// A single slow frame cannot take the lamp from rest to full convergence.
{
  const target = 0.56
  const follow = (start: number, end: number, frames: number) => {
    let range = start
    for (let i = 0; i < frames; i++) range = followRange(range, end, 0.2 / frames, mount.z)
    return range
  }
  const at = follow(CONVERGENCE_RANGE, target, 6)
  assert.ok(at > target && at < 0.59)
  almost(followRange(at, target, 0, mount.z), at)
  assert.ok(followRange(CONVERGENCE_RANGE, target, 0.075, mount.z) > at)
  for (const n of [3, 12, 24]) {
    almost(follow(CONVERGENCE_RANGE, target, n), at)
    almost(follow(at, CONVERGENCE_RANGE, n), follow(at, CONVERGENCE_RANGE, 6))
  }
  almost(followRange(at, CONVERGENCE_RANGE, 1, mount.z), CONVERGENCE_RANGE)
}

// Measured during a swipe. At this distance the original beam missed
// the centre by 24 cm. Keep the new aim within 20 degrees of forward.
{
  const range = bodyRange({ x: -0.014, y: 0.031, z: -0.56 }, 0.13)
  const tuck = lampTuck(range, undefined)
  assert.ok(tuck > 0.4 && tuck <= 0.45)
  const scale = 1 - tuck
  const held = { x: mount.x * scale, y: mount.y * scale, z: mount.z * scale }
  const aim = closeBeamAim(held, range)!
  const point = onDoor(range, aim, held)
  almost(point.x, 0)
  almost(point.y, 0)
  assert.ok(Math.atan(Math.hypot(aim.x, aim.y)) < 20 * Math.PI / 180)
  assert.equal(lampTuck(range, 0.5), 0)
  assert.equal(lampTuck(1.2, undefined), 0)
  assert.ok(lampTuck(range, 0.65) < tuck)
}
