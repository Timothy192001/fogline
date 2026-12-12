import assert from 'node:assert/strict'
import { PLAN, clampCam, pan, pinch, camPose, groundHit, inAreas, useOrtho, bounds } from './plan.ts'

const yard = [{ x0: -20, x1: 20, z0: -15, z1: 15 }]
assert.deepEqual(bounds([...yard, { x0: 40, x1: 80, z0: -20, z1: 20 }]), { x0: -20, x1: 80, z0: -20, z1: 20 })
assert.deepEqual(clampCam({ x: 100, z: -100, zoom: 5 }, yard), { x: 20, z: -15, zoom: PLAN.zoomMax })
assert.equal(clampCam({ x: 0, z: 0, zoom: 0.1 }, yard).zoom, PLAN.zoomMin)
// drag right: the camera moves left (the ground follows the finger)
const c = pan({ x: 0, z: 0, zoom: 1 }, 100, 0, 1000, yard)
assert.ok(c.x < 0 && Math.abs(c.x + 3) < 1e-9)
assert.equal(pan({ x: 0, z: 0, zoom: 1 }, -1e6, 0, 1000, yard).x, 20)
assert.equal(pinch({ x: 0, z: 0, zoom: 1 }, 100, 150, yard).zoom, 1.5)
assert.equal(pinch({ x: 0, z: 0, zoom: 1 }, 100, 1000, yard).zoom, PLAN.zoomMax)

// the pose looks down at 60 degrees from 28 m, and the look ray hits the centre
const p = camPose({ x: 5, z: 3, zoom: 1 })
assert.equal(p.pos.y, 28)
const d = { x: p.look.x - p.pos.x, y: p.look.y - p.pos.y, z: p.look.z - p.pos.z }
const ang = Math.atan2(-d.y, Math.hypot(d.x, d.z)) * 180 / Math.PI
assert.ok(Math.abs(ang - 60) < 1e-6)
const hit = groundHit(p.pos, d)!
assert.ok(Math.abs(hit.x - 5) < 1e-9 && Math.abs(hit.z - 3) < 1e-9)
assert.equal(groundHit({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }), null)
assert.ok(inAreas({ x: 0, z: 0 }, yard)); assert.equal(inAreas({ x: 30, z: 0 }, yard), false)
assert.ok(useOrtho(390, 844, true)); assert.equal(useOrtho(844, 390, true), false); assert.equal(useOrtho(390, 844, false), false)
console.log('plan ok')
