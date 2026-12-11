import assert from 'node:assert/strict'
import { Burns, FLAME, inCone } from './flame.ts'
import { GUNS } from './guns.ts'
import { RACKS } from './racks.ts'
import { CRATE } from './crate.ts'

// the cone: straight ahead in reach, not behind, not out to the side, not past the range
const o = { x: 0, y: 1.5, z: 0 }, dir = { x: 0, y: 0, z: -1 }
assert.ok(inCone(o, dir, { x: 0, y: 1.2, z: -4 }) > 0)
assert.equal(inCone(o, dir, { x: 0, y: 1.5, z: 4 }), -1)
assert.equal(inCone(o, dir, { x: 4, y: 1.5, z: -4 }), -1)
assert.equal(inCone(o, dir, { x: 0, y: 1.5, z: -(FLAME.range + 0.5) }), -1)
assert.ok(inCone(o, dir, { x: 0.3, y: 1.5, z: -0.8 }) > 0) // wider at the nozzle
assert.equal(inCone(o, dir, { x: 1.2, y: 1.5, z: -3.2 }), -1) // but not further out

// burning: lasts FLAME.burn, hurts each second, spreads to one touching, not to one far off
const pos = new Map([['a', { x: 0, z: 0 }], ['b', { x: 0.5, z: 0 }], ['c', { x: 5, z: 0 }]])
const b = new Burns<string>()
b.ignite('a')
let total = 0
for (let i = 0; i < 10; i++) total += b.update(0.1, (k) => pos.get(k) ?? null, pos.keys(), () => 0).get('a') ?? 0
assert.ok(Math.abs(total - FLAME.burnDps) < 1e-6)
assert.ok(b.burning('b') && !b.burning('c'))
for (let t = 0; t < FLAME.burn + 0.5; t += 0.1) b.update(0.1, (k) => pos.get(k) ?? null, pos.keys(), () => 1)
assert.ok(!b.burning('a') && !b.burning('b'))
// burnt out, they don't relight each other at once (but the flamethrower relights them)
const c2 = new Burns<string>()
const two = new Map([['a', { x: 0, z: 0 }], ['b', { x: 0.3, z: 0 }]])
c2.ignite('a'); c2.ignite('b')
for (let i = 0; i < (FLAME.burn + 0.2) / 0.1; i++) c2.update(0.1, (k) => two.get(k) ?? null, two.keys(), () => 0)
assert.ok(!c2.burning('a') && !c2.burning('b'))
c2.ignite('a', true); assert.ok(!c2.burning('a'))
c2.ignite('a'); assert.ok(c2.burning('a'))
// a dead one (no position) stops burning
b.ignite('a'); b.update(0.1, () => null, [], () => 1)
assert.ok(!b.burning('a'))

// the gun: fuel, Crate only, never on a rack
const f = GUNS.flamer
assert.equal(f.ammo, 'fuel')
assert.ok(f.auto && f.crate > 0 && f.crate < CRATE.table.find((e) => e.gun === 'scoped')!.w + 1)
assert.ok(!RACKS.spots.some((s) => s.gun === 'flamer'))
console.log('flame ok')
