import assert from 'node:assert/strict'
import { ROUNDS, roundSize, tanksIn, runnerShare, healthMul, maxAliveFor, specialsFor, specialsIn, roundMakeup } from './rounds.ts'

// rounds 1, 5, 10, 20, 30, 50
assert.equal(roundSize(1), 10)
assert.equal(roundSize(5), 31) // a big push: +5
assert.equal(roundSize(10), 56)
assert.equal(roundSize(20), 6 + 40 + 15 + 20)
assert.equal(roundSize(30), 6 + 40 + 30 + 30)
assert.equal(roundSize(50), 6 + 40 + 60 + 50)
assert.deepEqual([1, 5, 10, 20, 30, 50].map(tanksIn), [0, 2, 3, 5, 7, 11])
assert.equal(runnerShare(2), 0)
assert.ok(runnerShare(3) > 0)
assert.equal(runnerShare(50), ROUNDS.runnerMax)
assert.equal(healthMul(1), 1)
assert.ok(Math.abs(healthMul(10) - (1 + 9 * ROUNDS.health.gentle)) < 1e-9)
// gently to round 10, then faster
assert.ok(healthMul(11) - healthMul(10) > healthMul(10) - healthMul(9))
for (const r of [5, 20, 30, 50]) assert.ok(healthMul(r) > healthMul(r - 1), `health rises at ${r}`)
assert.equal(maxAliveFor(1, 18), ROUNDS.alive.start + ROUNDS.alive.perRound)
assert.equal(maxAliveFor(50, 18), 18)
assert.equal(maxAliveFor(50, 24), 24)
// the specials have slots, empty until their steps; the Howler from round 8 (Step 50)
assert.deepEqual(specialsFor(5), [])
assert.deepEqual(specialsFor(7), ['gasbag'])
assert.deepEqual(specialsFor(50).sort(), ['brute', 'gasbag', 'howler', 'stalker'])
assert.ok(!specialsFor(9).includes('brute') && specialsFor(10).includes('brute'))
assert.equal(specialsIn(7, 'howler'), 0)
assert.equal(specialsIn(8, 'howler'), 1)
assert.equal(specialsIn(60, 'howler'), 2)
assert.equal(specialsIn(11, 'stalker'), 0)
assert.ok(ROUNDS.specials.howler.from === 8 && ROUNDS.specials.gasbag.from === 6 && ROUNDS.specials.stalker.from === 12 && ROUNDS.specials.brute.from === 10)

// never negative, never overflowing, always whole numbers; counts only ever grow (big pushes aside)
let prev = 0
for (let r = 1; r <= 1000; r++) {
  const n = roundSize(r), h = healthMul(r)
  assert.ok(Number.isInteger(n) && n > 0 && n < 1e6, `size ${r}`)
  assert.ok(Number.isFinite(h) && h >= 1 && h < 100, `health ${r}`)
  assert.ok(tanksIn(r) <= n)
  if (r % ROUNDS.bigEvery !== 0 && (r - 1) % ROUNDS.bigEvery !== 0) assert.ok(n >= prev, `size grows at ${r}`)
  prev = n
}
assert.equal(roundSize(0), roundSize(1)) // nonsense in, round 1 out
assert.equal(healthMul(-3), 1)

// the makeup has the right size and kinds
function seeded(s: number) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
for (const r of [1, 5, 10, 20, 30, 50]) {
  const q = roundMakeup(r, seeded(r))
  assert.equal(q.length, roundSize(r))
  assert.equal(q.filter((k) => k === 'tank').length, tanksIn(r))
  assert.equal(q.filter((k) => k === 'howler').length, specialsIn(r, 'howler'))
}
console.log('rounds tests passed')
