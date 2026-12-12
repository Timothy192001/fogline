import assert from 'node:assert/strict'
import { QUALITY, animNow, spriteKept, pickHigh, type Tier } from './quality.ts'

const TIERS: Tier[] = ['low', 'medium', 'high']
// Low is never heavier than Medium, Medium never heavier than High
for (const k of ['zombieDetail', 'squadDetail', 'zombieAnim', 'squadAnim'] as const) {
  const n = k.endsWith('Detail') ? 2 : 1 // both detail distances; the animation's distance (its [1] is a frame count)
  for (let i = 0; i < n; i++) assert.ok(QUALITY[k].low[i]! <= QUALITY[k].medium[i]! && QUALITY[k].medium[i]! <= QUALITY[k].high[i]!, `${k}[${i}]`)
}
for (const t of TIERS) {
  const [near, far] = QUALITY.zombieDetail[t]
  assert.ok(near > 0 && near < far, `zombie detail ${t}`)
  assert.ok(QUALITY.squadDetail[t][0] < QUALITY.squadDetail[t][1], `squad detail ${t}`)
  assert.ok(QUALITY.sprites[t] > 0 && QUALITY.sprites[t] <= 1)
}
assert.ok(QUALITY.zombieAnim.low[1] >= QUALITY.zombieAnim.medium[1])
assert.ok(QUALITY.sprites.low < QUALITY.sprites.medium)

// near bodies animate every frame; far ones every Nth
for (let f = 0; f < 12; f++) assert.equal(animNow('zombie', 'medium', 10, f), true)
const every = QUALITY.zombieAnim.low[1]
let n = 0
for (let f = 0; f < every * 10; f++) if (animNow('zombie', 'low', 200, f)) n++
assert.equal(n, 10)
assert.equal(animNow('squad', 'high', QUALITY.squadAnim.high[0] + 1, 1), false)

// sprites: all kept at 1, about the share kept otherwise, evenly spread
for (let i = 0; i < 50; i++) assert.equal(spriteKept('high', i), true)
let kept = 0, run = 0, longest = 0
for (let i = 0; i < 100; i++) { if (spriteKept('low', i)) { kept++; run = 0 } else longest = Math.max(longest, ++run) }
assert.equal(kept, Math.round(100 * QUALITY.sprites.low))
assert.ok(longest <= Math.ceil(1 / QUALITY.sprites.low))

// full models: only the nearest few within reach, and the ones that have it keep it against a close call
assert.deepEqual(pickHigh([3, 1, 2, 9], [false, false, false, false], 2, 5), [false, true, true, false])
assert.deepEqual(pickHigh([3, 1, 9], [false, false, false], 5, 5), [true, true, false])
assert.deepEqual(pickHigh([2.0, 1.9, 1], [true, false, false], 2, 5), [true, false, true])
assert.deepEqual(pickHigh([1, 2], [false, false], 0, 5), [false, false])
assert.ok(QUALITY.zombieHigh.low <= QUALITY.zombieHigh.medium && QUALITY.zombieHigh.medium <= QUALITY.zombieHigh.high)
