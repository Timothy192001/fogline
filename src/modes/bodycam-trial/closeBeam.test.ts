import assert from 'node:assert/strict'
import { REST_AIM, closeBeamAim, makeBeamFocus, viewedDepth } from './closeBeam.ts'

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

// A lost hit immediately drops the target. Only the vest response remains.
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

// Sweep across the edge of a door. No jump to the next depth sample,
// no overshoot, and a steady latch returns to the exact geometric aim.
const jamb = closeBeamAim(mount, 0.8)!
const slope = (p: typeof mount) => (p.y - REST_AIM.y) / (jamb.y - REST_AIM.y)
for (const hz of [15, 30, 60, 120, 240]) {
  const focus = makeBeamFocus()
  assert.equal(focus(undefined, 0), undefined)
  let fraction = 0
  for (let i = 1; i <= hz; i++) {
    const next = focus(jamb, i / hz)!
    const value = slope(next)
    assert.ok(value >= fraction - 1e-12 && value <= 1 + 1e-12)
    assert.ok(value - fraction < 17 / hz)
    if (i * 5 === hz) assert.ok(value > 0.99)
    almost((next.x - REST_AIM.x) / (jamb.x - REST_AIM.x), value)
    fraction = value
  }
  almost(fraction, 1)
  for (let i = 1; i <= hz; i++) {
    const next = focus(undefined, 1 + i / hz)
    const value = next ? slope(next) : 0
    assert.ok(value <= fraction && value >= 0)
    assert.ok(fraction - value < 17 / hz)
    fraction = value
  }
  assert.equal(focus(undefined, 2), undefined)
}

// Same physical time for a rapid near/far/near sequence, including the
// velocity left over from the previous sample. No second step on a redraw.
function cross(hz: number) {
  const focus = makeBeamFocus()
  assert.deepEqual(focus(jamb, 0), jamb)
  let value = 0
  for (let i = 1; i <= hz / 10; i++) {
    const time = i / hz
    value = slope(focus(time <= 0.05 ? undefined : jamb, time)!)
    almost(slope(focus(undefined, time)!), value)
  }
  assert.ok(value > 0.6 && value < 0.9)
  assert.equal(focus(undefined, 1), undefined)
  assert.deepEqual(focus(jamb, 0), jamb)
  return value
}
for (const hz of [20, 60, 120]) almost(cross(hz), cross(240))
