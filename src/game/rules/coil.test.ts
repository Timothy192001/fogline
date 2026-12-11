import assert from 'node:assert/strict'
import { COIL, chain, bolt } from './coil.ts'

const s = COIL.base
// looking down -z from the origin; a line of zombies 3 m apart, plus one off to the side and one dead
const line = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: 0, y: 1, z: -8 - i * 3, alive: true }))
const list = [...line, { x: 30, y: 1, z: -8, alive: true }, { x: 0, y: 1, z: -6, alive: false }]
const r = chain(list, 0, 1, 0, 0, 0, -1, s)
assert.deepEqual(r.order, [0, 1, 2, 3, 4], 'starts nearest the aim and jumps down the line, up to 5')
assert.equal(r.damage[0], s.damage)
assert.ok(Math.abs(r.damage[1] - s.damage * s.keep) < 1e-9 && r.damage[4] < r.damage[3], 'loses a little each jump')
// the upgrade reaches more
assert.equal(chain(list, 0, 1, 0, 0, 0, -1, COIL.upgraded).order.length, 7)
assert.ok(COIL.upgraded.jumps > s.jumps && COIL.upgraded.jumpRange > s.jumpRange && COIL.upgraded.damage > s.damage)
// nothing in the cone: no arc
assert.deepEqual(chain(list, 0, 1, 0, 1, 0, 0, s).order, [])
// a gap wider than a jump stops the chain
const gap = [{ x: 0, y: 1, z: -10, alive: true }, { x: 0, y: 1, z: -10 - s.jumpRange - 1, alive: true }]
assert.deepEqual(chain(gap, 0, 1, 0, 0, 0, -1, s).order, [0])
// out of range
assert.deepEqual(chain([{ x: 0, y: 1, z: -s.range - 1, alive: true }], 0, 1, 0, 0, 0, -1, s).order, [])
// the first is the one best lined up with the aim, even if another is closer but off to the side
const two = [{ x: 2.5, y: 1, z: -6, alive: true }, { x: 0, y: 1, z: -12, alive: true }]
assert.equal(chain(two, 0, 1, 0, 0, 0, -1, s).order[0], 1)
// bolts start and end on the points
let k = 1
const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647 }
const b = bolt(0, 0, 0, 0, 0, -10, 8, 0.1, rnd)
assert.equal(b.length, 24)
assert.deepEqual(b.slice(0, 3), [0, 0, 0])
assert.deepEqual(b.slice(-3), [0, 0, -10])
for (let i = 0; i < 8; i++) assert.ok(Math.abs(b[i * 3]) <= 1.0001)
console.log('coil tests passed')
