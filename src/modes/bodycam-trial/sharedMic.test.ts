import assert from 'node:assert/strict'
import { dbToGain } from '../../engine/mix.ts'
import { SHUT, makeSharedGain, shutDepth } from './sharedMic.ts'

const db = (gain: number) => 20 * Math.log10(gain)
const close = (a: number, b: number, by: number, why: string) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} against ${b}`)

// Untouched until the first shot, and open again a second and a half after of it.
{
  const mic = makeSharedGain()
  assert.equal(mic.gain(0), 1)
  mic.shot(10, 1)
  close(mic.gain(10), 1, 1e-9, 'starts open')
  close(db(mic.gain(10.01)), -22, 1e-6, 'shuts at once')
  assert.ok(db(mic.gain(10.25)) < -16, 'stays shut while the shot rings')
  assert.ok(db(mic.gain(11)) > -3, 'and is nearly back a second later')
  assert.equal(mic.gain(11.51), 1)
}

// Readings of the real microphone between the points kept: one shot, and the
// last of four fired as fast as the trigger allows.
for (const [shots, readings] of [
  [1, [[0.04, -20], [0.15, -18], [0.6, -6.8], [0.8, -3.6], [1, -2.9]]],
  [4, [[0.04, -23.1], [0.15, -19.6], [0.6, -7.6], [0.8, -4.7], [1, -3]]],
] as const) {
  const mic = makeSharedGain()
  for (let i = 0; i < shots; i++) mic.shot(1 + 0.15 * i, 1)
  const last = 1 + 0.15 * (shots - 1)
  for (const [after, want] of readings) close(db(mic.gain(last + after)), want, 2.6, `${shots} shots, ${after} s`)
}

// A second shot carries on from where the first had got to: no click upwards,
// and never any deeper than one shot goes.
for (const gap of [0.003, 0.15, 0.62, 1.3, 5]) {
  const mic = makeSharedGain()
  mic.shot(0, 1)
  const before = mic.gain(gap)
  const [from, ...rest] = mic.shot(gap, 1)
  close(from.gain, before, 1e-9, `joins up after ${gap} s`)
  close(mic.gain(gap), before, 1e-9, `reads back after ${gap} s`)
  assert.ok(rest.every(p => p.gain >= dbToGain(-22) - 1e-9 && p.gain <= 1))
}

// What it hands to Web Audio: times that only go forward, gains an
// exponential ramp accepts, ending fully open.
{
  const points = makeSharedGain().shot(3, 0.9)
  assert.equal(points.length, SHUT.length)
  points.forEach((p, i) => {
    assert.ok(p.gain > 0 && Number.isFinite(p.gain))
    if (i) assert.ok(p.at > points[i - 1].at)
  })
  assert.equal(points.at(-1)!.gain, 1)
}

// Turned down, the pistol shuts it less. Silent, it leaves the radio alone.
close(-22 * shutDepth(0.5), -17.5, 0.6, 'half volume')
close(-22 * shutDepth(0.2), -12.3, 0.6, 'a fifth')
assert.equal(shutDepth(1), 1)
for (const silent of [0, -1, NaN]) {
  assert.equal(shutDepth(silent), 0)
  const mic = makeSharedGain()
  assert.deepEqual(mic.shot(1, silent), [])
  assert.equal(mic.gain(1.1), 1)
}

console.log('bodycam shared microphone: ok')
