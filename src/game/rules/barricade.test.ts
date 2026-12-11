import assert from 'node:assert/strict'
import { BARRICADE, Barricades, pickBarricade, tearTime } from './barricade.ts'

const xs = BARRICADE.xs
assert.equal(pickBarricade(3.5, xs, 0.1), xs.indexOf(3))
assert.equal(pickBarricade(3.5, xs, 0.99), -1) // the rest climb anywhere
assert.equal(pickBarricade(95, xs, 0.1), -1) // none near
assert.ok(tearTime('tank') < tearTime('shambler'))
assert.equal(tearTime('something new'), BARRICADE.tear.shambler)
// no barricade next to a mounted gun
for (const x of xs) assert.ok(Math.abs(Math.abs(x) - 8.8) > 2)

const b = new Barricades()
assert.equal(b.layers.length, 6)
for (let i = 0; i < 5; i++) assert.equal(b.tear(0), true)
assert.equal(b.broken(0), true)
assert.equal(b.tear(0), false)
assert.equal(b.repair(1, 1, 10), -1) // whole: nothing to do
// pays until the wave's cap, then rebuilds for nothing
let paid = 0
for (let k = 0; k < 3; k++) { for (let i = 0; i < 5; i++) b.tear(k); for (let i = 0; i < 5; i++) paid += b.repair(k, 1, 10) }
assert.equal(paid, BARRICADE.paidLayers(1) * 10)
assert.equal(b.layers[0], 5)
b.newWave()
b.tear(0)
assert.equal(b.repair(0, 2, 10), 10)
console.log('barricade tests passed')
