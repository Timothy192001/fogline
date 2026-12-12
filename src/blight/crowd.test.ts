// Step 45: the crowd split and the no-pop guard (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { crowdSplit } from './impostor.ts'
import { pickLevel, fullSet, LOD_FADE } from './lod.ts'
import { TIERS } from './tiers.ts'

assert.deepEqual(crowdSplit(60, 26), { real: 26, far: 34 })
assert.deepEqual(crowdSplit(5, 26), { real: 5, far: 0 })
assert.deepEqual(crowdSplit(-3, 26), { real: 0, far: 0 })
assert.deepEqual(crowdSplit(NaN, 26), { real: 0, far: 0 })
assert.deepEqual(crowdSplit(60.7, 60), { real: 60, far: 0 })
// nobody within 8 m ever changes level, whatever the distances and whatever level they were at
assert.equal(LOD_FADE.near, 8)
for (const d of [0, 2, 5, 7.9, 8]) for (const cur of [0, 1, 2]) assert.equal(pickLevel(d, cur, [3, 6]), 0)
// and every tier's first switch lies beyond the guard plus its hysteresis band, so the guard never fights the tiers
for (const t of Object.values(TIERS)) assert.ok(t.lod[0] * (1 - LOD_FADE.band) > LOD_FADE.near, 'tier lod[0] too near')
// the impostor line is past the .far line on every tier
for (const t of Object.values(TIERS)) assert.ok(t.lod[2] > t.lod[1] && t.lod[1] > t.lod[0])
// only the nearest `full` may be at full detail; ones already there keep their place against a near tie
assert.deepEqual(fullSet([30, 5, 12, 40], [false, false, false, false], 2), [false, true, true, false])
assert.deepEqual(fullSet([10, 10.5, 3], [false, true, false], 2), [false, true, true])
assert.deepEqual(fullSet([10, 13, 3], [false, true, false], 2), [true, false, true])
assert.deepEqual(fullSet([1, 2], [false, false], 5), [true, true])
assert.deepEqual(fullSet([], [], 3), [])
// every tier keeps a few at full detail, and fewer than it lets walk
for (const t of Object.values(TIERS)) assert.ok(t.fullDead >= 1 && t.fullDead < t.maxDead)
console.log('crowd tests passed')
