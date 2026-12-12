import assert from 'node:assert/strict'
import { WALLS, makeSegment, pickWeakest, claw, burst, repair, repairCost, tierUnlocked, trapSlow, type Segment } from './walls.ts'

assert.deepEqual(Object.values(WALLS.tiers).map((t) => [t.materials, t.hp]), [[2, 200], [4, 600], [6, 1200], [10, 2500]])
assert.equal(makeSegment(0, 'gate', 0, 0).hp, 600); assert.equal(makeSegment(0, 'gate', 0, 0, true).hp, 1200)
// pick the weakest within 20 m
const segs: Segment[] = [makeSegment(1, 'sandbag', 0, 0), makeSegment(2, 'fence', 8, 0), makeSegment(3, 'fence', 30, 0), makeSegment(4, 'fence', -8, 0)]
segs[3].hp = 150
assert.equal(pickWeakest(segs, 0, 5)?.id, 4, 'weakest in reach')
assert.equal(pickWeakest(segs, 25, 0)?.id, 3, 'only the far one in reach')
segs[3].hp = 200
assert.equal(pickWeakest(segs, 6, 0)?.id, 2, 'tie: the nearest')
assert.equal(pickWeakest(segs, 0, 80), null)
// 20 walkers break a fence in 200 / (20 x 6) s
const fence = makeSegment(9, 'fence', 0, 0)
let t = 0, broke = false
while (!broke) { t += 0.1; for (let i = 0; i < 20 && !broke; i++) broke = claw(fence, 'walker', 0.1) }
assert.ok(Math.abs(t - 200 / 120) < 0.11, `fence fell after ${t}`)
// a scripted crowd: 20 walkers at a line of fences all go for the weakest and work along the line
const line = [0, 4, 8, 12].map((x, i) => makeSegment(i, 'fence', x, 0))
line[2].hp = 50
let time = 0
const order: number[] = []
while (line.some((s) => s.hp > 0) && time < 60) {
  time += 0.1
  for (let w = 0; w < 20; w++) { const s = pickWeakest(line, 6, 3); if (s && claw(s, 'walker', 0.1)) order.push(s.id) }
}
assert.equal(order[0], 2, 'the damaged one goes first'); assert.equal(order.length, 4)
// a brute hits 5x a walker; a bloater burst takes 300 within 4 m
const b = makeSegment(0, 'sandbag', 0, 0); claw(b, 'brute', 1); assert.equal(b.hp, 570)
const near = [makeSegment(0, 'fence', 0, 0), makeSegment(1, 'barrier', 3, 0), makeSegment(2, 'fence', 10, 0)]
assert.deepEqual(burst(near, 0, 0).map((s) => s.id), [0]); assert.equal(near[1].hp, 900); assert.equal(near[2].hp, 200)
// repair
const r = makeSegment(0, 'sandbag', 0, 0); r.hp = 300
assert.equal(repairCost(r), 2)
assert.equal(repair(r, 20), 20); assert.equal(r.hp, 420)
assert.ok(Math.abs(repair(r, 500) - 30) < 1e-9); assert.equal(r.hp, 600); assert.equal(repairCost(r), 0)
// unlocks and traps
assert.equal(tierUnlocked('barrier', { buildings: [], research: [] }), false); assert.equal(tierUnlocked('barrier', { buildings: ['workshop'], research: [] }), false); assert.equal(tierUnlocked('barrier', { buildings: ['workshop'], research: ['betterwalls'] }), true)
assert.equal(tierUnlocked('concrete', { buildings: ['workshop'], research: [] }), false); assert.equal(tierUnlocked('concrete', { buildings: [], research: ['fortification'] }), true)
assert.equal(trapSlow(true, false), 0.5); assert.ok(Math.abs(trapSlow(false, true) - 0.3) < 1e-9); assert.ok(Math.abs(trapSlow(true, true) - 0.15) < 1e-9)
console.log('holdfast wall tests passed')
