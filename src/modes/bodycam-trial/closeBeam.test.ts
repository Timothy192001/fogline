import assert from 'node:assert/strict'
import { REST_AIM, beamCoverage, closeBeamAim, viewedDepth } from './closeBeam.ts'

const mount = { x: 0.145, y: -0.21, z: -0.24 }

// Intersect the light axis with a flat door at the given camera depth.
function onDoor(distance: number, aim: typeof mount, origin = mount) {
  const scale = (-distance - origin.z) / aim.z
  return { x: origin.x + scale * aim.x, y: origin.y + scale * aim.y }
}

function almost(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-10, `${value} vs ${expected}`)
}

// The chest stays straight ahead on the floor plan even when the wearer
// points the lamp at the ceiling. Only the real cone lights the shirt.
const chest = { ...mount, z: mount.z - 0.7 }
const ahead = { x: 0, y: 0, z: -1 }
const spread = Math.tan(0.41)
const radius = 0.165
assert.equal(beamCoverage(mount, ahead, spread, chest, radius), 1)
for (const y of [-1, 1]) {
  assert.equal(beamCoverage(mount, { x: 0, y, z: 0 }, spread, chest, radius), 0)
}
assert.equal(beamCoverage(mount, ahead, spread, mount, radius), 0)
assert.equal(beamCoverage(mount, ahead, spread, { ...mount, z: 1 }, radius), 0)

// Sweep a tilted cone across a moving joint at different depths. The
// same angular spill covers more of a distant patch, with no hard cut.
for (const depth of [0.25, 0.7, 1.4]) {
  const axis = { x: 0, y: 0.6, z: -0.8 }
  const point = { x: mount.x, y: mount.y + depth * axis.y, z: mount.z + depth * axis.z }
  let previous = 1
  for (let i = 0; i <= 100; i++) {
    point.x = mount.x + radius + depth * spread * i / 100
    const light = beamCoverage(mount, axis, spread, point, radius)
    assert.ok(light >= 0 && light <= previous && previous - light < 0.016)
    if (i === 50) almost(light, 0.5)
    previous = light
  }
  almost(previous, 0)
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
