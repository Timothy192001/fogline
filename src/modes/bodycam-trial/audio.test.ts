import assert from 'node:assert/strict'
import {
  CORRIDOR, DISTANT, FAR_WING, SPEED_OF_SOUND, VOWELS, addSlideStop, aimedAt, bodyFall, bounceTimes, distantDelay, distantSpot,
  fleshHit, floorCreak, footstepPlayback, gearJingle, hallImpulse, heavyBoot, mixLevels, occlusion, pistolReport,
  radioSchedule, reflections, reloadSound, roomTone, seeded, shellCasing, squelch, syllables, synthVoice, voiceParams,
  zombieFoot, type ReloadSound, type VoiceKind,
} from './audioSynth.ts'

const SR = 24000 // half rate keeps the suite quick; every maker takes the rate
const near = (a: number, b: number, tolerance: number, what = '') => assert.ok(Math.abs(a - b) <= tolerance, `${what} ${a} vs ${b}`)
const energy = (d: Float32Array, from = 0, to = d.length) => {
  let e = 0
  for (let i = Math.max(0, from); i < Math.min(d.length, to); i++) e += d[i] * d[i]
  return e
}
const peak = (d: Float32Array) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
function sane(d: Float32Array, most: number, what: string) {
  assert.ok(d.every(Number.isFinite), `${what} finite`)
  assert.ok(peak(d) > 0.05 && peak(d) <= most + 1e-6, `${what} peak ${peak(d)}`)
  assert.ok(Math.abs(d[d.length - 1]) < 1e-3, `${what} ends silent`)
}

// --- Mix: each slider reaches only its own sounds, and master reaches all.
const sliders = { masterVolume: 1, sfxVolume: 0.5, ambienceVolume: 0.25, voiceVolume: 0.75, musicVolume: 0.1 }
assert.deepEqual(mixLevels(sliders), { effects: 0.5, ambience: 0.25, voice: 0.75 })
assert.deepEqual(mixLevels({ ...sliders, masterVolume: 0 }), { effects: 0, ambience: 0, voice: 0 })
assert.deepEqual(mixLevels(sliders, true), { effects: 0, ambience: 0, voice: 0 })
assert.deepEqual(mixLevels({ ...sliders, masterVolume: 3, sfxVolume: Number.NaN }), { effects: 0, ambience: 0.25, voice: 0.75 })

// --- Footsteps: a run lands harder and rattles the kit more than a walk.
{
  const random = seeded(3)
  let walkJingle = 0, runJingle = 0
  for (let n = 0; n < 400; n++) {
    const walk = footstepPlayback(1.85, n % 2, random), run = footstepPlayback(3.6, n % 2, random)
    assert.ok(run.gain > walk.gain && run.cloth > walk.cloth)
    for (const step of [walk, run]) assert.ok([step.gain, step.rate, step.jingle, step.creak, step.cloth].every(Number.isFinite))
    walkJingle += walk.jingle > 0 ? 1 : 0
    runJingle += run.jingle > 0 ? 1 : 0
  }
  assert.ok(runJingle > walkJingle * 1.4, `${runJingle} vs ${walkJingle}`)
  assert.ok(footstepPlayback(0, 0, () => 0.5).rate < footstepPlayback(0, 1, () => 0.5).rate, 'feet differ')
  assert.equal(footstepPlayback(99, 0, () => 0.5).gain, footstepPlayback(3.6, 0, () => 0.5).gain, 'pace saturates')
}

// --- The boot: weight up front, grit after, nothing left at the end.
{
  const boot = heavyBoot(SR, 4)
  sane(boot, 0.85, 'boot')
  assert.ok(energy(boot, 0, SR * 0.1) > 0.8 * energy(boot), 'boot is front-loaded')
  assert.deepEqual(heavyBoot(SR, 4), boot, 'seeded')
  assert.ok(heavyBoot(SR, 5).some((x, i) => x !== boot[i]), 'variants differ')
}

// --- The report: the crack is at sample zero, the body is gone in a tenth.
{
  const shot = pistolReport(SR, 1)
  sane(shot, 0.98, 'report')
  const first = shot.findIndex(x => Math.abs(x) > 0.5)
  assert.ok(first >= 0 && first < SR * 0.001, `crack at ${first}`)
  assert.ok(energy(shot, 0, SR * 0.1) > 0.9 * energy(shot), 'dry report, the hall adds the tail')
}

// The stop catches at 35 ms, leaving the muzzle crack and the room tail
// alone. A locked slide must not also slam forward at 58–66 ms.
for (const sr of [24000, 44100, 48000]) {
  const regular = pistolReport(sr, 31)
  const locked = pistolReport(sr, 31, true)
  const ms = (t: number) => Math.round(t * sr / 1000)
  sane(locked, 0.98, 'last round')
  assert.deepEqual(locked.subarray(0, ms(35)), regular.subarray(0, ms(35)))
  assert.deepEqual(locked.subarray(ms(130)), regular.subarray(ms(130)))
  const click = new Float32Array(ms(150))
  addSlideStop(click, sr, 31)
  sane(click, 0.2, 'slide stop')
  assert.equal(energy(click, 0, ms(35)), 0)
  assert.ok(energy(click, ms(35), ms(50)) > 0.9 * energy(click))
  assert.equal(energy(click, ms(112)), 0)

  const both = regular.slice()
  addSlideStop(both, sr, 31)
  assert.deepEqual(locked.subarray(0, ms(58)), both.subarray(0, ms(58)))
  assert.ok(locked.subarray(ms(58), ms(75)).some((v, i) => Math.abs(v - both[i + ms(58)]) > 0.01))

  // A recording at full scale has no headroom. Mixing must not clip it.
  const loud = new Float32Array(ms(150)).fill(1)
  addSlideStop(loud, sr, 48)
  assert.ok(loud.every(v => v === 1))
}

// --- A dropped magazine bounces lower and sooner each time.
{
  const times = bounceTimes(0.9, 0.4, 5)
  near(times[0], Math.sqrt(2 * 0.9 / 9.81), 1e-9, 'fall time')
  const gaps = times.slice(1).map((t, i) => t - times[i])
  for (let i = 1; i < gaps.length; i++) near(gaps[i] / gaps[i - 1], 0.4, 1e-9, 'restitution')
  assert.deepEqual(bounceTimes(0, 0.5, 3), [0, 0, 0])
}
for (const kind of ['reach', 'release', 'clatter', 'seat', 'slide'] as ReloadSound[]) {
  sane(reloadSound(SR, kind, 2), 0.85, kind)
}
{
  // The clatter keeps sounding after the first strike: it bounces.
  const clatter = reloadSound(SR, 'clatter', 9)
  assert.ok(energy(clatter, SR * 0.06, SR * 0.3) > 0.02 * energy(clatter))
}

// --- The corridor: walls first, then far doors, then the tail.
{
  const list = reflections(CORRIDOR)
  near(list[0].time, Math.min(CORRIDOR.width, CORRIDOR.height) / SPEED_OF_SOUND, 1e-9, 'nearest surface first')
  assert.ok(list.some(r => r.side !== 0 && Math.abs(r.time - CORRIDOR.width / SPEED_OF_SOUND) < 1e-9), 'wall to wall')
  assert.ok(list.every((r, i) => i === 0 || r.time >= list[i - 1].time), 'sorted')
  for (const distance of CORRIDOR.far) assert.ok(list.some(r => Math.abs(r.time - 2 * distance / SPEED_OF_SOUND) < 1e-9))
  assert.ok(list.some(r => r.side < 0) && list.some(r => r.side > 0), 'both walls')
}
for (const shape of [CORRIDOR, FAR_WING]) {
  const [left, right] = hallImpulse(SR, 7, shape)
  near(energy(left), 1, 1e-6, 'unit energy')
  near(energy(right), 1, 1e-6, 'unit energy')
  // Nothing arrives before the nearest surface could answer.
  const before = Math.floor(SR * Math.min(shape.width, shape.height) / SPEED_OF_SOUND * 0.9)
  assert.ok(energy(left, 0, before) < 1e-4, 'direct sound is not in the response')
  // Schroeder integration: the tail falls 20 dB in about a third of rt60.
  const tail = new Float64Array(left.length)
  for (let i = left.length - 1, sum = 0; i >= 0; i--) tail[i] = sum += left[i] * left[i]
  const at = (db: number) => tail.findIndex(e => 10 * Math.log10(e / tail[0]) < db) / SR
  const rt = 3 * (at(-25) - at(-5))
  near(rt, shape.rt60, shape.rt60 * 0.25, 'rt60')
  // The ears hear different rooms, which is what makes it wide.
  let lr = 0
  for (let i = 0; i < left.length; i++) lr += left[i] * right[i]
  assert.ok(Math.abs(lr) < 0.6, `correlation ${lr}`)
}

// --- The building's hum loops without a click.
{
  const tone = roomTone(SR, 2, 11)
  assert.equal(tone.length, SR * 2)
  near(peak(tone), 0.5, 1e-6, 'tone peak')
  let step = 0
  for (let i = 1; i < tone.length; i++) step = Math.max(step, Math.abs(tone[i] - tone[i - 1]))
  assert.ok(Math.abs(tone[0] - tone[tone.length - 1]) <= step * 1.5, 'seam no larger than any other step')
}

// --- Voices: each cry in its own register.
{
  const random = seeded(8)
  for (let n = 0; n < 50; n++) {
    const groan = voiceParams('groan', random), screech = voiceParams('screech', random), die = voiceParams('die', random)
    assert.ok(Math.max(...groan.pitch) < 125, 'groans are low')
    assert.ok(screech.pitch[1] > 350 && screech.drive > groan.drive, 'screeches are high and torn')
    assert.ok(die.pitch[2] < die.pitch[0] / 2, 'death falls away')
    assert.ok(groan.duration > 1.3 && screech.duration < 1.2)
  }
  const radio = voiceParams('radio', random, 7)
  assert.equal(radio.syllables, 7)
  assert.equal(radio.vowels.length, 7)
  assert.ok(radio.pitch.every(f => f > 90 && f < 160), 'a grown man on the radio')
}
for (const kind of ['groan', 'gurgle', 'screech', 'attack', 'pain', 'die', 'howl', 'radio'] as VoiceKind[]) {
  const p = voiceParams(kind, seeded(4), 5)
  const d = synthVoice(SR, p, 4)
  sane(d, 0.9, kind)
  near(d.length / SR, p.duration, 1 / SR + 1e-9, `${kind} length`)
}
{
  // The pulse train sits at the asked pitch: autocorrelation of a steady groan.
  const p = { ...voiceParams('groan', seeded(1)), pitch: [80, 80, 80] as [number, number, number], fry: 0, gurgle: 0, breath: 0, vowels: [VOWELS.uh, VOWELS.uh] }
  const d = synthVoice(SR, p, 1).subarray(Math.floor(SR * 0.4), Math.floor(SR * 1.2))
  let best = 0, lag = 0
  for (let k = Math.floor(SR / 200); k < SR / 50; k++) {
    let r = 0
    for (let i = 0; i + k < d.length; i++) r += d[i] * d[i + k]
    if (r > best) { best = r; lag = k }
  }
  near(SR / lag, 80, 4, 'f0')
}

// --- Radio: one key-up per line, in order, fitted to the caption time.
assert.equal(syllables('Roger that.'), 3)
assert.equal(syllables('Copy that, moving up'), 6)
assert.deepEqual(radioSchedule('   '), [])
{
  const one = radioSchedule('>> Roger that.')
  assert.equal(one.length, 1)
  assert.equal(one[0].text, 'Roger that.')
  assert.equal(one[0].start, 0)
  assert.ok(one[0].end >= 1.1 && one[0].end < 2)
  const two = radioSchedule('Radio check.\nCopy. Keep it quiet.')
  assert.deepEqual(two.map(t => t.text), ['Radio check.', 'Copy. Keep it quiet.'])
  assert.ok(two[1].start > two[0].end, 'second line keys up after the first lets go')
  const fitted = radioSchedule('Radio check.\nCopy. Keep it quiet.', 2)
  assert.ok(fitted[1].end <= 2 + 1e-9, `fits ${fitted[1].end}`)
  assert.deepEqual(radioSchedule('One two', 100), radioSchedule('One two'), 'a long caption does not stretch the voice')
  const long = radioSchedule(Array.from({ length: 40 }, () => 'word').join(' '))
  assert.ok(long[0].end <= 5.5)
}
{
  const open = squelch(SR, 'open', 1), close = squelch(SR, 'close', 1)
  sane(open, 0.55, 'open')
  sane(close, 0.75, 'close')
  assert.ok(close.length > open.length, 'the tail outlasts the key-up')
  // The squelch tail is cut off, not faded: most of it is still there 10 ms before the cut.
  const cut = Math.floor(SR * 0.2), window = Math.floor(SR * 0.02)
  assert.ok(energy(close, cut - window, cut) > 0.08 * energy(close), 'hard stop')
  assert.ok(energy(close, cut + window, close.length) < 1e-3 * energy(close))
}

// --- Elsewhere in the building.
{
  const random = seeded(12)
  let quiet = 0, busy = 0
  for (let n = 0; n < 300; n++) {
    const a = distantDelay(random, 0), b = distantDelay(random, 8)
    assert.ok(a >= DISTANT.minDelay * 0.55 && a <= DISTANT.maxDelay)
    quiet += a
    busy += b
    const [x, , z] = distantSpot(random, 10, 1.4, -4)
    const d = Math.hypot(x - 10, z + 4)
    assert.ok(d >= DISTANT.minDistance - 1e-9 && d <= DISTANT.maxDistance + 1e-9, `spot ${d}`)
  }
  assert.ok(busy < quiet * 0.85, 'more of them, more often')
  let last = occlusion(0)
  assert.deepEqual(last, { gain: 1, cutoff: 6000, wet: 0.3 })
  for (let d = 2; d < 60; d += 2) {
    const o = occlusion(d)
    assert.ok(o.gain <= last.gain && o.cutoff <= last.cutoff && o.wet >= last.wet, `monotonic at ${d}`)
    last = o
  }
  assert.ok(last.cutoff < 500 && last.gain < 0.3)
}

// --- Which zombie a shot finds.
{
  const eye = [0, 1.5, 0], ahead = [0, 0, -1]
  assert.equal(aimedAt(eye, ahead, [[0, 0, -5]]), 0)
  assert.equal(aimedAt(eye, ahead, [[1, 0, -5]]), -1, 'a metre wide')
  assert.equal(aimedAt(eye, ahead, [[0, 0, 5]]), -1, 'behind')
  assert.equal(aimedAt(eye, ahead, [[0.1, 0, -9], [0, 0, -3], [0, 0, -6]]), 1, 'nearest first')
  const high = [0, 0.6, -0.8]
  assert.equal(aimedAt(eye, high, [[0, 0, -5]]), -1, 'over its head')
  assert.equal(aimedAt(eye, [0, 1, 0], [[0, 0, -5]]), -1, 'straight up')
}

// --- Every other maker is well behaved.
sane(gearJingle(SR, 1), 0.6, 'jingle')
sane(floorCreak(SR, 1), 0.55, 'creak')
sane(bodyFall(SR, 1), 0.9, 'fall')
sane(fleshHit(SR, 1), 0.8, 'flesh')
sane(zombieFoot(SR, 1, true), 0.7, 'drag')
sane(zombieFoot(SR, 1, false), 0.7, 'step')
sane(shellCasing(SR, 1), 0.6, 'shell')
