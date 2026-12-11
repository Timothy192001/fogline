import assert from 'node:assert/strict'
import { allowBuzz } from './haptics.ts'

const r: number[] = []
let n = 0
for (let t = 0; t < 1000; t += 10) if (allowBuzz(r, t)) n++
assert.equal(n, 8) // 100 asks in one second: 8 go out
assert.equal(allowBuzz(r, 1005), true) // the first one has aged out
console.log('haptics tests passed')
