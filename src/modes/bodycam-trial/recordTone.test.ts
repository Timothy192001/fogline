import assert from 'node:assert/strict'
import { DOWN, dark } from './down.ts'
import { RECORD, recordCue, recordTone, startRecorder } from './recordTone.ts'

/** Times of the cues over a stretch of play. */
function listen(seconds: number, dt: number, isDark = (_: number) => false, audible = (_: number) => true) {
  const r = startRecorder(), cues: number[] = []
  for (let i = 1; i * dt <= seconds; i++) if (recordCue(r, dt, isDark(i * dt), audible(i * dt))) cues.push(i * dt)
  return cues
}
const close = (a: number, b: number, within: number) => assert.ok(Math.abs(a - b) <= within + 1e-6, `${a} should be ${b}`)

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  // Once as it starts, then every two minutes.
  const plain = listen(250, dt)
  assert.equal(plain.length, 3)
  plain.forEach((t, i) => close(t, RECORD.start + i * RECORD.every, dt * (i + 1)))

  // The real blackout when the wearer goes down, with its one-frame glitch
  // first. Only the picture coming back starts a new recording.
  const fell = 20
  for (const reduced of [false, true]) {
    const cues = listen(fell + 10, dt, t => t >= fell && dark(t - fell, reduced))
    assert.equal(cues.length, 2)
    close(cues[1], fell + DOWN.wake + RECORD.start, 2 * dt)
  }

  // The page is silent until the first click. The beeps wait, and play once.
  const late = listen(30, dt, undefined, t => t >= 7)
  assert.equal(late.length, 1)
  close(late[0], 7, dt)
}

// Two beeps of the same pitch with silence between, at any rate.
for (const sr of [24000, 44100, 48000]) {
  const d = recordTone(sr)
  const loud = (from: number, to: number) => {
    let most = 0
    for (let i = Math.round(from * sr); i < Math.round(to * sr); i++) most = Math.max(most, Math.abs(d[i]))
    return most
  }
  const second = RECORD.beep + RECORD.gap
  assert.ok(d.every(Number.isFinite) && loud(0, d.length / sr) <= 0.7)
  assert.equal(d[0], 0)
  assert.equal(Math.abs(d[d.length - 1]), 0)
  assert.ok(loud(0.02, RECORD.beep) > 0.3 && loud(second + 0.02, second + RECORD.beep) > 0.3)
  assert.ok(loud(RECORD.beep + 0.025, second - 0.005) < 0.001, 'silent between them')
  const crossings = (at: number) => {
    let n = 0
    for (let i = Math.round((at + 0.02) * sr); i < Math.round((at + 0.08) * sr); i++) if (d[i] < 0 && d[i + 1] >= 0) n++
    return n / 0.06
  }
  for (const at of [0, second]) close(crossings(at), RECORD.pitch, 40)
}
