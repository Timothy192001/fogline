import assert from 'node:assert/strict'
import { TRAPS, TrapTimer, buyTrap, trapLabel, inLiveWire, inPetrol, MineField, mineHurt, Ticker } from './traps.ts'
import { RUIN, inRuin } from './ruin.ts'

// where they are
assert.ok(inLiveWire(0, TRAPS.wire.z) && !inLiveWire(0, TRAPS.wire.z + 1.2) && !inLiveWire(TRAPS.wire.x1 + 1, TRAPS.wire.z))
const p = TRAPS.petrol
assert.ok(inPetrol(-30, p.z) && !inPetrol(-30, p.z + 1) && inRuin(p.x0, p.z) && inRuin(p.x1, p.z))
assert.ok(inRuin(p.valve[0], p.valve[1]), 'valve inside the ruin')
// the back breaches lead into the channel's far side: zombies coming in from behind must cross it
for (const b of RUIN.breaches.filter((b) => b.in[1] < p.z)) assert.ok(b.in[0] > p.x0 && b.in[0] < p.x1, 'breach crosses channel')

// buying: power, Pay, busy; then on, cool, ready
let pay = 1500
const spend = (n: number) => (pay >= n ? ((pay -= n), true) : false)
const w = new TrapTimer(TRAPS.wire.secs, TRAPS.wire.cool)
assert.equal(buyTrap('wire', w, spend, false), 'power')
assert.equal(trapLabel('wire', w, false), 'electric wire: needs power')
assert.equal(buyTrap('wire', w, spend, true), 'ok')
assert.equal(pay, 500)
assert.equal(buyTrap('wire', w, spend, true), 'busy')
assert.match(trapLabel('wire', w, true), /live 25 s/)
assert.equal(w.update(TRAPS.wire.secs), 'off')
assert.equal(w.phase, 'cool')
assert.match(trapLabel('wire', w, true), /ready in 60 s/)
assert.equal(w.update(TRAPS.wire.cool - 1), null)
assert.equal(w.update(1), 'ready')
assert.equal(buyTrap('wire', w, spend, true), 'poor')
const f = new TrapTimer(TRAPS.petrol.secs, TRAPS.petrol.cool)
assert.equal(buyTrap('petrol', f, () => true, false), 'ok') // no power needed

// damage ticks
const tk = new Ticker(0.5)
assert.equal(tk.step(0.3), 0)
assert.equal(tk.step(0.3), 1)
assert.equal(tk.step(1.0), 2)

// mines
const m = new MineField()
assert.equal(m.canPlace(0, -10), false) // none carried
pay = 700
assert.equal(m.buy(spend), 'poor')
pay = 2000
assert.equal(m.buy(spend), 'ok')
assert.equal(m.carried, 4)
assert.equal(m.buy(spend), 'carrying')
assert.equal(m.canPlace(0, -1.5), false) // still in the trench
assert.equal(m.canPlace(0, -10, true), false) // blocked (the ruin)
assert.ok(m.place(0, -10))
assert.equal(m.place(1, -10), null) // too close to the first
assert.ok(m.place(5, -10) && m.place(10, -10) && m.place(15, -10))
assert.equal(m.carried, 0)
assert.equal(m.place(20, -10), null)
assert.equal(m.buy(spend), 'cool')
// a zombie walks onto one: it jumps, then bursts
let r = m.update(0.1, [{ x: 0.5, z: -10.5 }])
assert.equal(r.jumped.length, 1)
r = m.update(TRAPS.mines.jump, [])
assert.equal(r.burst.length, 1)
assert.equal(m.mines.filter((k) => k.phase === 'armed').length, 3)
assert.equal(mineHurt(0), TRAPS.mines.hurt)
assert.equal(mineHurt(TRAPS.mines.reach), 0)
assert.ok(mineHurt(2) > mineHurt(4))
m.update(TRAPS.mines.cool, [])
assert.equal(m.buy(spend), 'ok') // the box is back after its cool-down
m.reset()
assert.equal(m.carried, 0)
console.log('traps tests passed')
