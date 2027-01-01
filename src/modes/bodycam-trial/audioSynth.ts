// Every Bodycam Trial sound made by code: plain sample maths, no files, no
// three, no Web Audio. modules/audio.ts turns these into buffers and a graph.
// Seconds, metres, Hz. Every maker takes a seed so variants are repeatable.
import { groupLevel, type MixVolumes } from '../../engine/mix.ts'
import type { PARTNER_BOOTS } from './partnerSteps.ts'
import { seeded } from './foley.ts'

export type Random = () => number
export { seeded }

const TAU = 2 * Math.PI
export const SPEED_OF_SOUND = 343

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const clamp01 = (v: number) => (Number.isFinite(v) ? clamp(v, 0, 1) : 0)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const seconds = (sr: number, t: number) => new Float32Array(Math.max(1, Math.ceil(sr * t)))

/** Scale to a peak and fade the last samples so no sound can end on a step. */
export function normalize(d: Float32Array, peak: number): Float32Array {
  let most = 0
  for (let i = 0; i < d.length; i++) most = Math.max(most, Math.abs(d[i]))
  if (most > 0 && Number.isFinite(most)) for (let i = 0; i < d.length; i++) d[i] *= peak / most
  const fade = Math.min(d.length, 96)
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return d
}

/** Noise between two corner frequencies, one pole each side. */
export function bandNoise(random: Random, sr: number, low: number, high: number): () => number {
  const a = 1 - Math.exp(-TAU * high / sr), b = 1 - Math.exp(-TAU * low / sr)
  let y = 0, base = 0
  return () => {
    y += a * (random() * 2 - 1 - y)
    base += b * (y - base)
    return y - base
  }
}

/** Two-pole resonator whose centre and width may change every sample.
 * Coefficients are only recomputed when either does. */
export function resonator(sr: number): (x: number, freq: number, width: number) => number {
  let y1 = 0, y2 = 0, f = NaN, w = NaN, a = 0, b = 0, c = 0
  return (x, freq, width) => {
    if (freq !== f || width !== w) {
      f = freq
      w = width
      const r = Math.exp(-Math.PI * width / sr)
      a = 1 - r
      b = 2 * r * Math.cos(TAU * freq / sr)
      c = r * r
    }
    const y = a * x + b * y1 - c * y2
    y2 = y1
    y1 = y
    return y
  }
}

/** Struck metal or wood: decaying partials, each with its own phase. */
type Mode = [freq: number, decay: number, gain: number]
function ring(d: Float32Array, sr: number, at: number, modes: Mode[], random: Random, gain = 1) {
  const start = Math.max(0, Math.floor(at * sr))
  for (const [freq, decay, level] of modes) {
    const f = freq * (1 + 0.03 * (random() - 0.5)), phase = TAU * random()
    const end = Math.min(d.length, start + Math.ceil(decay * 7 * sr))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      d[i] += gain * level * Math.exp(-t / decay) * Math.sin(TAU * f * t + phase) * Math.min(1, t / 0.0004)
    }
  }
}

/** A burst of band noise with a quick attack and exponential decay. */
function burst(d: Float32Array, sr: number, random: Random, o: {
  at: number; length: number; decay: number; low: number; high: number; gain: number; attack?: number
}) {
  const noise = bandNoise(random, sr, o.low, o.high), start = Math.max(0, Math.floor(o.at * sr))
  const end = Math.min(d.length, start + Math.ceil(o.length * sr)), attack = o.attack ?? 0.0006
  for (let i = start; i < end; i++) {
    const t = (i - start) / sr
    d[i] += o.gain * noise() * Math.exp(-t / o.decay) * Math.min(1, t / attack)
  }
}

/** A falling sine thump, the low half of every impact. */
function thump(d: Float32Array, sr: number, at: number, from: number, to: number, decay: number, gain: number) {
  const start = Math.max(0, Math.floor(at * sr)), end = Math.min(d.length, start + Math.ceil(decay * 6 * sr))
  let phase = 0
  for (let i = start; i < end; i++) {
    const t = (i - start) / sr
    phase += TAU * (to + (from - to) * Math.exp(-t / (decay * 0.6))) / sr
    d[i] += gain * Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t / 0.0015)
  }
}

// ---------------------------------------------------------------------------
// Mix

export interface Levels { effects: number; ambience: number; voice: number }

/** Bus gains from the player's sliders. Radio is a voice, the building is
 * ambience, everything the body and the pistol do is an effect. */
export function mixLevels(volumes: MixVolumes, muted = false): Levels {
  return {
    effects: groupLevel(volumes, 'effects', muted),
    ambience: groupLevel(volumes, 'ambience', muted),
    voice: groupLevel(volumes, 'voice', muted),
  }
}

// ---------------------------------------------------------------------------
// The player's body

export const BODY_AUDIO = {
  /** Player speed (m/s) heard as a flat-out run. */
  runSpeed: 3.6,
  /** Chance that a step on these old boards answers with a creak. */
  creakChance: 0.14,
} as const

export interface StepPlayback {
  gain: number
  rate: number
  /** Harness and kit rattle, 0 for none. */
  jingle: number
  /** Floorboard complaint, 0 for none. */
  creak: number
  /** Cloth rubbing over the chest microphone. */
  cloth: number
}

/** How hard a boot lands. A run lands heavier and rattles the kit; the left
 * and right feet are never quite the same. */
export function footstepPlayback(speed: number, foot: number, random: Random): StepPlayback {
  const pace = clamp01(speed / BODY_AUDIO.runSpeed)
  return {
    gain: 0.36 + 0.62 * pace ** 0.85,
    rate: (foot ? 1 : 0.95) * (0.97 + 0.06 * random()) * (1 - 0.05 * pace),
    jingle: random() < 0.3 + 0.6 * pace ? 0.12 + 0.3 * pace : 0,
    creak: random() < BODY_AUDIO.creakChance * (1 - 0.5 * pace) ? 0.2 + 0.25 * random() : 0,
    cloth: 0.08 + 0.26 * pace,
  }
}

/** A heavy boot on grimy boards: heel, the boards answering, the sole slapping
 * down, then grit under it. */
export function heavyBoot(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.34)
  const toe = 0.048 + 0.03 * random()
  thump(d, sr, 0, 120 + 30 * random(), 58 + 14 * random(), 0.032, 1)
  burst(d, sr, random, { at: 0, length: 0.08, decay: 0.014, low: 60, high: 520, gain: 1.6 })
  burst(d, sr, random, { at: 0, length: 0.03, decay: 0.004, low: 900, high: 5200, gain: 0.9 })
  // The boards: a hollow knock under the heel.
  ring(d, sr, 0.002, [[170 + 50 * random(), 0.035, 0.32], [410 + 90 * random(), 0.016, 0.14]], random)
  thump(d, sr, toe, 95, 60, 0.02, 0.4)
  burst(d, sr, random, { at: toe, length: 0.09, decay: 0.017, low: 700, high: 4200, gain: 0.85 })
  for (let n = 0; n < 10; n++) {
    burst(d, sr, random, {
      at: toe + 0.14 * random() ** 1.4, length: 0.003, decay: 0.0007, low: 1800, high: 9000, gain: 0.12 + 0.3 * random(),
    })
  }
  return normalize(d, 0.85)
}

/** The partner's lighter rubber sole rolls onto the tile. A catch-up jog
 * lands flatter and shakes a loose buckle just after the weight settles.
 * Bake the whole contact into one voice so all of it stays at the ankle. */
export function partnerBoot(sr: number, seed: number, sound: typeof PARTNER_BOOTS[number]): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.21)
  const jog = sound === 'partnerJog'
  const sole = jog ? 0.021 + 0.01 * random() : 0.061 + 0.015 * random()
  thump(d, sr, 0, 205 + 35 * random(), 107 + 18 * random(), 0.018, 0.76)
  burst(d, sr, random, { at: 0, length: 0.04, decay: 0.007, low: 850, high: 4600, gain: 0.95 })
  burst(d, sr, random, { at: 0, length: 0.1, decay: 0.021, low: 170, high: 850, gain: 1.6 })
  thump(d, sr, sole, 165, 96, 0.016, jog ? 0.59 : 0.4)
  burst(d, sr, random, { at: sole, length: 0.12, decay: 0.022, low: 650, high: 3200, gain: 0.95, attack: 0.003 })
  if (jog) {
    const tick = 0.084 + 0.018 * random()
    ring(d, sr, tick, [[1870, 0.009, 0.09], [3380, 0.006, 0.065]], random)
    burst(d, sr, random, { at: tick, length: 0.06, decay: 0.01, low: 450, high: 2100, gain: 0.42 })
  }
  return normalize(d, 0.8)
}

/** Clips, a buckle and the radio clatter against each other on the vest. */
export function gearJingle(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.22)
  const tings = 3 + Math.floor(3 * random())
  for (let n = 0; n < tings; n++) {
    const at = 0.06 * random() ** 1.2, base = 2600 + 3600 * random()
    ring(d, sr, at, [[base, 0.018 + 0.03 * random(), 0.5], [base * 2.76, 0.01, 0.25], [base * 0.53, 0.012, 0.2]], random,
      0.3 + 0.7 * random())
  }
  burst(d, sr, random, { at: 0, length: 0.05, decay: 0.01, low: 300, high: 1400, gain: 0.25 }) // the pouch it sits in
  return normalize(d, 0.6)
}

/** Old boards giving under weight: stick-slip pulses through a wooden body. */
export function floorCreak(sr: number, seed: number): Float32Array {
  const random = seeded(seed), length = 0.22 + 0.3 * random(), d = seconds(sr, length)
  const body = resonator(sr), shell = resonator(sr)
  const f0 = 300 + 260 * random(), rise = 1.15 + 0.4 * random(), rateA = 28 + 30 * random(), rateB = 60 + 70 * random()
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const u = i / d.length
    phase += lerp(rateA, rateB, u) / sr
    let pulse = 0
    if (phase >= 1) { phase -= 1; pulse = 0.5 + random() }
    const x = pulse + 0.02 * (random() * 2 - 1)
    const env = Math.sin(Math.PI * u) ** 0.7
    d[i] = env * (body(x, f0 * lerp(1, rise, u), 45) + 0.5 * shell(x, f0 * 2.3 * lerp(1, rise, u), 90))
  }
  return normalize(d, 0.55)
}

// ---------------------------------------------------------------------------
// The pistol

/** A 9 mm report as a chest microphone hears it a foot from the muzzle: a
 * hard crack, a short bright body, the low push of the blast, then the slide
 * cycling. The echo comes from the hall, not from this buffer. */
export function pistolReport(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.62)
  // N-wave: up, then a deeper down, a third of a millisecond each.
  const edge = Math.max(2, Math.round(sr * 0.00032))
  for (let i = 0; i < edge * 3 && i < d.length; i++) d[i] += i < edge ? 1.6 : i < edge * 2.2 ? -1.3 : 0.4
  burst(d, sr, random, { at: 0, length: 0.03, decay: 0.0026, low: 2000, high: 12000, gain: 1.8, attack: 0.00005 })
  burst(d, sr, random, { at: 0, length: 0.2, decay: 0.028, low: 180, high: 2600, gain: 1.7, attack: 0.0002 })
  burst(d, sr, random, { at: 0.001, length: 0.5, decay: 0.11, low: 300, high: 1400, gain: 0.18, attack: 0.004 })
  thump(d, sr, 0, 160 + 30 * random(), 44, 0.07, 1.4)
  // The slide slamming back, then home.
  ring(d, sr, 0.024 + 0.006 * random(), [[2300, 0.006, 0.18], [3700, 0.005, 0.14], [5900, 0.003, 0.1]], random)
  ring(d, sr, 0.058 + 0.008 * random(), [[1900, 0.008, 0.22], [3100, 0.006, 0.16], [4700, 0.004, 0.1]], random)
  return normalize(d, 0.98)
}

/** Where a magazine comes to rest after falling from waist height: each
 * bounce lower and sooner than the last. Seconds after release. */
export function bounceTimes(dropHeight: number, restitution: number, count: number): number[] {
  const g = 9.81, e = clamp(restitution, 0, 0.95)
  let t = Math.sqrt(2 * Math.max(0, dropHeight) / g), v = Math.sqrt(2 * g * Math.max(0, dropHeight))
  const times: number[] = []
  for (let n = 0; n < count; n++) {
    times.push(t)
    v *= e
    t += 2 * v / g
  }
  return times
}

export type ReloadSound = 'reach' | 'release' | 'clatter' | 'seat' | 'slide'

/** Small, close, dry mechanical sounds for each beat of the reload. */
export function reloadSound(sr: number, kind: ReloadSound, seed: number): Float32Array {
  const random = seeded(seed)
  if (kind === 'reach') {
    // A hand slapping a pouch and the flap's hook-and-loop tearing open.
    const d = seconds(sr, 0.3)
    burst(d, sr, random, { at: 0, length: 0.06, decay: 0.012, low: 120, high: 900, gain: 1 })
    for (let n = 0; n < 40; n++) {
      burst(d, sr, random, { at: 0.03 + 0.15 * (n / 40) + 0.004 * random(), length: 0.004, decay: 0.001, low: 1500, high: 7000, gain: 0.3 + 0.4 * random() })
    }
    return normalize(d, 0.55)
  }
  if (kind === 'release') {
    // The catch clicks, then the empty magazine slides out of the grip.
    const d = seconds(sr, 0.2)
    ring(d, sr, 0, [[4300, 0.003, 0.6], [6900, 0.002, 0.4], [2100, 0.004, 0.3]], random)
    const slide = bandNoise(random, sr, 1200, 5000), start = Math.floor(0.012 * sr), length = Math.floor(0.09 * sr)
    for (let i = 0; i < length && start + i < d.length; i++) d[start + i] += 0.35 * slide() * Math.sin(Math.PI * i / length) ** 1.5
    ring(d, sr, 0.1, [[3400, 0.004, 0.25]], random)
    return normalize(d, 0.6)
  }
  if (kind === 'clatter') {
    // Steel and polymer hitting boards, bouncing, then skittering to rest.
    const d = seconds(sr, 0.75)
    const bounces = bounceTimes(0.02, 0.36, 4)
    bounces.forEach((t, n) => {
      // First contact at 0: the fall itself is part of the reload's timing.
      const k = 0.36 ** n, at = t - bounces[0]
      thump(d, sr, at, 260, 120, 0.012, 0.8 * k)
      ring(d, sr, at, [[880 + 80 * random(), 0.05, 0.5], [1730, 0.035, 0.4], [2950, 0.025, 0.35], [4400, 0.015, 0.2]], random, k)
      burst(d, sr, random, { at, length: 0.02, decay: 0.003, low: 1500, high: 8000, gain: 0.5 * k })
    })
    const skid = bandNoise(random, sr, 900, 4200), start = Math.floor(0.3 * sr)
    for (let i = start; i < d.length; i++) d[i] += 0.06 * skid() * Math.exp(-(i - start) / (0.07 * sr)) * (random() < 0.3 ? 2.5 : 1)
    return normalize(d, 0.75)
  }
  if (kind === 'seat') {
    // The fresh magazine scraping up the well, the catch, a palm slap.
    const d = seconds(sr, 0.22)
    const scrape = bandNoise(random, sr, 800, 4500), length = Math.floor(0.06 * sr)
    for (let i = 0; i < length; i++) d[i] += 0.3 * scrape() * (i / length) ** 2
    ring(d, sr, 0.062, [[3600, 0.004, 0.7], [5200, 0.003, 0.5], [1500, 0.006, 0.4]], random)
    ring(d, sr, 0.07, [[2700, 0.005, 0.4]], random)
    thump(d, sr, 0.064, 210, 120, 0.015, 0.7)
    burst(d, sr, random, { at: 0.064, length: 0.04, decay: 0.008, low: 150, high: 1400, gain: 0.6 })
    return normalize(d, 0.8)
  }
  // Slide released on a dry pistol: the loudest thing the reload does.
  const d = seconds(sr, 0.24)
  ring(d, sr, 0, [[3900, 0.003, 0.35], [6200, 0.002, 0.25]], random) // slide stop pressed
  ring(d, sr, 0.03, [[1850, 0.012, 0.7], [3150, 0.009, 0.55], [4650, 0.006, 0.4], [7400, 0.003, 0.25]], random)
  thump(d, sr, 0.03, 240, 130, 0.014, 0.6)
  burst(d, sr, random, { at: 0.03, length: 0.03, decay: 0.004, low: 2000, high: 9000, gain: 0.5 })
  return normalize(d, 0.85)
}

// ---------------------------------------------------------------------------
// The hall

export interface HallShape {
  /** Wall to wall, metres. Sets the flutter between them. */
  width: number
  /** Floor to ceiling, metres. */
  height: number
  /** Distances to the big surfaces that answer late: far doors, stairwells. */
  far: number[]
  /** Seconds for the tail to fall 60 dB. */
  rt60: number
  /** Seconds of response kept. */
  length: number
  /** How much of the late energy is early slap (0..1). */
  slap: number
}

/** The trial's narrow plaster-and-tile corridor, opening into halls. */
export const CORRIDOR: HallShape = { width: 3.4, height: 3.1, far: [8.5, 15, 24], rt60: 1.9, length: 2.4, slap: 0.55 }
/** Further wings of the building, heard only as a long dark tail. */
export const FAR_WING: HallShape = { width: 9, height: 7, far: [26, 38, 55], rt60: 3.4, length: 3.8, slap: 0.3 }

export interface Reflection { time: number; gain: number; side: -1 | 0 | 1 }

/** Mirror images of a source at the chest in a long box. Side reflections
 * alternate walls, so each ear hears its own wall first. */
export function reflections(shape: HallShape): Reflection[] {
  const out: Reflection[] = []
  for (let k = 1; k <= 12; k++) {
    const time = k * shape.width / SPEED_OF_SOUND
    if (time > 0.3) break
    out.push({ time, gain: 0.8 * 0.82 ** k, side: k % 2 ? -1 : 1 })
  }
  for (let k = 1; k <= 6; k++) {
    const time = k * shape.height / SPEED_OF_SOUND
    if (time > 0.3) break
    out.push({ time, gain: 0.55 * 0.75 ** k, side: 0 })
  }
  for (const [n, distance] of shape.far.entries()) {
    out.push({ time: 2 * distance / SPEED_OF_SOUND, gain: shape.slap * 0.72 ** n, side: 0 })
  }
  return out.sort((a, b) => a.time - b.time)
}

/** Stereo impulse response for a ConvolverNode: early reflections from the
 * shape, a diffuse tail that builds then decays at rt60, and air taking the
 * top off as it dies. Normalized to unit energy per channel so the send level
 * means the same for every shape. */
export function hallImpulse(sr: number, seed: number, shape: HallShape): [Float32Array, Float32Array] {
  const random = seeded(seed)
  const sides = [seconds(sr, shape.length), seconds(sr, shape.length)] as [Float32Array, Float32Array]
  const decay = 6.91 / shape.rt60, early = reflections(shape), first = early[0]?.time ?? 0
  sides.forEach((d, channel) => {
    for (const r of early) {
      // Each ear: its own wall a touch louder, a few hundred microseconds apart.
      const own = r.side === 0 ? 1 : (r.side < 0) === (channel === 0) ? 1 : 0.6
      const at = Math.floor((r.time + (channel ? 0.00035 : 0) * (r.side || 1) + 0.0004 * random()) * sr)
      if (at < d.length) d[at] += r.gain * own * (random() < 0.5 ? -1 : 1)
    }
    let y = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      // The diffuse tail builds up once the first surface has answered.
      const build = clamp01((t - first) / 0.05)
      const x = d[i] + 0.22 * build * Math.exp(-decay * t) * (random() * 2 - 1)
      const cutoff = 1100 + 7000 * Math.exp(-t / (shape.rt60 * 0.22))
      y += (1 - Math.exp(-TAU * cutoff / sr)) * (x - y)
      d[i] = y
    }
    let energy = 0
    for (let i = 0; i < d.length; i++) energy += d[i] * d[i]
    const k = energy > 0 ? 1 / Math.sqrt(energy) : 0
    const fade = Math.min(d.length, Math.floor(0.05 * sr))
    for (let i = 0; i < d.length; i++) d[i] *= k * (i >= d.length - fade ? (d.length - i) / fade : 1)
  })
  return sides
}

/** Building hum: a slow rumble through the floor, mains hum in old wiring
 * and air moving. Every partial fits the loop a whole number of times and
 * the noise is cross-faded across the seam, so it loops without a click. */
export function roomTone(sr: number, length: number, seed: number): Float32Array {
  const random = seeded(seed), n = Math.ceil(sr * length), fade = Math.floor(sr * 0.5)
  const raw = new Float32Array(n + fade)
  const rumble = bandNoise(random, sr, 18, 110), air = bandNoise(random, sr, 1800, 6000)
  const fit = (f: number) => Math.max(1, Math.round(f * length)) / length
  // Mains hum and its harmonics: one period in a table, read with a phase
  // that fits the loop a whole number of times.
  const mains = fit(50), wobble = fit(0.13), table = new Float32Array(1024)
  for (let k = 0; k < table.length; k++) {
    const p = TAU * k / table.length
    table[k] = 0.05 * Math.sin(p) + 0.035 * Math.sin(2 * p) + 0.012 * Math.sin(3 * p) + 0.006 * Math.sin(5 * p)
  }
  for (let i = 0; i < raw.length; i++) {
    const t = i / sr, phase = (mains * t % 1) * table.length, k = Math.floor(phase), f = phase - k
    const hum = table[k] + (table[(k + 1) % table.length] - table[k]) * f
    raw[i] = 1.6 * rumble() + 0.035 * air() + hum * (0.75 + 0.25 * Math.sin(TAU * wobble * t))
  }
  const d = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    d[i] = raw[i]
    if (i < fade) {
      // Head blended with what follows the tail, so sample n wraps to sample 0.
      const k = i / fade
      d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k)
    }
  }
  let peak = 0
  for (const v of d) peak = Math.max(peak, Math.abs(v))
  if (peak > 0) for (let i = 0; i < n; i++) d[i] *= 0.5 / peak
  return d
}

// ---------------------------------------------------------------------------
// Voices: zombies, and the partner on the radio

export type VoiceKind = 'groan' | 'gurgle' | 'screech' | 'attack' | 'pain' | 'die' | 'howl' | 'radio'

type Vowel = readonly [f1: number, f2: number, f3: number]
/** A long, slack throat: lower and more open than a healthy speaker. */
export const VOWELS: Record<'uh' | 'aa' | 'oh' | 'oo' | 'eh' | 'ae' | 'ih' | 'rr', Vowel> = {
  uh: [560, 1050, 2350], aa: [690, 1120, 2450], oh: [440, 780, 2350], oo: [330, 780, 2250],
  eh: [520, 1700, 2450], ae: [640, 1650, 2380], ih: [400, 1850, 2500], rr: [440, 1150, 1550],
}

export interface VoiceParams {
  kind: VoiceKind
  duration: number
  /** Pitch at the start, the peak and the end (Hz). */
  pitch: [number, number, number]
  /** Where the peak falls, 0..1. */
  peakAt: number
  vowels: Vowel[]
  /** Formant bandwidth multiplier: wide is wet and ragged. */
  width: number
  /** Aspiration level against the voiced pulse. */
  breath: number
  /** Alternate-period loss: 0 clean, 1 creaking vocal fry. */
  fry: number
  /** Throat flutter, 0..1. */
  gurgle: number
  /** Pitch instability as a fraction of pitch: torn throats waver. */
  wobble: number
  /** Drive into a soft clip, 1 clean. */
  drive: number
  attack: number
  release: number
  /** Syllables, for radio speech; 0 for one long cry. */
  syllables: number
}

const pick = <T>(random: Random, list: readonly T[]) => list[Math.floor(random() * list.length) % list.length]

/** A cry's shape. Ranges are wide enough that no two sound copy-pasted. */
export function voiceParams(kind: VoiceKind, random: Random, syllables = 0): VoiceParams {
  const r = (lo: number, hi: number) => lerp(lo, hi, random())
  const V = VOWELS
  const base: Omit<VoiceParams, 'kind' | 'duration' | 'pitch' | 'vowels'> = {
    peakAt: 0.3, width: 1.6, breath: 0.35, fry: 0.45, gurgle: 0.3, wobble: 0.02, drive: 1.4, attack: 0.12, release: 0.4, syllables: 0,
  }
  switch (kind) {
    case 'groan': {
      const f = r(62, 92)
      return { ...base, kind, duration: r(1.4, 2.6), pitch: [f * 0.85, f * r(1.1, 1.3), f * 0.7], peakAt: r(0.2, 0.45),
        vowels: [pick(random, [V.oh, V.uh]), V.aa, pick(random, [V.uh, V.rr, V.oo])], fry: r(0.4, 0.7) }
    }
    case 'howl': // far away, longer, and mostly heard through walls
      return { ...base, kind, duration: r(2.2, 3.6), pitch: [r(85, 110), r(140, 190), r(70, 90)], peakAt: r(0.25, 0.5),
        vowels: [V.oo, V.aa, V.oh, V.uh], breath: 0.45, fry: 0.3, attack: 0.3, release: 0.9 }
    case 'gurgle':
      return { ...base, kind, duration: r(0.8, 1.4), pitch: [r(48, 60), r(55, 68), r(42, 50)], vowels: [V.rr, V.uh, V.oh],
        breath: 0.5, fry: 0.85, gurgle: 0.9, width: 2, attack: 0.05, release: 0.25 }
    case 'screech':
      return { ...base, kind, duration: r(0.7, 1.1), pitch: [r(220, 280), r(360, 470), r(260, 330)], peakAt: r(0.15, 0.3),
        vowels: [V.ae, V.eh, V.ae], breath: 0.9, fry: 0.25, gurgle: 0.2, wobble: 0.07, width: 1.9, drive: 3.2, attack: 0.03, release: 0.25 }
    case 'attack':
      return { ...base, kind, duration: r(0.5, 0.8), pitch: [r(130, 170), r(200, 260), r(110, 140)], peakAt: 0.25,
        vowels: [V.aa, V.ae, V.uh], breath: 0.75, fry: 0.35, gurgle: 0.4, wobble: 0.05, drive: 2.6, attack: 0.02, release: 0.18 }
    case 'pain':
      return { ...base, kind, duration: r(0.3, 0.5), pitch: [r(150, 190), r(190, 240), r(90, 120)], peakAt: 0.15,
        vowels: [V.ih, V.uh], breath: 0.6, fry: 0.3, drive: 2.2, attack: 0.008, release: 0.12 }
    case 'die':
      return { ...base, kind, duration: r(1, 1.5), pitch: [r(120, 150), r(125, 155), r(42, 55)], peakAt: 0.1,
        vowels: [V.aa, V.uh, V.oh], breath: 0.55, fry: 0.75, gurgle: 0.7, attack: 0.02, release: 0.5 }
    case 'radio': {
      const count = Math.max(1, Math.round(syllables))
      const vowels = Array.from({ length: count }, () => pick(random, [V.uh, V.aa, V.eh, V.ih, V.oh, V.ae]))
      const f = r(108, 132)
      return { ...base, kind, duration: count / r(4.2, 5.2) + 0.1, pitch: [f * 1.08, f * 1.15, f * 0.86], peakAt: 0.2,
        vowels, width: 1, breath: 0.12, fry: 0.08, gurgle: 0, wobble: 0.01, drive: 1, attack: 0.02, release: 0.06, syllables: count }
    }
  }
}

/** Glottal pulses through three moving formants: enough of a throat for a
 * groan to read as a person, without a single recorded sample. */
export function synthVoice(sr: number, p: VoiceParams, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, p.duration)
  const formants = [resonator(sr), resonator(sr), resonator(sr)]
  const widths = [85 * p.width, 120 * p.width, 190 * p.width], gains = [1, 0.62, 0.32]
  const flutter = bandNoise(random, sr, 8, 38), waver = bandNoise(random, sr, 2, 14)
  // One-pole lowpassed uniform noise has variance a / (3 (2 - a)): divide it
  // out so `wobble` is the pitch's standard deviation at any rate.
  const a14 = 1 - Math.exp(-TAU * 14 / sr), unit = Math.sqrt(3 * (2 - a14) / a14)
  // Speech: syllables of uneven length, some followed by a short pause
  // between words, so a radio line never ticks like a metronome.
  const weights = Array.from({ length: Math.max(1, p.syllables) }, () => 0.6 + 0.9 * random())
  const sum = weights.reduce((a, b) => a + b, 0)
  const edges = weights.reduce<number[]>((list, w) => [...list, list[list.length - 1] + w / sum], [0])
  const closes = weights.map(() => (random() < 0.3 ? 0.5 : 0.62 + 0.2 * random()))
  const open = 0.62 // open quotient
  let phase = 0, period = 0, periodGain = 1, previous = 0, drift = 0
  let vowel: readonly number[] = p.vowels[0]
  for (let i = 0; i < d.length; i++) {
    const u = i / d.length, t = i / sr
    // Pitch contour with a little wander.
    const [a, peak, b] = p.pitch
    const base = u < p.peakAt ? lerp(a, peak, smooth(u / p.peakAt)) : lerp(peak, b, smooth((u - p.peakAt) / (1 - p.peakAt)))
    drift += (random() - 0.5) * 0.002
    drift *= 0.999
    const f0 = Math.max(20, base * (1 + drift + 0.012 * Math.sin(TAU * 5.3 * t) + p.wobble * unit * waver()))
    phase += f0 / sr
    if (phase >= 1) {
      phase -= 1
      period++
      periodGain = (period % 2 && random() < p.fry ? 1 - 0.75 * p.fry : 1) * (0.88 + 0.24 * random())
    }
    // Glottal flow and its derivative, scaled so the pulse peaks near 1.
    const flow = phase < open ? Math.sin(Math.PI * phase / open) ** 2 : 0
    const pulse = (flow - previous) * (open * sr / f0) / Math.PI
    previous = flow
    const aspiration = (random() * 2 - 1) * p.breath * (0.35 + flow)
    let x = pulse * periodGain + aspiration
    x *= 1 + p.gurgle * 1.6 * flutter()

    // Vowel path: across the cry, or one vowel per syllable for speech.
    // Glides move every 32 samples (under a millisecond), so the formant
    // filters keep their coefficients in between.
    let gate = 1
    if (p.syllables > 0) {
      let k = 0
      while (k < p.syllables - 1 && u >= edges[k + 1]) k++
      const f = (u - edges[k]) / (edges[k + 1] - edges[k]), close = closes[k]
      vowel = p.vowels[Math.min(p.vowels.length - 1, k)]
      gate = f < close ? Math.sin(Math.PI * Math.min(1, f / close)) ** 0.6 : 0
      if (f >= 0.7 && f < 0.82 && k % 3 === 0) x += 0.5 * (random() * 2 - 1) // a fricative between some
    } else if (i % 32 === 0) {
      const s = u * (p.vowels.length - 1), k = Math.min(p.vowels.length - 2, Math.floor(s))
      const from = p.vowels[k], to = p.vowels[k + 1] ?? from, f = smooth(Math.max(0, s - k))
      vowel = [lerp(from[0], to[0], f), lerp(from[1], to[1], f), lerp(from[2], to[2], f)]
    }
    let y = 0
    for (let k = 0; k < 3; k++) y += gains[k] * formants[k](x, vowel[k], widths[k])
    const env = Math.min(1, t / p.attack) * Math.min(1, (p.duration - t) / p.release) * gate
    d[i] = Math.tanh(y * 6 * p.drive) * env
  }
  return normalize(d, 0.9)
}

// ---------------------------------------------------------------------------
// Zombie bodies

/** A body folding onto boards: the weight, then limbs and head after it. */
export function bodyFall(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.9)
  thump(d, sr, 0, 90, 46, 0.09, 1.3)
  burst(d, sr, random, { at: 0, length: 0.25, decay: 0.05, low: 50, high: 600, gain: 1.5 })
  ring(d, sr, 0.002, [[150 + 40 * random(), 0.06, 0.4], [330 + 60 * random(), 0.03, 0.2]], random)
  for (const at of [0.09 + 0.05 * random(), 0.2 + 0.08 * random(), 0.33 + 0.1 * random()]) {
    thump(d, sr, at, 140, 75, 0.03, 0.35 + 0.3 * random())
    burst(d, sr, random, { at, length: 0.06, decay: 0.012, low: 200, high: 2400, gain: 0.4 })
  }
  burst(d, sr, random, { at: 0.02, length: 0.5, decay: 0.15, low: 600, high: 3800, gain: 0.08, attack: 0.03 }) // cloth
  return normalize(d, 0.9)
}

/** A round going into a body: a wet, low smack. */
export function fleshHit(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.22)
  thump(d, sr, 0, 210, 95, 0.02, 1)
  burst(d, sr, random, { at: 0, length: 0.1, decay: 0.016, low: 120, high: 1600, gain: 1.4 })
  for (let n = 0; n < 14; n++) {
    burst(d, sr, random, { at: 0.004 + 0.07 * random(), length: 0.006, decay: 0.0015, low: 900, high: 5000, gain: 0.2 + 0.25 * random() })
  }
  return normalize(d, 0.8)
}

/** A foot dragged, or a quick bare step, from a zombie. */
export function zombieFoot(sr: number, seed: number, drag: boolean): Float32Array {
  const random = seeded(seed), d = seconds(sr, drag ? 0.45 : 0.18)
  if (drag) {
    const scrape = bandNoise(random, sr, 250, 2600), grain = bandNoise(random, sr, 2000, 7000)
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length
      d[i] = (scrape() + 0.35 * grain() * (random() < 0.15 ? 3 : 1)) * Math.sin(Math.PI * u) ** 1.3 * (0.7 + 0.3 * Math.sin(TAU * 9 * u))
    }
  } else {
    thump(d, sr, 0, 120, 70, 0.022, 1)
    burst(d, sr, random, { at: 0, length: 0.08, decay: 0.012, low: 100, high: 1800, gain: 1 })
    burst(d, sr, random, { at: 0.02 + 0.02 * random(), length: 0.05, decay: 0.01, low: 700, high: 3500, gain: 0.4 })
  }
  return normalize(d, 0.7)
}

// ---------------------------------------------------------------------------
// The radio on the vest

export const RADIO = {
  /** Seconds per word when a caller does not say how long a line lasts. */
  perWord: 0.32,
  minLine: 1.1,
  maxLine: 5.5,
  /** Gap between two lines of one exchange, seconds. */
  gap: 0.25,
  /** The squelch leads the voice by this much. */
  lead: 0.09,
} as const

export interface Transmission {
  /** Seconds after the event. */
  start: number
  end: number
  syllables: number
  text: string
}

/** Rough syllable count: vowel groups per word, at least one each. */
export function syllables(text: string): number {
  return text.toLowerCase().split(/[^a-z']+/).filter(Boolean)
    .reduce((n, word) => n + Math.max(1, (word.replace(/e$/, '').match(/[aeiouy]+/g) ?? []).length), 0)
}

/** Each line of a radio event is its own key-up: squelch, speech, squelch.
 * A `duration` covers the whole event; otherwise it comes from the words. */
export function radioSchedule(text: string, duration?: number): Transmission[] {
  const lines = text.split('\n').map(line => line.replace(/^\s*>>\s*/, '').trim()).filter(Boolean)
  if (!lines.length) return []
  const words = lines.map(line => line.split(/\s+/).length)
  const natural = words.map(n => clamp(0.35 + n * RADIO.perWord, RADIO.minLine, RADIO.maxLine))
  const total = natural.reduce((a, b) => a + b, 0) + RADIO.gap * (lines.length - 1)
  const scale = duration && Number.isFinite(duration) && duration > 0 ? Math.min(1, duration / total) : 1
  const out: Transmission[] = []
  let at = 0
  lines.forEach((line, n) => {
    const length = Math.max(0.5, natural[n] * scale)
    out.push({ start: at, end: at + length, syllables: Math.max(1, syllables(line)), text: line })
    at += length + RADIO.gap * scale
  })
  return out
}

/** Key-up noise: a click and a short hiss before the voice; on release the
 * squelch tail, louder, cut off hard. */
export function squelch(sr: number, kind: 'open' | 'close', seed: number): Float32Array {
  const random = seeded(seed), length = kind === 'open' ? 0.12 : 0.26, d = seconds(sr, length)
  const hiss = bandNoise(random, sr, 600, 4200)
  const hold = kind === 'open' ? 0.075 : 0.2
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    const env = Math.min(1, t / 0.003) * (t < hold ? 1 : Math.exp(-(t - hold) / 0.006))
    d[i] = hiss() * env * (kind === 'open' ? 0.55 : 1) * (1 + 0.3 * Math.sin(TAU * 37 * t))
  }
  // The key click, and a carrier blip as the receiver opens or drops.
  ring(d, sr, 0, [[1900, 0.002, 0.8], [4100, 0.0015, 0.5]], random)
  const from = kind === 'open' ? 1250 : 1750, to = kind === 'open' ? 1250 : 980
  const start = kind === 'open' ? 0.004 : hold - 0.045, length2 = 0.045
  let phase = 0
  for (let i = Math.floor(start * sr); i < Math.min(d.length, Math.floor((start + length2) * sr)); i++) {
    const u = (i / sr - start) / length2
    phase += TAU * lerp(from, to, u) / sr
    d[i] += 0.16 * Math.sin(phase) * Math.sin(Math.PI * u)
  }
  return normalize(d, kind === 'open' ? 0.55 : 0.75)
}

// ---------------------------------------------------------------------------
// Things heard from somewhere else in the building

export const DISTANT = {
  minDelay: 7,
  maxDelay: 19,
  minDistance: 14,
  maxDistance: 34,
} as const

/** Seconds until the building next answers. Busier with more of them about. */
export function distantDelay(random: Random, alive: number): number {
  const busy = 1 / (1 + 0.25 * Math.max(0, alive))
  return lerp(DISTANT.minDelay, DISTANT.maxDelay, random()) * (0.55 + 0.45 * busy)
}

/** A point somewhere through the walls: never in front of the light for
 * long, sometimes a floor up. */
export function distantSpot(random: Random, x: number, y: number, z: number): [number, number, number] {
  const angle = TAU * random(), distance = lerp(DISTANT.minDistance, DISTANT.maxDistance, random() ** 0.8)
  const up = random() < 0.3 ? 3.5 + 2 * random() : random() < 0.15 ? -3.5 : 0
  return [x + Math.sin(angle) * distance, y + up, z + Math.cos(angle) * distance]
}

/** Through plaster and doors: quieter, duller, mostly echo. */
export function occlusion(distance: number): { gain: number; cutoff: number; wet: number } {
  const t = clamp01((distance - 6) / 34)
  return { gain: lerp(1, 0.22, t), cutoff: 6000 * Math.pow(420 / 6000, Math.sqrt(t)), wet: lerp(0.3, 1.6, t) }
}

/** Which of these targets a round fired along `way` from `from` hits: the
 * nearest whose body column passes within `radius` of the ray. */
export function aimedAt(from: readonly number[], way: readonly number[], targets: readonly (readonly number[])[],
  radius = 0.32, height = 1.7): number {
  let best = -1, bestT = Infinity
  targets.forEach(([x, y, z], n) => {
    // Closest approach of the ray to the vertical segment (x, y..y+height, z).
    const wx = x - from[0], wz = z - from[2]
    const flat = Math.hypot(way[0], way[2])
    if (flat < 1e-6) return
    const t = (wx * way[0] + wz * way[2]) / (flat * flat)
    if (t <= 0) return
    const px = from[0] + way[0] * t, py = from[1] + way[1] * t, pz = from[2] + way[2] * t
    const side = Math.hypot(px - x, pz - z)
    if (side > radius || py < y - 0.05 || py > y + height) return
    if (t < bestT) { bestT = t; best = n }
  })
  return best
}

/** A spent case landing on boards: a few bright brass pings. */
export function shellCasing(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.45)
  bounceTimes(0.012, 0.45, 4).forEach((t, n, all) => {
    const at = t - all[0], k = 0.5 ** n
    ring(d, sr, at, [[3800 + 500 * random(), 0.05, 0.6], [6400 + 700 * random(), 0.03, 0.45], [9100, 0.015, 0.2]], random, k)
    burst(d, sr, random, { at, length: 0.006, decay: 0.001, low: 2000, high: 9000, gain: 0.3 * k })
  })
  return normalize(d, 0.6)
}
