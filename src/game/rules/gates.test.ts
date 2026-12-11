import assert from 'node:assert/strict'
import { GATES, GateState } from './gates.ts'

const g = new GateState()
let pay = 500
const spend = (c: number) => { if (c > pay) return false; pay -= c; return true }
assert.equal(g.isOpen('line'), true)
assert.equal(g.isOpen('line-west'), false)
assert.equal(g.open('west', spend), 'poor')
assert.equal(pay, 500) // nothing taken
assert.deepEqual(g.spans(), [[-52, 100]])
assert.equal(g.spanAt(-60), null)
// spawns only in front of the open part
for (let r = 0; r <= 1; r += 0.05) { const x = g.spawnX(r); assert.ok(x >= -48 && x <= 96, String(x)) }
pay = 800
assert.equal(g.open('west', spend), 'opened')
assert.equal(pay, 50)
assert.equal(g.open('west', spend), 'already')
assert.equal(pay, 50)
assert.deepEqual(g.spans(), [[-100, 100]]) // the two spans join
assert.ok(g.spawnX(0) < -90)
assert.equal(g.open('nope', spend), 'unknown')
g.reset()
assert.equal(g.isOpen('line-west'), false)
assert.equal(GATES.list[0].cost, 750)
// the communication trench gate opens the support line (not a stretch of the fire trench)
const h = new GateState()
let p2 = 1000
assert.equal(h.open('comm', (c) => { if (c > p2) return false; p2 -= c; return true }), 'opened')
assert.equal(h.isOpen('support'), true)
assert.deepEqual(h.spans(), [[-52, 100]])
assert.equal(GATES.list.find((d) => d.id === 'hq')!.cost, 1250)
console.log('gates tests passed')
