import assert from 'node:assert/strict'
import { ORDERS, ORDER_IDS, nearest, ahead, followSpot, followPace, orderLabels } from './orders.ts'

// the nearest free man in reach
assert.equal(nearest([{ x: 0, z: 10 }, { x: 0, z: 3 }, { x: 0, z: 1, ok: false }], 0, 0), 1)
assert.equal(nearest([{ x: 0, z: 30 }], 0, 0, ORDERS.reach), -1)
// ahead: yaw 0 looks along -z
{ const s = ahead(0, 0, 0, 5); assert.ok(Math.abs(s.x) < 1e-9 && Math.abs(s.z + 5) < 1e-9) }
{ const s = ahead(0, 0, Math.PI / 2, 5); assert.ok(Math.abs(s.x + 5) < 1e-9 && Math.abs(s.z) < 1e-9) }
// a follower stands behind (+z when looking along -z) and to the right (+x)
{ const s = followSpot(0, 0, 0); assert.ok(Math.abs(s.z - ORDERS.gap) < 1e-9 && Math.abs(s.x - ORDERS.side) < 1e-9) }
// turned round, still behind
{ const s = followSpot(0, 0, Math.PI); assert.ok(s.z < 0) }
assert.equal(followPace(2), 1); assert.ok(followPace(40) > 1.5 && followPace(40) <= 1.6)
assert.equal(orderLabels(false).length, ORDER_IDS.length)
assert.equal(orderLabels(true)[ORDER_IDS.indexOf('cease')], 'Fire at will')
console.log('orders ok')
