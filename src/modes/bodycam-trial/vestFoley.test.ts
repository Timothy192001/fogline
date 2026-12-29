import assert from 'node:assert/strict'
import { DOWN, collapse, dark } from './down.ts'
import { vestCue, vestSound } from './vestFoley.ts'

// Same five pulls on a slow phone and a fast display. A paused frame or
// the following step must never replay the sound at an exact boundary.
for (const dt of [0.075, 1 / 30, 0.01, 1 / 144]) {
  const heard = []
  for (let t = 0; t < DOWN.up; t += dt) {
    assert.equal(vestCue(t, t), undefined)
    const cue = vestCue(t, t + dt)
    if (!cue) continue
    assert.equal(cue === 'vestDrag', dark(t + dt, true))
    assert.ok(collapse(t + dt + 0.03).tug > 0.35)
    assert.equal(collapse(t + dt, true).tug, 0)
    if (cue === 'vestDrag') assert.ok(t + dt + 0.46 / 0.96 < DOWN.wake)
    heard.push(cue)
  }
  assert.deepEqual(heard, ['vestGrab', 'vestGrab', 'vestGrab', 'vestDrag', 'vestDrag'])
}
const first = DOWN.ground + DOWN.tugDelay
assert.equal(vestCue(first - 0.01, first), 'vestGrab')
assert.equal(vestCue(first, first + 0.01), undefined)

for (const sr of [24000, 44100, 48000]) {
  for (const kind of ['vestGrab', 'vestDrag'] as const) {
    const samples = vestSound(sr, 31, kind)
    assert.deepEqual(samples, vestSound(sr, 31, kind))
    const other = vestSound(sr, 48, kind)
    assert.ok(samples.some((x, i) => x !== other[i]))
    assert.ok(samples[0] === 0)
    assert.ok(samples.at(-1) === 0)
    assert.ok(samples.every(s => Math.abs(s) < 0.73))
    const rms = (from: number, to: number) => {
      const slice = samples.subarray(Math.round(from * sr), Math.round(to * sr))
      return Math.sqrt(slice.reduce((sum, x) => sum + x * x, 0) / slice.length)
    }
    assert.ok(rms(0.045, 0.09) > 2 * rms(0, 0.015))
    if (kind === 'vestDrag') assert.ok(rms(0.24, 0.33) > 0.01)
    else assert.ok(samples.length < sr * 0.24)
  }
}
