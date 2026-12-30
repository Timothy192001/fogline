// Mono PCM, in seconds and Hz. The caller owns the mixer, room and listener.
import { rng as seeded } from './handling.ts'

export type Random = () => number
const TAU = 2 * Math.PI
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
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
