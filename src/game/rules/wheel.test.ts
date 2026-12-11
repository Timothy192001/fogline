import assert from 'node:assert/strict'
import { WHEEL, wheelPick, wheelSpot, SwapHold } from './wheel.ts'

// two guns: top and bottom; three: top, lower right, lower left
assert.equal(wheelPick(2, 0, -1, 0.1), 0)
assert.equal(wheelPick(2, 0, 1, 0.1), 1)
assert.equal(wheelPick(3, 0, -1, 0.1), 0)
assert.equal(wheelPick(3, 1, 0.6, 0.1), 1)
assert.equal(wheelPick(3, -1, 0.6, 0.1), 2)
assert.equal(wheelPick(3, 0.01, 0.01, 0.1), -1, 'inside the dead zone: nothing')
assert.equal(wheelPick(0, 1, 1, 0.1), -1)
// the spots match the picks
for (const n of [2, 3, 4]) for (let i = 0; i < n; i++) { const [x, y] = wheelSpot(i, n); assert.equal(wheelPick(n, x, y, 0.1), i) }
// tap vs hold
const h = new SwapHold()
assert.equal(h.update(0.05, true), null)
assert.equal(h.update(0.05, false), 'tap')
assert.equal(h.update(0.05, false), null, 'nothing more until the next press')
h.update(0.05, true)
for (let t = 0; t < WHEEL.hold + 0.05; t += 0.05) h.update(0.05, true)
assert.equal(h.open, true)
assert.equal(h.update(0.05, false), 'pick')
assert.equal(h.open, false)
console.log('wheel tests passed')
