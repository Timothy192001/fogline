import assert from 'node:assert/strict'
import { HALL, LAMPS, flicker } from './asylum.ts'
import { BUZZ, arcSnap, lampAt, mainsBuzz, makeLampBuzz } from './lampBuzz.ts'

const rms = (d: Float32Array) => Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length)

for (const sr of [44100, 48000]) {
  const loop = mainsBuzz(sr, 31)
  assert.equal(loop.length, sr * BUZZ.loop)
  assert.ok(loop.every(x => Math.abs(x) <= 0.601))
  // The join is no bigger a step than any other in the loop.
  let step = 0
  for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]))
  assert.ok(Math.abs(loop[0] - loop[loop.length - 1]) <= step)

  const arc = arcSnap(sr, 31)
  assert.ok(arc.every(Number.isFinite))
  // It bites at once, and has burned out by the end.
  assert.ok(rms(arc.subarray(0, sr * 0.02)) > 6 * rms(arc.subarray(sr * 0.2)))
  assert.equal(Math.abs(arc[arc.length - 1]), 0)
}
const arcs48 = arcSnap(48000, 48)
assert.ok(arcSnap(48000, 31).some((x, i) => x !== arcs48[i]))

// Every fitting is found where the hall hangs its light, and nothing else is.
for (const lamp of LAMPS) assert.equal(lampAt(lamp.side * (HALL.wall - 0.32), lamp.z), lamp)
assert.equal(lampAt(-LAMPS[1].side * 1.93, LAMPS[1].z), undefined)
assert.equal(lampAt(1.93, 0), undefined)

/** Seconds at which a lamp arcs, and the loudest it buzzes. */
function listen(faulty: boolean, brightness: (t: number) => number, dt: number, seconds = 67) {
  const hear = makeLampBuzz(faulty), arcs: number[] = []
  let loudest = 0
  for (let i = 0; i * dt < seconds; i++) {
    const { gain, arc } = hear(brightness(i * dt))
    if (arc) arcs.push(i * dt)
    loudest = Math.max(loudest, gain)
  }
  return { arcs, loudest }
}

// The faulty lamp sags twice in each 6.7 s. Each sag is heard letting go and
// catching again, at any frame rate and never when the light is steady.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const { arcs, loudest } = listen(true, flicker, dt)
  assert.equal(arcs.length, 40, `${arcs.length} arcs at ${dt}`)
  for (const t of arcs) assert.ok(t % 6.7 > 3.9 && t % 6.7 < 5.1, `arc at ${t % 6.7}`)
  assert.ok(loudest > 1.8 * BUZZ.loose)
}
// Reduced motion holds the lamp steady, so nothing snaps.
assert.deepEqual(listen(true, () => 1, 1 / 60), { arcs: [], loudest: BUZZ.loose })
// Sound wiring never arcs, even through a power cut.
assert.deepEqual(listen(false, t => Math.max(0, 1 - t), 1 / 60).arcs, [])

// A dead or broken lamp is silent, and comes back with the light.
for (const faulty of [true, false]) {
  const hear = makeLampBuzz(faulty)
  assert.ok(hear(1).gain > 0)
  for (const dark of [0, -1, NaN]) assert.deepEqual(hear(dark), { gain: 0, arc: 0 })
  assert.ok(hear(1).gain > 0)
}
