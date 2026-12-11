import assert from 'node:assert/strict'
import { Stamina, STAMINA } from './stamina.ts'

const s = new Stamina()
let t = 0
while (s.canSprint && t < 30) { s.update(0.05, { sprinting: true }); t += 0.05 }
assert.ok(t > 6 && t < 8, `sprint lasts about 7 s (got ${t.toFixed(2)})`)
assert.equal(s.spent, true)
assert.equal(s.winded, 1)
// resting: nothing for restDelay, then it refills; sprinting comes back at sprintAgain
s.update(1.0, { sprinting: false })
assert.equal(s.value, 0, 'no refill before the rest delay')
for (let i = 0; i < 20; i++) s.update(0.05, { sprinting: false })
assert.ok(s.value > 0)
for (let i = 0; i < 40; i++) s.update(0.05, { sprinting: false })
assert.ok(s.canSprint, 'can sprint again')
for (let i = 0; i < 200; i++) s.update(0.05, { sprinting: false })
assert.equal(s.value, STAMINA.max)
assert.equal(s.winded, 0)
// one-off costs
const m = new Stamina()
assert.ok(m.spend(STAMINA.meleeCost))
assert.equal(m.value, STAMINA.max - STAMINA.meleeCost)
// walking (not sprinting) never drains
const w = new Stamina(); for (let i = 0; i < 100; i++) w.update(0.1, { sprinting: false }); assert.equal(w.value, STAMINA.max)
console.log('stamina tests passed')
