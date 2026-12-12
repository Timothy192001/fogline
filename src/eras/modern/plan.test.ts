import assert from 'node:assert/strict'
import { PLAN, clampCam, pan, pinch, camPose, groundHit, inAreas, useOrtho, bounds, zoomStep } from './plan.ts'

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
// the third-person camera stops short of a wall
import { clearShare } from './plan.ts'
const wall = [{ minX: -5, maxX: 5, minZ: 2, maxZ: 2.3, top: 3 }]
assert.equal(clearShare({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: -3 }, wall), 1 - 0.02)
const k = clearShare({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 4 }, wall)
assert.ok(Math.abs(k - ((2 - 0.25) / 4 - 0.02)) < 1e-9, String(k))
assert.equal(clearShare({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 4 }, [{ ...wall[0], top: 0.8 }]), 1 - 0.02, 'a low crate does not block')
assert.equal(clearShare({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 4 }, [{ minX: -1, maxX: 1, minZ: 0.3, maxZ: 0.4, top: 3 }]), 0.15, 'never closer than 15%')
// G2: one-handed zoom buttons step inside the range
{
  const areas = [{ x0: -20, x1: 20, z0: -15, z1: 15 }]
  let c = { x: 0, z: 0, zoom: 1 }
  c = zoomStep(c, 1, areas); assert.equal(c.zoom, PLAN.zoomStep)
  for (let i = 0; i < 9; i++) c = zoomStep(c, 1, areas)
  assert.equal(c.zoom, PLAN.zoomMax)
  for (let i = 0; i < 9; i++) c = zoomStep(c, -1, areas)
  assert.equal(c.zoom, PLAN.zoomMin)
}
console.log('plan ok')
