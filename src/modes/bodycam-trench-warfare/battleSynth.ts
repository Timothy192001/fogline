// Battlefield sounds made by code: plain sample maths over Float32Arrays, no
// three and no Web Audio, so node tests them. modules/audio.ts turns them into
// buffers. Seconds and Hz; every maker takes a seed so variants repeat.
// The building blocks (band noise, resonators, voices) are the Bodycam Trial's.
import {
  VOWELS, bandNoise, normalize, resonator, seeded, synthVoice, type Random, type VoiceParams,
} from '../bodycam-trial/audioSynth.ts'

const TAU = 2 * Math.PI
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smooth = (t: number) => {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}
const frames = (sr: number, t: number) => new Float32Array(Math.max(1, Math.ceil(sr * t)))

function lowpass(d: Float32Array, sr: number, f: number) {
  const a = 1 - Math.exp(-TAU * f / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) d[i] = y += a * (d[i] - y)
  return d
}
function highpass(d: Float32Array, sr: number, f: number) {
  const a = 1 - Math.exp(-TAU * f / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) {
    y += a * (d[i] - y)
    d[i] -= y
  }
  return d
}

/** A small hit: band noise with a fast attack and an exponential tail. */
function tap(d: Float32Array, sr: number, random: Random, at: number, gain: number, decay: number, low: number, high: number) {
  const n = bandNoise(random, sr, low, high), start = Math.floor(at * sr)
  const end = Math.min(d.length, start + Math.ceil(decay * 6 * sr))
  for (let i = Math.max(0, start); i < end; i++) {
    const t = (i - start) / sr
    d[i] += gain * Math.min(1, t / 0.0005) * Math.exp(-t / decay) * n()
  }
}

/** Decaying partials: steel, a wet plank, a bubble. */
function partials(d: Float32Array, sr: number, at: number, modes: [number, number, number][], random: Random, gain = 1) {
  const start = Math.floor(at * sr)
  for (const [f0, decay, level] of modes) {
    const f = f0 * (1 + 0.04 * (random() - 0.5)), phase = TAU * random()
    const end = Math.min(d.length, start + Math.ceil(decay * 7 * sr))
    for (let i = Math.max(0, start); i < end; i++) {
      const t = (i - start) / sr
      d[i] += gain * level * Math.exp(-t / decay) * Math.sin(TAU * f * t + phase) * Math.min(1, t / 0.0004)
    }
  }
}

/** Overlap the end onto the start so a loop never clicks at the seam. */
export function seamless(d: Float32Array, sr: number, fade = 0.25): Float32Array {
  const n = Math.min(Math.floor(d.length / 3), Math.floor(fade * sr))
  const out = d.slice(0, d.length - n)
  for (let i = 0; i < n; i++) {
    const k = i / n
    out[i] = d[i] * Math.sqrt(k) + d[d.length - n + i] * Math.sqrt(1 - k)
  }
  return out
}

// ------------------------------------------------------------------ artillery

/** The last seconds of a shell coming in: a falling whine and the rush of air,
 * louder as it nears, cut off where it lands. */
export function shellWhistle(sr: number, seed: number, flight: number): Float32Array {
  const random = seeded(seed), d = frames(sr, flight)
  const air = bandNoise(random, sr, 300, 3200)
  const body = resonator(sr)
  const top = 1150 + 350 * random(), bottom = 330 + 120 * random()
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, k = t / flight
    // Pitch falls ever faster as it closes: the Doppler of something diving.
    const f = top + (bottom - top) * k ** 1.7
    phase += TAU * f / sr
    const tumble = 1 + 0.22 * Math.sin(TAU * (7 + 3 * k) * t + seed)
    const swell = (0.08 + 0.92 * k ** 2.4) * smooth(t / 0.25)
    const tone = Math.sin(phase) + 0.25 * Math.sin(2 * phase + 0.4)
    const rush = body(air(), f * 1.02, 60 + 140 * k)
    d[i] = swell * tumble * (0.55 * tone + 3.2 * rush + 0.25 * k * air())
  }
  return normalize(d, 0.8)
}

/** A shell bursting in the open some tens of metres off: a hard crack, the
 * deep shove of the ground, a long roll, then earth pattering back down. */
export function shellBlast(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 4.6)
  tap(d, sr, random, 0, 1.4, 0.006, 400, 9000)
  tap(d, sr, random, 0.004, 1.1, 0.09, 80, 1800)
  // The ground's shove: a sinking low thump.
  let phase = 0
  for (let i = 0; i < Math.min(d.length, sr * 1.4); i++) {
    const t = i / sr
    phase += TAU * (62 * Math.exp(-t * 2.2) + 26) / sr
    d[i] += 1.5 * Math.exp(-t / 0.32) * Math.sin(phase) * Math.min(1, t / 0.003)
  }
  // The roll back off the clouds and the far ground.
  const roll = bandNoise(random, sr, 30, 520)
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    const k = Math.exp(-t / 0.85) * (0.8 + 0.2 * Math.sin(t * 9 + seed)) * smooth(t / 0.04)
    d[i] += 0.9 * k * roll()
  }
  // Earth and stones coming back down, thick at first.
  for (let j = 0; j < 90; j++) {
    const at = 0.45 + 2.6 * random() ** 1.6
    tap(d, sr, random, at, 0.12 * (1 - (at - 0.45) / 3), 0.012 + 0.02 * random(), 150, 2600)
  }
  lowpass(d, sr, 5200)
  return normalize(d, 0.95)
}

/** Clods and grit landing in the trench round the wearer, on the helmet and
 * the boards. Played close, a beat after a near shell. */
export function earthFall(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 2.4)
  for (let j = 0; j < 120; j++) {
    const at = 1.9 * random() ** 1.3
    const big = random() < 0.15
    tap(d, sr, random, at, big ? 0.55 : 0.16 + 0.12 * random(), big ? 0.03 : 0.006 + 0.01 * random(), big ? 90 : 300, big ? 1400 : 5200)
    // A few land on the helmet: a dull ring of steel.
    if (random() < 0.06) partials(d, sr, at, [[620, 0.03, 0.12], [1490, 0.018, 0.07]], random)
  }
  return normalize(d, 0.8)
}

/** Drumfire: the whole sector's guns far off, a continuous grumbling roll. */
export function drumfire(sr: number, seed: number, length = 9): Float32Array {
  const random = seeded(seed), d = frames(sr, length + 0.4)
  for (let j = 0; j < length * 7; j++) {
    const at = random() * length, deep = 0.3 + 0.7 * random()
    const start = Math.floor(at * sr), f = 34 + 30 * random()
    const end = Math.min(d.length, start + Math.ceil(1.6 * sr))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      d[i] += deep * Math.exp(-t / (0.25 + 0.4 * deep)) * Math.sin(TAU * f * t * (1 - 0.15 * t)) * Math.min(1, t / 0.02)
    }
  }
  const rumble = bandNoise(random, sr, 20, 160)
  for (let i = 0; i < d.length; i++) d[i] += 0.35 * rumble()
  lowpass(d, sr, 240)
  return normalize(seamless(d, sr, 0.4), 0.8)
}

// ------------------------------------------------------------------ small arms

/** A rifle-calibre round passing close: the supersonic snap (a sharp pressure
 * jump that the eardrum hears as a crack), then the zip of its wake. */
export function bulletCrack(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.32)
  // An N-wave: up, a straight ramp down through zero, back up. Half a millisecond.
  const width = (0.00035 + 0.0002 * random()) * sr
  for (let i = 0; i < width * 1.2; i++) {
    d[i] = i < width ? 1 - 2 * (i / width) : 0
  }
  tap(d, sr, random, 0.0004, 0.6, 0.0025, 1500, 12000)
  // The wake: a short tearing hiss falling in pitch.
  const air = bandNoise(random, sr, 900, 7000)
  const zip = resonator(sr)
  for (let i = Math.floor(0.003 * sr); i < d.length; i++) {
    const t = i / sr
    d[i] += 1.8 * Math.exp(-t / 0.05) * zip(air(), Math.max(900, 3600 - 9000 * t), 900)
  }
  return normalize(d, 0.9)
}

/** Something slower and tumbling going by: a spent round or a ricochet's
 * whine, Doppler falling as it passes. */
export function bulletWhizz(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.9)
  const air = bandNoise(random, sr, 400, 6000)
  const f0 = 2400 + 1800 * random(), drop = 0.45 + 0.2 * random()
  const whine = resonator(sr)
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, k = t / 0.9
    const f = f0 * (1 - drop * smooth((k - 0.25) / 0.4))
    phase += TAU * f / sr
    const env = smooth(k / 0.2) * (1 - smooth((k - 0.35) / 0.65))
    d[i] = env * (0.5 * Math.sin(phase) * (0.7 + 0.3 * Math.sin(TAU * 41 * t)) + 2.5 * whine(air(), f, 220))
  }
  return normalize(d, 0.7)
}

/** A round into the sandbags: a thick punch and a spray of grit. */
export function sandbagHit(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.55)
  tap(d, sr, random, 0, 1, 0.018, 70, 900)
  tap(d, sr, random, 0.001, 0.5, 0.006, 900, 6000)
  for (let j = 0; j < 22; j++) tap(d, sr, random, 0.02 + 0.4 * random() ** 1.5, 0.05 + 0.05 * random(), 0.004, 1500, 7000)
  return normalize(d, 0.85)
}

// ------------------------------------------------------------------ voices

/** A man shouting along the line, raw and urgent, worn thin by distance.
 * Stands in until the recorded shouts arrive. */
export function shout(sr: number, seed: number): Float32Array {
  const random = seeded(seed)
  const V = VOWELS
  const count = 2 + Math.floor(random() * 3)
  const f = 190 + 70 * random()
  const p: VoiceParams = {
    kind: 'radio', duration: count / (3.1 + random()) + 0.2,
    pitch: [f * 0.95, f * 1.25, f * 0.8], peakAt: 0.3,
    vowels: Array.from({ length: count }, () => [V.aa, V.eh, V.oh, V.ae, V.uh][Math.floor(random() * 5) % 5]),
    width: 1.3, breath: 0.4, fry: 0.15, gurgle: 0, wobble: 0.025, drive: 2.6, attack: 0.03, release: 0.12, syllables: count,
  }
  const d = synthVoice(sr, p, seed * 7 + 3)
  highpass(d, sr, 260)
  lowpass(d, sr, 2600)
  return normalize(d, 0.8)
}

// ------------------------------------------------------------------ rain and mud

/** Rain on a steel helmet a hand's width above the mic: quick dull ticks of
 * the brim and the dome, a few running drips. A loop. */
export function helmetRain(sr: number, seed: number, length = 6): Float32Array {
  const random = seeded(seed), d = frames(sr, length + 0.3)
  const count = Math.round(length * 26)
  for (let j = 0; j < count; j++) {
    const at = random() * length, g = 0.15 + 0.85 * random() ** 3
    partials(d, sr, at, [[880 + 500 * random(), 0.008, 0.6 * g], [2300 + 900 * random(), 0.004, 0.35 * g]], random)
    tap(d, sr, random, at, 0.25 * g, 0.0015, 2000, 9000)
  }
  return normalize(seamless(d, sr, 0.3), 0.7)
}

/** A drop off the sandbags into standing water: a little bubble. */
export function drip(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.16)
  const f0 = 900 + 900 * random()
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    phase += TAU * f0 * (1 + 2.2 * t * 10) / sr
    d[i] = Math.exp(-t / 0.025) * Math.sin(phase) * Math.min(1, t / 0.0008)
  }
  tap(d, sr, random, 0, 0.3, 0.002, 2000, 8000)
  return normalize(d, 0.6)
}

/** A boot going into deep mud and dragged back out: the soft heavy strike,
 * the water squeezing out, and the suck as the heel lifts. */
export function mudStep(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.62)
  tap(d, sr, random, 0, 1, 0.028, 45, 420)
  tap(d, sr, random, 0.004, 0.35, 0.03, 300, 2400)
  // Squelch: wet band noise with bubbles.
  const wet = bandNoise(random, sr, 250, 3200)
  const slop = resonator(sr)
  const pull = 0.2 + 0.1 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    const squeeze = Math.exp(-(((t - 0.05) / 0.04) ** 2))
    const suck = Math.exp(-(((t - pull - 0.09) / 0.07) ** 2))
    const f = 420 + 900 * smooth((t - pull) / 0.18)
    d[i] += 2.2 * (0.6 * squeeze + suck) * slop(wet(), f, 260)
  }
  for (let j = 0; j < 6; j++) {
    const at = pull + 0.04 + 0.17 * random()
    partials(d, sr, at, [[320 + 700 * random(), 0.012, 0.35]], random)
  }
  // The release: a soft pop as the seal breaks.
  tap(d, sr, random, pull + 0.16, 0.4, 0.01, 120, 900)
  return normalize(d, 0.85)
}

/** A boot into a puddle: a slap and a splash and the water settling. */
export function splashStep(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.5)
  tap(d, sr, random, 0, 0.8, 0.02, 60, 600)
  tap(d, sr, random, 0.003, 0.9, 0.04, 800, 6500)
  for (let j = 0; j < 18; j++) {
    const at = 0.03 + 0.3 * random() ** 1.4
    partials(d, sr, at, [[700 + 1600 * random(), 0.01, 0.25 * random()]], random)
    tap(d, sr, random, at, 0.08, 0.004, 1500, 7000)
  }
  return normalize(d, 0.8)
}

/** A wet duckboard under a boot: a hollow knock, the slat giving into the mud. */
export function boardStep(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.36)
  tap(d, sr, random, 0, 0.6, 0.012, 80, 1600)
  partials(d, sr, 0.001, [[190 + 40 * random(), 0.05, 0.6], [470 + 90 * random(), 0.025, 0.3], [1120, 0.01, 0.12]], random)
  // Water squeezed from under the slat.
  const wet = bandNoise(random, sr, 600, 4000)
  for (let i = Math.floor(0.02 * sr); i < d.length; i++) {
    const t = i / sr
    d[i] += 0.3 * Math.exp(-(((t - 0.07) / 0.05) ** 2)) * wet()
  }
  return normalize(d, 0.8)
}

/** Kit shifting on a stride: a water bottle sloshing, a bayonet scabbard and
 * the webbing's buckles. */
export function kit(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 0.4)
  const slosh = bandNoise(random, sr, 200, 1400), body = resonator(sr)
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    d[i] += 0.8 * Math.exp(-(((t - 0.09) / 0.06) ** 2)) * body(slosh(), 520 + 300 * Math.sin(t * 40), 180)
  }
  partials(d, sr, 0.03 + 0.02 * random(), [[1850 + 300 * random(), 0.02, 0.12], [3900, 0.01, 0.06]], random)
  for (let j = 0; j < 4; j++) tap(d, sr, random, 0.02 + 0.2 * random(), 0.12, 0.005, 400, 3000)
  return normalize(d, 0.6)
}

// ------------------------------------------------------------------ the wearer

/** One half of a breath heard from a mic on the chest: mostly air through a
 * dry mouth, the throat catching when winded. */
export function breathSound(sr: number, seed: number, way: 'in' | 'out', winded: boolean): Float32Array {
  const random = seeded(seed)
  const length = winded ? (way === 'in' ? 0.5 : 0.7) : (way === 'in' ? 1.35 : 1.9)
  const d = frames(sr, length)
  const air = bandNoise(random, sr, 150, 5000)
  const shapes = way === 'in' ? [VOWELS.ih, VOWELS.eh] : [VOWELS.uh, VOWELS.oh]
  const f = [resonator(sr), resonator(sr), resonator(sr)]
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, k = t / length
    const env = way === 'in' ? smooth(k / 0.35) * (1 - smooth((k - 0.7) / 0.3)) : smooth(k / 0.12) * (1 - smooth((k - 0.2) / 0.8))
    const v = shapes[k < 0.5 ? 0 : 1]
    const x = air()
    let y = 0.9 * f[0](x, v[0], 160) + 0.6 * f[1](x, v[1], 220) + 0.35 * f[2](x, v[2], 320) + 0.06 * x
    if (winded && way === 'out') {
      // A rasp of voice on the hardest breaths out.
      phase += TAU * (105 + 20 * k) / sr
      y += 0.05 * env * Math.max(0, Math.sin(phase)) ** 6 * (k < 0.4 ? 1 : 0.3)
    }
    d[i] = env * y
  }
  return normalize(d, 0.6)
}

/** Wind on the mic's foam: low buffeting, in gusts. A loop. */
export function micWind(sr: number, seed: number, length = 8): Float32Array {
  const random = seeded(seed), d = frames(sr, length + 0.4)
  const rumble = bandNoise(random, sr, 18, 220), puffs = bandNoise(random, sr, 0.3, 3)
  for (let i = 0; i < d.length; i++) {
    const g = Math.max(0, puffs() * 18)
    d[i] = rumble() * (0.25 + g)
  }
  return normalize(seamless(d, sr, 0.4), 0.7)
}

/** Ears ringing after a close one: a thin high tone with a little beating. */
export function tinnitus(sr: number, seed: number, length = 3.2): Float32Array {
  const random = seeded(seed), d = frames(sr, length)
  const f = 3600 + 900 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    d[i] = Math.sin(TAU * f * t) * (0.8 + 0.2 * Math.sin(TAU * 1.3 * t)) * smooth(t / 0.15) * Math.exp(-t / (length * 0.45))
  }
  return normalize(d, 0.4)
}

/** The Very pistol's dull thump and the flare's fizz as it goes up. */
export function flareShot(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = frames(sr, 2.2)
  tap(d, sr, random, 0, 1, 0.03, 60, 900)
  const fizz = bandNoise(random, sr, 1500, 8000)
  for (let i = Math.floor(0.02 * sr); i < d.length; i++) {
    const t = i / sr
    d[i] += 0.3 * smooth(t / 0.1) * (1 - smooth((t - 0.6) / 1.5)) * fizz() * (0.8 + 0.2 * Math.sin(t * 70))
  }
  return normalize(d, 0.8)
}
