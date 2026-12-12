import assert from 'node:assert/strict'
import { CROWD, makeMember, assign, stepFar, fadeCards, phaseAt, type Member } from './crowdrules.ts'

let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const at = (x: number, z: number): Member => makeMember(x, z, 0, 0, 1, rnd)

// variety
const many = Array.from({ length: 400 }, () => at(50, 0))
assert.equal(new Set(many.map((m) => m.variant)).size, CROWD.variants, 'every body variant used')
assert.ok(many.every((m) => m.scale >= 0.9 && m.scale <= 1.1))
assert.ok(many.every((m) => m.variant >= 0 && m.variant < 8))

// hysteresis: becomes near inside 25 m, stays near until past 27 m
const m = at(24, 0)
assign([m], 0, 0, 'medium'); assert.ok(m.near)
m.x = 26.5; assign([m], 0, 0, 'medium'); assert.ok(m.near, 'inside the 2 m band: still near')
m.x = 27.5; assign([m], 0, 0, 'medium'); assert.ok(!m.near, 'past the band: far')
m.x = 26; assign([m], 0, 0, 'medium'); assert.ok(!m.near, 'coming back: far until under 25 m')
m.x = 24.9; assign([m], 0, 0, 'medium'); assert.ok(m.near)

// caps: 24 Medium, 14 Low; the closest get the slots, the rest wait at the ring
const crowd = Array.from({ length: 40 }, (_, i) => at(5 + i * 0.4, 0))
assert.equal(assign(crowd, 0, 0, 'medium'), 24)
assert.ok(crowd.slice(0, 24).every((c) => c.near) && crowd.slice(24).every((c) => !c.near && c.waiting))
for (const c of crowd) c.near = false
assert.equal(assign(crowd, 0, 0, 'low'), 14, 'Low cap')
assert.equal(crowd.filter((c) => c.near).length, CROWD.maxNear.low)
// waiting members are pushed back to the ring and do not walk in
stepFar(crowd, 1, 0, 0, 'low')
for (const c of crowd.filter((c) => c.waiting)) assert.ok(Math.hypot(c.x, c.z) >= CROWD.nearM.low + CROWD.ringM - 1e-9)
// a slot frees: the closest waiting member takes it
const nearOnes = crowd.filter((c) => c.near)
nearOnes[0].x = 200
assign(crowd, 0, 0, 'low')
assert.equal(crowd.filter((c) => c.near).length, 14)

// far members walk to their target; near ones are left to the Horde
const w = at(100, 0); stepFar([w], 2, 0, 0, 'medium'); assert.ok(Math.abs(w.x - 98) < 1e-9)
const n = at(10, 0); n.near = true; stepFar([n], 2, 0, 0, 'medium'); assert.equal(n.x, 10)

// fade: 0.25 s each way
const f = at(1, 0); f.near = true; fadeCards([f], 0.125); assert.ok(Math.abs(f.card - 0.5) < 1e-9); fadeCards([f], 0.2); assert.equal(f.card, 0)
f.near = false; fadeCards([f], 0.25); assert.equal(f.card, 1)

// walk phases cycle through all four
const ph = new Set<number>(); for (let t = 0; t < 2; t += 0.01) ph.add(phaseAt(f, t)); assert.equal(ph.size, CROWD.phases)

// O(n): 5000 members assign quickly
const big = Array.from({ length: 5000 }, () => at(rnd() * 200 - 100, rnd() * 200 - 100))
const t0 = performance.now(); for (let i = 0; i < 20; i++) { assign(big, 0, 0, 'medium'); stepFar(big, 0.016, 0, 0, 'medium') }
assert.ok((performance.now() - t0) / 20 < 8, 'well under a frame for 5000')
console.log('genre crowd rules tests passed')
