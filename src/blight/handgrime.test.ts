import assert from 'node:assert/strict'
import { HandGrime, HAND_GRIME, nailGrimeColor } from './handgrime.ts'

// a long fight: blood builds with each hit, tops out at 1, and dries after
const g = new HandGrime()
for (let i = 0; i < 10; i++) g.add('blood', HAND_GRIME.bloodPerHit)
assert.ok(Math.abs(g.blood - 10 * HAND_GRIME.bloodPerHit) < 1e-9)
assert.equal(g.dry, 0)
for (let i = 0; i < 100; i++) g.add('blood', HAND_GRIME.bloodPerHit)
assert.equal(g.blood, 1)
g.update(HAND_GRIME.bloodDrySeconds / 2, {})
assert.ok(Math.abs(g.dry - 0.5) < 1e-9)
g.update(HAND_GRIME.bloodDrySeconds, {})
assert.equal(g.dry, 1)
assert.equal(g.blood, 1, 'grime does not wear off by itself')

// mud only when crouching on wet ground; soot from a torch
const m = new HandGrime()
m.update(10, { crouchMoving: true, groundWet: 0 })
assert.equal(m.mud, 0)
m.update(10, { crouchMoving: true, groundWet: 1 })
assert.ok(Math.abs(m.mud - 10 * HAND_GRIME.mudPerSecond) < 1e-9)
m.update(100, { torch: true })
assert.ok(m.soot > 0.3)

// washing clears it
for (let i = 0; i < 120; i++) m.update(0.1, { washing: true })
assert.equal(m.mud, 0)
assert.equal(m.soot, 0)

// the nail tint follows the strongest layer
const n = new HandGrime()
assert.equal(nailGrimeColor(n).amount, 0)
n.add('mud', 0.5)
const t = nailGrimeColor(n)
assert.equal(t.amount, 0.5)
assert.ok(t.color.r > t.color.b)

// the change key moves when the hands visibly change
const k0 = n.key()
n.add('soot', 0.1)
assert.notEqual(n.key(), k0)

console.log('handgrime tests passed')
