import assert from 'node:assert/strict'
import { GAS, cloudRadius, cloudThickness, gasAt, gasDamage, coughGap } from './gas.ts'

// the cloud spreads to its full size, then thins away and is gone
assert.ok(cloudRadius(0) < cloudRadius(0.5) && cloudRadius(5) === GAS.cloud.radius)
assert.equal(cloudThickness(1), 1)
assert.ok(cloudThickness(GAS.cloud.life - 1) < 1 && cloudThickness(GAS.cloud.life - 1) > 0)
assert.equal(cloudThickness(GAS.cloud.life), 0)
assert.equal(cloudThickness(-1), 0)
// thickest in the middle, none outside or above it
const c = [{ x: 0, z: 0, t: 3 }]
assert.equal(gasAt(c, 0, 0), 1)
assert.ok(gasAt(c, 3, 0) > 0 && gasAt(c, 3, 0) < gasAt(c, 1, 0))
assert.equal(gasAt(c, 5, 0), 0)
assert.equal(gasAt(c, 0, 0, 10), 0)
assert.equal(gasAt([], 0, 0), 0)
// gone after its life
assert.equal(gasAt([{ x: 0, z: 0, t: GAS.cloud.life + 1 }], 0, 0), 0)
// a mask keeps it out
assert.equal(gasDamage(1), GAS.dps)
assert.equal(gasDamage(1, true), GAS.dps * GAS.mask)
assert.equal(gasDamage(0), 0)
// coughing comes faster in thick gas
assert.ok(coughGap(1) < coughGap(0.2))
console.log('gas tests passed')
// the Gasbag: from round 6, a slow one
const { ROUNDS, specialsIn } = await import('./rounds.ts')
const { ZOMBIES } = await import('./zombies.ts')
assert.equal(specialsIn(5, 'gasbag'), 0)
assert.ok(specialsIn(6, 'gasbag') >= 1 && specialsIn(60, 'gasbag') <= (ROUNDS.specials.gasbag.max ?? 99))
assert.ok(ZOMBIES.speed.gasbag[1] < ZOMBIES.speed.shambler[0])
console.log('gasbag tests passed')

// gas rounds (Step 52): the first between rounds 6 and 8, then every 6-8
const { GAS_ROUND, nextGasRound, gasMakeup, roundGas } = await import('./gas.ts')
assert.equal(nextGasRound(0, 0), 6)
assert.equal(nextGasRound(0, 0.999), 8)
for (let r = 0; r <= 1; r += 0.1) { const n = nextGasRound(7, r); assert.ok(n >= 13 && n <= 15, `next ${n}`) }
// only Gasbags and runners, some of each, smaller than a normal round
let s = 7
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
const q = gasMakeup(40, rnd)
assert.equal(q.length, Math.round(40 * GAS_ROUND.size))
assert.ok(q.includes('gasbag') && q.includes('runner') && q.every((k) => k === 'gasbag' || k === 'runner'))
assert.ok(gasMakeup(1, rnd).length >= 4)
// the gas rolls in, then clears
assert.equal(roundGas(0), 0)
assert.equal(roundGas(GAS_ROUND.roll), GAS_ROUND.level)
assert.ok(roundGas(GAS_ROUND.roll / 2) < GAS_ROUND.level)
assert.equal(roundGas(0, true), GAS_ROUND.level)
assert.equal(roundGas(GAS_ROUND.clear, true), 0)
console.log('gas round tests passed')
