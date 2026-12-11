import assert from 'node:assert/strict'
import { segSegDist } from './geom.ts'
const v = (x: number, y: number, z: number) => ({ x, y, z })
assert.ok(Math.abs(segSegDist(v(0, 0, 0), v(1, 0, 0), v(0, 1, 0), v(1, 1, 0)) - 1) < 1e-9) // parallel
assert.ok(segSegDist(v(-1, 0, 0), v(1, 0, 0), v(0, -1, 0.5), v(0, 1, 0.5)) - 0.5 < 1e-9) // crossing, 0.5 apart
assert.ok(Math.abs(segSegDist(v(0, 0, 0), v(1, 0, 0), v(2, 0, 0), v(3, 0, 0)) - 1) < 1e-9) // end to end
assert.equal(segSegDist(v(0, 0, 0), v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)), 0)
console.log('geom tests passed')
