// Step 44: layer paint maths (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { GRIME, CHANNEL, splash } from './grime.ts'

// a splash: full amount at the centre, nothing at the edge, smooth and monotonic between; never past 1
assert.equal(splash(0, 0, 0.1, 0.8), 0.8)
assert.equal(splash(0.3, 0.1, 0.1, 0.8), 0.3)
assert.equal(splash(0.3, 0.2, 0.1, 0.8), 0.3)
let prev = 1
for (let d = 0; d <= 0.1; d += 0.005) { const v = splash(0, d, 0.1, 1); assert.ok(v <= prev + 1e-12); prev = v }
assert.ok(splash(0.9, 0, 0.1, 1) <= 1)
// repeated splashes build up but never exceed 1, and approach it
let v = 0
for (let i = 0; i < 50; i++) v = splash(v, 0.02, 0.1, 0.3)
assert.ok(v > 0.95 && v <= 1)
// layers: four channels, wet stored as dryness (an absent attribute reads clean and dry: 0, 0, 0, 1)
assert.deepEqual(Object.values(CHANNEL).sort(), [0, 1, 2, 3])
assert.equal(CHANNEL.wet, 3)
// rain soaks within a minute; drying takes several
assert.ok(1 / GRIME.rain < 60 && 1 / GRIME.dry > 300)
// blood dries over minutes; kneeling while moving muddies faster than kneeling still
assert.ok(GRIME.bloodDry >= 60 && GRIME.kneelMoving > GRIME.kneel)
console.log('grime tests passed')
