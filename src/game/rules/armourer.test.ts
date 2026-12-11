import assert from 'node:assert/strict'
import { ARMOURER, BenchState, upgrade } from './armourer.ts'
import { GUNS, type GunDef } from './guns.ts'

// the service rifle's numbers
const rifle: GunDef = GUNS.rifle
const up = upgrade(rifle)
assert.equal(up.name, "Kingsman's Rifle")
assert.equal(up.damage.torso, 220) // twice
assert.ok(up.mag > rifle.mag && up.spare > rifle.spare)
assert.ok(up.upgraded && up.pitch! < 1)
assert.equal(rifle.name, 'Service rifle') // the base is untouched
assert.equal(rifle.damage.torso, 110)
// every gun has a line with about twice the damage, a bigger magazine and more spare
for (const L of Object.values(ARMOURER.lines)) { assert.ok(L.damage >= 1.8 && L.damage <= 2.3); assert.ok(L.pitch < 1) }

const b = new BenchState()
let pay = 4000
const spend = (c: number) => { if (c > pay) return false; pay -= c; return true }
assert.equal(b.put('rifle', false, spend, false), 'nopower')
assert.equal(b.put('rifle', false, spend, true), 'poor')
pay = 10000
assert.equal(b.put('rifle', true, spend, true), 'done') // once per gun
assert.equal(pay, 10000)
assert.equal(b.put('rifle', false, spend, true), 'working')
assert.equal(pay, 5000)
assert.equal(b.put('mg', false, spend, true), 'busy')
assert.equal(b.take(), null)
let ev = null
for (let t = 0; t < ARMOURER.work + 0.1; t += 0.1) ev = b.update(0.1) ?? ev
assert.equal(ev, 'ready')
assert.equal(b.take(), 'rifle')
assert.equal(b.phase, 'idle')
// your only gun: refused
assert.equal(b.put('rifle', false, spend, true, 1), 'alone')
// left on the bench too long: gone
b.put('mg', false, spend, true)
for (let t = 0; t < ARMOURER.work + 0.1; t += 0.1) b.update(0.1)
let expired = false
for (let t = 0; t < ARMOURER.take + 0.2; t += 0.1) if (b.update(0.1) === 'expired') expired = true
assert.ok(expired)
assert.equal(b.take(), null)
assert.equal(b.phase, 'idle')
console.log('armourer ok')
