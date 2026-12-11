import assert from 'node:assert/strict'
import { CRATE, pickGun, odds, CrateState } from './crate.ts'

// the picker matches the table: 100 000 rolls land within a point of each weight's share
const n = 100000, seen: Record<string, number> = {}
for (let i = 0; i < n; i++) { const g = pickGun((i + 0.5) / n); seen[g] = (seen[g] ?? 0) + 1 }
const o = odds()
for (const e of CRATE.table) assert.ok(Math.abs(seen[e.gun] / n - o[e.gun]!) < 0.01, e.gun)
// never what you carry
for (let r = 0; r < 1; r += 0.01) { const g = pickGun(r, ['rifle', 'pistol']); assert.ok(g !== 'rifle' && g !== 'pistol') }
const o2 = odds(['rifle', 'pistol'])
assert.ok(Math.abs(o2.shotgun! - 32 / CRATE.table.filter((e) => e.gun !== 'rifle' && e.gun !== 'pistol').reduce((s, e) => s + e.w, 0)) < 1e-9)
// carrying everything: the whole table
assert.ok(CRATE.table.some((e) => e.gun === pickGun(0.5, ['rifle', 'pistol', 'shotgun', 'mg'])))
// edges
assert.equal(pickGun(0), CRATE.table[0].gun)
assert.equal(pickGun(1), CRATE.table[CRATE.table.length - 1].gun)

// a seeded crate through its life
let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const c = new CrateState(rnd)
assert.ok(c.limit >= CRATE.moveAfter[0] && c.limit <= CRATE.moveAfter[1])
let pay = 500
const spend = (k: number) => { if (k > pay) return false; pay -= k; return true }
const all = () => true
assert.equal(c.open(spend, []), false) // can't afford
assert.equal(c.phase, 'idle')
pay = 100000
const step = (sec: number) => { const ev: string[] = []; for (let t = 0; t < sec; t += 0.05) ev.push(...c.update(0.05, all)); return ev }
assert.equal(c.open(spend, ['rifle', 'pistol']), true)
assert.equal(pay, 100000 - CRATE.cost)
assert.equal(c.open(spend, []), false) // busy
assert.equal(c.take(), null) // still rolling
let ev = step(CRATE.roll + 0.1)
assert.ok(ev.includes('landed'))
assert.equal(c.phase, 'offer')
const g = c.take()
assert.ok(g !== null && g !== 'rifle' && g !== 'pistol')
// not taken in time: lost
c.open(spend, [])
ev = step(CRATE.roll + CRATE.take + 0.2)
assert.ok(ev.includes('lost'))
assert.equal(c.take(), null)
// it moves after its limit, to another open spot, and comes back up
const start = c.spot
let guard = 0
while (c.phase !== 'sinking' && guard++ < 20) { c.open(spend, []); step(CRATE.roll + 0.1); c.take() }
assert.equal(c.phase, 'sinking')
ev = step(CRATE.sink + 0.1)
assert.ok(ev.includes('slam') && ev.includes('moved'))
assert.equal(ev.filter((e) => e === 'slam').length, 1)
assert.notEqual(c.spot, start)
assert.equal(c.open(spend, []), false) // rising
ev = step(CRATE.rise + 0.1)
assert.ok(ev.includes('up'))
assert.equal(c.phase, 'idle')
// with only the fire trench open it stays put
const d = new CrateState(rnd)
d.phase = 'sinking'
const onlyLine = (a: string) => a === 'line'
for (let t = 0; t < CRATE.sink + 0.1; t += 0.05) d.update(0.05, onlyLine)
assert.equal(d.spot, 0)
// spots: one per area the plan names
assert.deepEqual(CRATE.spots.map((s) => s.area), ['line', 'support', 'ruin'])
console.log('crate ok')
