import assert from 'node:assert/strict'
import { TURNING, turnStep, treatBitten } from './turning.ts'

// not bitten stays not bitten; a bitten man turns after the set time, never past 1
assert.equal(turnStep(-1, 100, true, 720), -1)
{ let p = 0; for (let t = 0; t < TURNING.nightShare * 720 - 1; t++) p = turnStep(p, 1, true, 720); assert.ok(p < 1); p = turnStep(p, 2, true, 720); assert.equal(p, 1) }
{ let p = 0; for (let t = 0; t < TURNING.holdSec; t++) p = turnStep(p, 1, false, 720); assert.ok(Math.abs(p - 1) < 1e-9) }
// the Aid Post treats bitten men from its level, while the medicine lasts
assert.deepEqual(treatBitten([3, 7], 1, 2, 10), { treated: [], used: 0 })
assert.deepEqual(treatBitten([3, 7], 2, 2, 10), { treated: [3, 7], used: 2 * TURNING.medicine })
assert.deepEqual(treatBitten([3, 7], 3, 2, TURNING.medicine + 1), { treated: [3], used: TURNING.medicine })
console.log('turning ok')
