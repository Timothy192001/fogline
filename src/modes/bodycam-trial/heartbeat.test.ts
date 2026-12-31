import assert from 'node:assert/strict'
import { heartbeat } from './audioSynth.ts'
import { DOWN, WEARER, makeHeartbeat, makeWearer, maul } from './down.ts'

function grapple(hz: number) {
  const wearer = makeWearer(), pulse = makeHeartbeat()
  const beats: { at: number; strength: number }[] = []
  for (let i = 1; i <= 5 * hz; i++) {
    maul(wearer, 1, 1 / hz)
    const strength = pulse(wearer, 1 / hz)
    if (strength) {
      assert.equal(wearer.fallen, null)
      beats.push({ at: i / hz, strength })
    }
  }
  assert.ok(wearer.fallen !== null)
  for (const t of [DOWN.ground, DOWN.cut, DOWN.wake, DOWN.up]) {
    wearer.fallen = t
    assert.equal(pulse(wearer, 1), 0)
  }
  return beats
}

// Beats get closer and louder as the same grip that lowers the lens tightens.
const reference = grapple(240)
assert.ok(reference.length >= 5)
assert.ok(reference[0].at > WEARER.grip && reference[0].strength < 0.2)
assert.ok(reference.at(-1)!.strength > 0.9)
for (const hz of [15, 30, 60, 144]) {
  const beats = grapple(hz)
  assert.equal(beats.length, reference.length)
  for (const [i, beat] of beats.entries()) {
    assert.ok(Math.abs(beat.at - reference[i].at) <= 1 / hz + 1 / 240)
    if (i) assert.ok(beat.strength > beats[i - 1].strength && beat.strength <= 1)
  }
  const gap = (i: number) => beats[i].at - beats[i - 1].at
  assert.ok(gap(1) > gap(beats.length - 1) + 0.1)
}

// Brushing past, stepping clear and recovering, then getting grabbed again.
{
  const w = makeWearer(), pulse = makeHeartbeat()
  for (let i = 0; i < 300; i++) {
    maul(w, i % 30 < 24 ? 1 : 0, 1 / 60)
    assert.equal(pulse(w, 1 / 60), 0)
  }
  for (let i = 0; i < 180; i++) {
    maul(w, 1, 1 / 60)
    pulse(w, 1 / 60)
    assert.equal(pulse(w, 0), 0)
  }
  const fading: number[] = []
  for (let i = 0; i < 480; i++) {
    maul(w, 0, 1 / 60)
    const strength = pulse(w, 1 / 60)
    if (strength) fading.push(strength)
  }
  assert.ok(fading.length > 2 && fading.at(-1)! < 0.1)
  assert.ok(fading.every((v, i) => !i || v <= fading[i - 1]))
  assert.equal(w.hurt, 0)
  w.hurt = 0.9
  assert.equal(pulse(w, 0.075), 0)
}

// Two distinct soft impacts per voice, separated by a quiet interval.
for (const sr of [24000, 44100, 48000]) {
  const d = heartbeat(sr, 17)
  assert.deepEqual(d, heartbeat(sr, 17))
  const variant = heartbeat(sr, 18)
  assert.ok(d.some((sample, i) => sample !== variant[i]))
  assert.ok(d.every(Number.isFinite))
  assert.ok(d.length / sr < 60 / 150)
  assert.equal(Math.abs(d[0]) + Math.abs(d[d.length - 1]), 0)
  const peak = (a: number, b: number) =>
    d.subarray(a * sr, b * sr).reduce((m, x) => Math.max(m, Math.abs(x)), 0)
  const first = peak(0, 0.08), second = peak(0.145, 0.23)
  assert.ok(first <= 0.66 && second > first * 0.25 && second < first * 0.85)
  assert.ok(peak(0.11, 0.14) < second * 0.2)
}
