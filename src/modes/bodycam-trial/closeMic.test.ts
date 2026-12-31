import assert from 'node:assert/strict'
import { CLOSE_MIC, closeVoice } from './closeMic.ts'

const db = (gain: number) => 20 * Math.log10(gain)

// Across the hall nothing changes: the panner already does the falloff.
for (const distance of [1.5, 2, 6, 12, Infinity, NaN]) {
  assert.deepEqual(closeVoice(distance), { gain: 1, boom: 0, direct: 0 }, `untouched at ${distance} m`)
}

// Halving the distance to the lips is 6 dB, all the way in to the limit.
const at = (lips: number) => closeVoice(lips + CLOSE_MIC.lips)
assert.ok(Math.abs(db(at(0.5).gain) - db(at(1).gain) - 6.02) < 0.01)
// A clawing zombie hangs its head a little over half a metre from the lens.
assert.ok(db(closeVoice(0.56).gain) > 8, 'a scream in the face is far louder than one at arm’s length')
assert.ok(db(closeVoice(0).gain) < 11, 'but never without limit')
assert.deepEqual(closeVoice(0), closeVoice(CLOSE_MIC.nearest))

// It swells as the head comes in. No steps to click, nothing that dips.
let last = closeVoice(1.6)
for (let d = 1.6; d >= 0; d -= 0.005) {
  const next = closeVoice(d)
  for (const key of ['gain', 'boom', 'direct'] as const) {
    assert.ok(next[key] >= last[key] - 1e-12, `${key} grows at ${d}`)
  }
  assert.ok(db(next.gain) - db(last.gain) < 0.13 && next.boom - last.boom < 0.13 && next.direct - last.direct < 0.01)
  last = next
}

// Only a mouth right on the microphone gets past the automatic gain.
assert.equal(at(CLOSE_MIC.boomFrom).direct, 0)
assert.ok(at(0.75).direct < 0.25 * CLOSE_MIC.direct)
assert.equal(closeVoice(0).direct, CLOSE_MIC.direct)
