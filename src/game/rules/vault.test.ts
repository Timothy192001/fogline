import assert from 'node:assert/strict'
import { findVault, vaultArc } from './vault.ts'
import type { Walkable } from '../../engine/collide.ts'

// flat ground with a 0.9 m crate 1 m deep, 0.6 m in front; a 1.0 m parapet bank further along x
const crate = { minX: -1, maxX: 1, minZ: -1.6, maxZ: -0.6, top: 0.9 }
const flat: Walkable = { ground: () => 0, boxes: [crate], ladders: [], minX: -50, maxX: 50, minZ: -50, maxZ: 50 }
// over a crate: land on the far side
const p = findVault(flat, 0, 0, 0, 0, -1)
assert.ok(p, 'finds the crate')
assert.equal(p!.over, true)
assert.ok(p!.z < -1.6, 'lands beyond the crate')
assert.equal(p!.y, 0)
// nothing ahead
assert.equal(findVault(flat, 10, 0, 0, 0, -1), null)
// a wall too high
const wall: Walkable = { ...flat, boxes: [{ minX: -1, maxX: 1, minZ: -1.2, maxZ: -0.6, top: 2.0 }] }
assert.equal(findVault(wall, 0, 0, 0, 0, -1), null)
// a long low bank (the parapet from the fire step): no drop close by, so up onto it
const bank: Walkable = { ground: (_x, z) => (z < -0.6 ? 1.0 : 0), boxes: [], ladders: [], minX: -50, maxX: 50, minZ: -50, maxZ: 50 }
const b = findVault(bank, 0, 0, 0, 0, -1)
assert.ok(b && !b.over && Math.abs(b.y - 1.0) < 1e-6, 'up onto the bank')
// and back down off it the other way is just walking (a drop), so no vault needed: from the top facing back
assert.equal(findVault(bank, 0, 1.0, -1.2, 0, 1), null)
// the arc clears the top
for (let u = 0.3; u <= 0.6; u += 0.1) assert.ok(vaultArc(u, 0, 0.9, 0) > 0.9, 'clears the crate mid-vault')
assert.equal(vaultArc(0, 0, 0.9, 0), 0)
console.log('vault tests passed')
