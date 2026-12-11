import assert from 'node:assert/strict'
import { STALKER, aimedAt, pinOutcome, leapAt, circleFor } from './stalker.ts'

// aimed at: straight down the line, yes; off to the side, no; right on top, no
assert.equal(aimedAt(0, 0, 0, -1, 0, -20), true)
assert.equal(aimedAt(0, 0, 0, -1, 0.5, -20), true)
assert.equal(aimedAt(0, 0, 0, -1, 8, -20), false)
assert.equal(aimedAt(0, 0, 0, -1, 0, 20), false)
assert.equal(aimedAt(0, 0, 0, -1, 0, -0.1), false)
// the pin: mash enough and it's off; too long and you're down; otherwise held
assert.equal(pinOutcome(1, STALKER.pin.mash), 'free')
assert.equal(pinOutcome(STALKER.pin.downAfter, 2), 'down')
assert.equal(pinOutcome(1, 2), 'held')
assert.equal(pinOutcome(STALKER.pin.downAfter + 1, STALKER.pin.mash), 'free') // the last press counts
// the leap: starts and lands where it should, up in the middle
assert.deepEqual(leapAt(0, 0, 0, 0, 4, 1, -2), [0, 0, 0])
assert.deepEqual(leapAt(1, 0, 0, 0, 4, 1, -2).map((v) => Math.round(v * 1e6) / 1e6), [4, 1, -2])
assert.ok(leapAt(0.5, 0, 0, 0, 4, 0, 0)[1] > 0.9)
// circling time within its range
assert.equal(circleFor(0), STALKER.circleTime[0])
assert.equal(circleFor(1), STALKER.circleTime[1])
// from round 12
const { specialsIn } = await import('./rounds.ts')
assert.equal(specialsIn(11, 'stalker'), 0)
assert.ok(specialsIn(12, 'stalker') >= 1)
console.log('stalker tests passed')
