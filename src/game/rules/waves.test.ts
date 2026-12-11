import assert from 'node:assert/strict'
import { waveSize, tanksIn, waveMakeup } from './waves.ts'
import { ROUNDS } from './rounds.ts'

// sizes: 6 + 4n, +n on big waves
assert.equal(waveSize(1), 10)
assert.equal(waveSize(2), 14)
assert.equal(waveSize(4), 22)
assert.equal(waveSize(5), 31)
assert.equal(waveSize(10), 56)
// tanks only on big waves
assert.equal(tanksIn(4), 0)
assert.equal(tanksIn(5), 2)
assert.equal(tanksIn(10), 3)

// a seeded random so the test is the same every run
function seeded(s: number) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
const count = (n: number, kind: string) => {
  let c = 0
  for (let k = 0; k < 40; k++) c += waveMakeup(n, seeded(k + 1)).filter((x) => x === kind).length
  return c
}
for (let n = 1; n <= 30; n++) assert.equal(waveMakeup(n, seeded(n)).length, waveSize(n), `wave ${n} size`)
assert.equal(count(1, 'crawler'), 0, 'no crawlers on wave 1')
assert.ok(count(2, 'crawler') > 0, 'crawlers from wave 2')
assert.equal(count(2, 'runner'), 0, 'no runners on wave 2')
assert.ok(count(3, 'runner') > 0, 'runners from wave 3')
assert.equal(count(4, 'tank'), 0, 'no tanks on wave 4')
assert.equal(count(5, 'tank'), 40 * tanksIn(5), 'tanks on wave 5')
assert.ok(ROUNDS.runnerMax <= 0.5)
console.log('waves tests passed')
