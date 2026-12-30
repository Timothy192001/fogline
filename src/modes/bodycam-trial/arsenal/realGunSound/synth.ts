// Samples for every gun sound, made by code: reports, handling, cases on the
// floor and the rooms they ring in. Plain maths on Float32Arrays, no three,
// no Web Audio, so node can test it and any mode can bake the same buffers.
// Seconds, Hz and metres. Every maker takes a seed, so variants repeat.
import { bandNoise, bounceTimes, normalize, reflections, seeded, type HallShape, type Random } from '../../audioSynth.ts'
import type { Burst, CasingKind, Partial, ReportProfile, Strike, Thump } from './profiles.ts'

const TAU = 2 * Math.PI
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const samples = (sr: number, t: number) => new Float32Array(Math.max(1, Math.ceil(sr * t)))
/** Spread a value by ±n of itself. */
const jitter = (random: Random, value: number, n: number) => value * (1 + n * (2 * random() - 1))

// ---------------------------------------------------------------------------
// Building blocks

export function addBurst(d: Float32Array, sr: number, random: Random, b: Burst, gain = 1) {
  const noise = bandNoise(random, sr, b.low, Math.min(b.high, sr * 0.45))
  const start = Math.max(0, Math.floor((b.at ?? 0) * sr)), end = Math.min(d.length, start + Math.ceil(b.length * sr))
  const attack = b.attack ?? 0.0005, k = Math.exp(-1 / (b.decay * sr))
  let env = b.gain * gain
  for (let i = start; i < end; i++) {
    const t = (i - start) / sr
    d[i] += noise() * env * (t < attack ? t / attack : 1)
    env *= k
  }
}

export function addThump(d: Float32Array, sr: number, at: number, t: Thump, gain = 1) {
  const start = Math.max(0, Math.floor(at * sr)), end = Math.min(d.length, start + Math.ceil(t.decay * 7 * sr))
  let phase = 0
  for (let i = start; i < end; i++) {
    const s = (i - start) / sr
    phase += TAU * (t.to + (t.from - t.to) * Math.exp(-s / (t.decay * 0.55))) / sr
    d[i] += gain * t.gain * Math.sin(phase) * Math.exp(-s / t.decay) * Math.min(1, s / 0.0012)
  }
}

/** Struck metal, polymer or wood: decaying partials, each its own phase. */
export function addRing(d: Float32Array, sr: number, at: number, partials: readonly Partial[], random: Random, gain = 1) {
  const start = Math.max(0, Math.floor(at * sr))
  for (const [freq, decay, level] of partials) {
    if (freq >= sr * 0.48) continue
    const f = freq * (1 + 0.025 * (random() - 0.5)), phase = TAU * random(), w = TAU * f / sr
    const end = Math.min(d.length, start + Math.ceil(decay * 7 * sr)), k = Math.exp(-1 / (decay * sr))
    let env = gain * level
    for (let i = start; i < end; i++) {
      const n = i - start
      d[i] += env * Math.sin(w * n + phase) * Math.min(1, n / (0.0003 * sr))
      env *= k
    }
  }
}

/** Steel or polymer sliding on steel: noise under a raised-sine envelope,
 * rough with the surface's own grain. */
export function addScrape(d: Float32Array, sr: number, random: Random, at: number, length: number, low: number, high: number, gain: number, rise = 1.5) {
  const noise = bandNoise(random, sr, low, Math.min(high, sr * 0.45))
  const start = Math.max(0, Math.floor(at * sr)), n = Math.ceil(length * sr)
  let grain = 1
  for (let i = 0; i < n && start + i < d.length; i++) {
    if (i % 64 === 0) grain = 0.55 + 0.9 * random()
    d[start + i] += gain * grain * noise() * Math.sin(Math.PI * i / n) ** rise
  }
}

function strike(d: Float32Array, sr: number, random: Random, s: Strike, gain = 1, at = s.at) {
  addRing(d, sr, at, s.partials, random, s.gain * gain)
  // A hard contact is a click of broadband noise, not only tones.
  addBurst(d, sr, random, { at, length: 0.006, decay: 0.0009, low: 1800, high: 11000, gain: s.gain * gain * 0.9, attack: 0.00005 })
  if (s.scrape) addScrape(d, sr, random, Math.max(0, at - s.scrape), s.scrape, 1400, 6500, s.gain * gain * 0.3)
}

// ---------------------------------------------------------------------------
// Reports

export interface ReportLayers {
  /** N-wave and crack: the first few milliseconds. */
  transient: Float32Array
  /** Bright body, low thump and lingering blast. */
  body: Float32Array
  /** Slide, bolt or frame ringing. */
  action: Float32Array
}

/** Each layer of one shot, unscaled. The seed spreads every layer a little,
 * so no two cached variants are the same shot. */
export function reportLayers(sr: number, p: ReportProfile, seed: number): ReportLayers {
  const random = seeded(seed)
  const transient = samples(sr, p.length), body = samples(sr, p.length), action = samples(sr, p.length)
  // N-wave: overpressure, a deeper underpressure, a small rebound.
  const edge = Math.max(2, Math.round(sr * jitter(random, p.wave.width, 0.12)))
  for (let i = 0; i < edge * 3 && i < transient.length; i++) {
    transient[i] += p.wave.gain * (i < edge ? 1 : i < edge * 2.2 ? -0.82 : 0.25)
  }
  addBurst(transient, sr, random, { ...p.crack, decay: jitter(random, p.crack.decay, 0.12) })
  addBurst(body, sr, random, { ...p.body, decay: jitter(random, p.body.decay, 0.1), high: jitter(random, p.body.high, 0.08) })
  addThump(body, sr, 0, { ...p.thump, from: jitter(random, p.thump.from, 0.1) })
  addBurst(body, sr, random, p.blast)
  for (const s of p.action) strike(action, sr, random, s, jitter(random, 1, 0.15), Math.max(0, s.at + 0.004 * (random() - 0.5)))
  return { transient, body, action }
}

/** One cached report: the layers summed and scaled to the profile's peak. */
export function gunReport(sr: number, p: ReportProfile, seed: number): Float32Array {
  const { transient, body, action } = reportLayers(sr, p, seed)
  for (let i = 0; i < body.length; i++) body[i] += transient[i] + action[i]
  return normalize(body, p.peak)
}

// ---------------------------------------------------------------------------
// Handling

export type HandlingKind =
  | 'pouch' | 'grip' | 'draw' | 'holster' | 'dryFire'
  | 'magRelease' | 'magSeat' | 'slideGrab' | 'slideBack' | 'slideHome'
  | 'pumpBack' | 'pumpForward' | 'shellHandle' | 'shellInsert'
  | 'hammerCock' | 'cylinderOpen' | 'cylinderClose' | 'ejectorRod' | 'speedLoader'
  | 'rifleMagOut' | 'rifleMagIn' | 'chargePull' | 'chargeRelease'

export const HANDLING_KINDS: readonly HandlingKind[] = [
  'pouch', 'grip', 'draw', 'holster', 'dryFire',
  'magRelease', 'magSeat', 'slideGrab', 'slideBack', 'slideHome',
  'pumpBack', 'pumpForward', 'shellHandle', 'shellInsert',
  'hammerCock', 'cylinderOpen', 'cylinderClose', 'ejectorRod', 'speedLoader',
  'rifleMagOut', 'rifleMagIn', 'chargePull', 'chargeRelease',
]

/** Cloth and webbing: the hand moving across the vest. */
function cloth(d: Float32Array, sr: number, random: Random, at: number, length: number, gain: number) {
  addScrape(d, sr, random, at, length, 250, 3200, gain, 1.2)
  for (let n = 0; n < 6; n++) addBurst(d, sr, random, { at: at + length * random(), length: 0.01, decay: 0.002, low: 600, high: 4000, gain: gain * 0.6 })
}

const STEEL_SMALL: Partial[] = [[3900, 0.004, 1], [6100, 0.003, 0.7], [2300, 0.005, 0.45]]

/** Small, close, dry mechanical sounds, each its own buffer. */
export function handlingSound(sr: number, kind: HandlingKind, seed: number): Float32Array {
  const random = seeded(seed)
  const r = (a: number, b: number) => a + (b - a) * random()
  const out = (length: number) => samples(sr, length)
  switch (kind) {
    case 'pouch': {
      // Hook-and-loop tearing, the flap, a magazine drawn out against nylon.
      const d = out(0.34)
      addBurst(d, sr, random, { at: 0, length: 0.05, decay: 0.012, low: 120, high: 900, gain: 0.8 })
      for (let n = 0; n < 34; n++) addBurst(d, sr, random, { at: 0.02 + 0.13 * n / 34 + 0.004 * random(), length: 0.004, decay: 0.001, low: 1600, high: 7500, gain: 0.25 + 0.35 * random() })
      cloth(d, sr, random, 0.16, 0.14, 0.3)
      return normalize(d, 0.5)
    }
    case 'grip': {
      // Glove leather creaking as the hands close on the grip again.
      const d = out(0.22)
      cloth(d, sr, random, 0, 0.16, 0.35)
      addRing(d, sr, 0.09, [[r(420, 520), 0.02, 0.4], [r(900, 1100), 0.012, 0.25]], random)
      return normalize(d, 0.35)
    }
    case 'draw':
    case 'holster': {
      // Steel leaving or entering a stiff holster, the sling or harness shifting.
      const d = out(0.42)
      const leaving = kind === 'draw'
      cloth(d, sr, random, 0, 0.2, 0.35)
      addScrape(d, sr, random, leaving ? 0.08 : 0.12, 0.16, 900, 5000, 0.55, leaving ? 1 : 2.2)
      addRing(d, sr, leaving ? 0.26 : 0.3, [[r(2100, 2500), 0.008, 0.6], [3700, 0.006, 0.4]], random)
      addThump(d, sr, leaving ? 0.26 : 0.3, { gain: 0.4, from: 260, to: 120, decay: 0.012 })
      return normalize(d, 0.5)
    }
    case 'dryFire': {
      // The trigger breaking on an empty chamber: a small, dead click.
      const d = out(0.12)
      addRing(d, sr, 0, [[r(3300, 3800), 0.003, 1], [5600, 0.002, 0.6]], random)
      addBurst(d, sr, random, { at: 0, length: 0.008, decay: 0.0012, low: 1500, high: 9000, gain: 0.7 })
      return normalize(d, 0.5)
    }
    case 'magRelease': {
      const d = out(0.2)
      addRing(d, sr, 0, [[r(4100, 4500), 0.003, 0.7], [6900, 0.002, 0.45], [2100, 0.004, 0.3]], random)
      addScrape(d, sr, random, 0.012, 0.09, 1200, 5200, 0.35)
      addRing(d, sr, 0.1, [[3300, 0.004, 0.25]], random)
      return normalize(d, 0.6)
    }
    case 'magSeat': {
      const d = out(0.24)
      addScrape(d, sr, random, 0, 0.065, 800, 4500, 0.32, 0.6)
      addRing(d, sr, 0.064, [[r(3500, 3800), 0.004, 0.75], [5200, 0.003, 0.5], [1500, 0.006, 0.4]], random)
      addThump(d, sr, 0.066, { gain: 0.75, from: 220, to: 120, decay: 0.015 })
      addBurst(d, sr, random, { at: 0.066, length: 0.04, decay: 0.008, low: 150, high: 1400, gain: 0.6 }) // palm slap
      return normalize(d, 0.8)
    }
    case 'slideGrab': {
      const d = out(0.12)
      addScrape(d, sr, random, 0, 0.07, 1500, 7000, 0.4, 0.8) // glove on the serrations
      addBurst(d, sr, random, { at: 0.02, length: 0.03, decay: 0.006, low: 180, high: 1200, gain: 0.3 })
      return normalize(d, 0.35)
    }
    case 'slideBack': {
      const d = out(0.16)
      addScrape(d, sr, random, 0, 0.06, 1200, 6000, 0.45, 1)
      addRing(d, sr, 0.06, [[r(2400, 2700), 0.006, 0.7], [4100, 0.004, 0.45]], random)
      return normalize(d, 0.6)
    }
    case 'slideHome': {
      // The spring throws the slide home: the loudest part of a reload.
      const d = out(0.24)
      addRing(d, sr, 0, [[3900, 0.003, 0.3], [6200, 0.002, 0.2]], random)
      addScrape(d, sr, random, 0.004, 0.022, 1500, 6500, 0.3)
      addRing(d, sr, 0.026, [[r(1800, 1950), 0.012, 0.7], [3150, 0.009, 0.55], [4650, 0.006, 0.4], [7400, 0.003, 0.25]], random)
      addThump(d, sr, 0.026, { gain: 0.6, from: 240, to: 130, decay: 0.014 })
      addBurst(d, sr, random, { at: 0.026, length: 0.03, decay: 0.004, low: 2000, high: 9000, gain: 0.5 })
      return normalize(d, 0.85)
    }
    case 'pumpBack': {
      // Fore-end dragged back over the magazine tube, the action unlocking,
      // the bolt hammering into the rear of the receiver.
      const d = out(0.26)
      addRing(d, sr, 0, [[r(2600, 2900), 0.004, 0.6], [4400, 0.003, 0.4]], random) // action bar unlocks
      addScrape(d, sr, random, 0.005, 0.085, 500, 3800, 0.5, 0.7)
      addRing(d, sr, 0.09, [[r(820, 900), 0.03, 0.8], [r(1650, 1800), 0.02, 0.6], [2900, 0.012, 0.45], [4800, 0.006, 0.3]], random)
      addThump(d, sr, 0.09, { gain: 0.9, from: 190, to: 90, decay: 0.022 })
      addBurst(d, sr, random, { at: 0.09, length: 0.03, decay: 0.005, low: 1200, high: 8000, gain: 0.55 })
      return normalize(d, 0.9)
    }
    case 'pumpForward': {
      // Slammed home: the bolt locks with the heaviest clack a pump gun makes.
      const d = out(0.26)
      addScrape(d, sr, random, 0, 0.07, 600, 4200, 0.45, 0.8)
      addRing(d, sr, 0.072, [[r(950, 1050), 0.028, 0.85], [r(1900, 2100), 0.018, 0.6], [3300, 0.01, 0.45], [5400, 0.005, 0.3]], random)
      addThump(d, sr, 0.072, { gain: 1, from: 210, to: 95, decay: 0.024 })
      addBurst(d, sr, random, { at: 0.072, length: 0.03, decay: 0.005, low: 1300, high: 9000, gain: 0.6 })
      return normalize(d, 0.92)
    }
    case 'shellHandle': {
      // Fingers pulling shells from a side carrier: elastic, plastic and brass.
      const d = out(0.22)
      cloth(d, sr, random, 0, 0.12, 0.3)
      addRing(d, sr, 0.1, [[r(2600, 3000), 0.01, 0.4], [r(5200, 5600), 0.005, 0.25]], random)
      addBurst(d, sr, random, { at: 0.13, length: 0.02, decay: 0.004, low: 500, high: 2500, gain: 0.35 })
      return normalize(d, 0.4)
    }
    case 'shellInsert': {
      // Thumb pushing a shell past the carrier into the tube: plastic hull,
      // the follower spring, the brass head snapping past the latch.
      const d = out(0.2)
      addScrape(d, sr, random, 0, 0.055, 500, 3000, 0.35, 0.6)
      addBurst(d, sr, random, { at: 0.05, length: 0.03, decay: 0.006, low: 300, high: 1800, gain: 0.5 })
      addRing(d, sr, 0.058, [[r(2300, 2600), 0.006, 0.6], [r(4300, 4700), 0.004, 0.4]], random)
      addRing(d, sr, 0.07, [[r(650, 750), 0.03, 0.2]], random) // spring in the tube
      return normalize(d, 0.6)
    }
    case 'hammerCock': {
      // Two detents: the sear catching, then the full-cock notch.
      const d = out(0.16)
      addRing(d, sr, 0, [[r(3000, 3300), 0.003, 0.6], [5100, 0.002, 0.4]], random)
      addRing(d, sr, r(0.045, 0.055), STEEL_SMALL, random, 0.9)
      addBurst(d, sr, random, { at: 0.05, length: 0.008, decay: 0.0012, low: 2000, high: 10000, gain: 0.5 })
      return normalize(d, 0.55)
    }
    case 'cylinderOpen': {
      // Latch pushed, crane swinging out, the cylinder freewheeling on its ratchet.
      const d = out(0.36)
      addRing(d, sr, 0, [[r(3600, 3900), 0.003, 0.6], [6000, 0.002, 0.4]], random)
      addScrape(d, sr, random, 0.02, 0.07, 1500, 6000, 0.3)
      addRing(d, sr, 0.09, [[r(1300, 1450), 0.015, 0.6], [2700, 0.01, 0.45]], random)
      for (let n = 0; n < 7; n++) addRing(d, sr, 0.12 + n * (0.018 + 0.004 * n), [[r(4800, 5400), 0.002, 1]], random, 0.3 * 0.85 ** n)
      return normalize(d, 0.6)
    }
    case 'cylinderClose': {
      const d = out(0.26)
      addScrape(d, sr, random, 0, 0.04, 1500, 6000, 0.25)
      addRing(d, sr, 0.04, [[r(1500, 1650), 0.016, 0.8], [r(2900, 3100), 0.01, 0.55], [4800, 0.005, 0.35]], random)
      addThump(d, sr, 0.04, { gain: 0.6, from: 250, to: 140, decay: 0.014 })
      addRing(d, sr, 0.075, [[r(4500, 5000), 0.003, 0.4]], random) // bolt finding a notch
      return normalize(d, 0.75)
    }
    case 'ejectorRod': {
      // The rod slapped down: six cases sliding out of their chambers together.
      const d = out(0.3)
      addThump(d, sr, 0, { gain: 0.5, from: 300, to: 160, decay: 0.012 })
      addScrape(d, sr, random, 0.005, 0.07, 1800, 7000, 0.45, 0.7)
      for (let n = 0; n < 6; n++) addRing(d, sr, 0.04 + 0.012 * random(), [[r(3200, 4200), 0.02, 0.5], [r(6200, 7600), 0.012, 0.3]], random, 0.4)
      return normalize(d, 0.6)
    }
    case 'speedLoader': {
      // Six rounds dropping into the chambers together, then the knob's twist.
      const d = out(0.3)
      addScrape(d, sr, random, 0, 0.04, 1500, 6000, 0.25)
      for (let n = 0; n < 6; n++) addRing(d, sr, 0.04 + 0.01 * random(), [[r(2800, 3600), 0.008, 0.6], [r(5500, 6500), 0.004, 0.35]], random, 0.35)
      addThump(d, sr, 0.045, { gain: 0.4, from: 280, to: 160, decay: 0.01 })
      addRing(d, sr, 0.16, [[r(2300, 2600), 0.005, 0.5], [4200, 0.003, 0.3]], random) // twist knob
      return normalize(d, 0.6)
    }
    case 'rifleMagOut': {
      // Button pressed, a long steel-lipped magazine dragged out of the well.
      const d = out(0.26)
      addRing(d, sr, 0, [[r(3300, 3600), 0.004, 0.6], [5800, 0.003, 0.4]], random)
      addScrape(d, sr, random, 0.015, 0.14, 900, 4800, 0.4, 0.9)
      addRing(d, sr, 0.15, [[r(1100, 1250), 0.012, 0.35], [2400, 0.008, 0.25]], random)
      return normalize(d, 0.6)
    }
    case 'rifleMagIn': {
      const d = out(0.3)
      addScrape(d, sr, random, 0, 0.1, 700, 4200, 0.35, 0.5)
      addRing(d, sr, 0.1, [[r(2900, 3200), 0.005, 0.75], [4800, 0.004, 0.5], [1300, 0.008, 0.4]], random)
      addThump(d, sr, 0.102, { gain: 0.85, from: 200, to: 110, decay: 0.018 })
      addBurst(d, sr, random, { at: 0.102, length: 0.04, decay: 0.008, low: 150, high: 1400, gain: 0.65 })
      return normalize(d, 0.82)
    }
    case 'chargePull': {
      // Handle drawn back against the buffer spring: a rising metal drag.
      const d = out(0.24)
      addRing(d, sr, 0, [[r(2800, 3100), 0.004, 0.45]], random)
      addScrape(d, sr, random, 0.01, 0.13, 1100, 6000, 0.45, 0.6)
      addRing(d, sr, 0.03, [[r(700, 780), 0.09, 0.12], [1450, 0.05, 0.06]], random) // spring in the tube
      addRing(d, sr, 0.145, [[r(2200, 2500), 0.006, 0.55], [3900, 0.004, 0.35]], random)
      return normalize(d, 0.6)
    }
    case 'chargeRelease': {
      // Let go: the bolt carrier slams forward and the bolt locks.
      const d = out(0.26)
      addScrape(d, sr, random, 0, 0.03, 1500, 6500, 0.3)
      addRing(d, sr, 0.03, [[r(1700, 1850), 0.012, 0.75], [3000, 0.009, 0.55], [4600, 0.006, 0.4], [7100, 0.003, 0.25]], random)
      addThump(d, sr, 0.03, { gain: 0.7, from: 230, to: 120, decay: 0.016 })
      addRing(d, sr, 0.03, [[r(760, 840), 0.07, 0.12]], random)
      addBurst(d, sr, random, { at: 0.03, length: 0.03, decay: 0.004, low: 2000, high: 9000, gain: 0.5 })
      return normalize(d, 0.85)
    }
  }
}

// ---------------------------------------------------------------------------
// Cases and magazines on the floor

export type Surface = 'tile' | 'wood' | 'soft'
export const SURFACES: readonly Surface[] = ['tile', 'wood', 'soft']

/** How a floor answers a small falling object. */
export const FLOORS: Record<Surface, { restitution: number; bright: number; knock: readonly Partial[]; bounces: number; roll: number }> = {
  // Glazed tile: lively bounces, the case keeps ringing, a gritty roll.
  tile: { restitution: 0.48, bright: 1, knock: [[2400, 0.004, 0.25]], bounces: 5, roll: 1 },
  // Old boards: duller, a hollow knock of the board itself, less bounce.
  wood: { restitution: 0.32, bright: 0.55, knock: [[230, 0.02, 0.6], [470, 0.012, 0.35]], bounces: 4, roll: 0.45 },
  // Earth, gravel or debris outside: one soft landing.
  soft: { restitution: 0.12, bright: 0.2, knock: [[160, 0.015, 0.3]], bounces: 2, roll: 0 },
}

/** Each case's own tube modes. */
export const CASINGS: Record<CasingKind, { partials: readonly Partial[]; drop: number; thud: number; length: number }> = {
  brass9: { partials: [[3900, 0.05, 0.6], [6500, 0.03, 0.45], [9200, 0.015, 0.2]], drop: 0.012, thud: 0, length: 0.5 },
  brassRevolver: { partials: [[3300, 0.045, 0.6], [5600, 0.03, 0.45], [8300, 0.015, 0.2]], drop: 0.012, thud: 0, length: 0.5 },
  brassRifle: { partials: [[2550, 0.07, 0.6], [4500, 0.045, 0.45], [7300, 0.02, 0.25]], drop: 0.014, thud: 0, length: 0.6 },
  // Plastic hull with a brass head: mostly a hollow tok, a little ring.
  hull: { partials: [[2300, 0.012, 0.3], [4100, 0.007, 0.15]], drop: 0.02, thud: 0.8, length: 0.45 },
}

/** One spent case landing on a floor, bouncing and rolling to rest. */
export function casingSound(sr: number, kind: CasingKind, surface: Surface, seed: number): Float32Array {
  const random = seeded(seed), c = CASINGS[kind], f = FLOORS[surface]
  const d = samples(sr, c.length)
  const times = bounceTimes(c.drop * (0.8 + 0.4 * random()), f.restitution, f.bounces)
  times.forEach((t, n) => {
    const at = t - times[0] + 0.002 * random(), k = f.restitution ** (n * 0.9)
    const ring = c.partials.map(([freq, decay, gain]): Partial => [freq * (1 + 0.04 * (random() - 0.5)), decay * (0.4 + 0.6 * f.bright), gain * (0.25 + 0.75 * f.bright)])
    addRing(d, sr, at, ring, random, k)
    addRing(d, sr, at, f.knock, random, k * (0.6 + c.thud))
    addBurst(d, sr, random, { at, length: 0.008, decay: 0.0012, low: 1200, high: 3000 + 7000 * f.bright, gain: 0.35 * k * (0.4 + f.bright) })
    if (c.thud) addBurst(d, sr, random, { at, length: 0.02, decay: 0.004, low: 300, high: 1600, gain: 0.6 * c.thud * k })
  })
  if (f.roll) {
    const from = times[times.length - 1] - times[0]
    addScrape(d, sr, random, from, Math.min(c.length - from, 0.12), 1500, 6500, 0.05 * f.roll, 0.6)
  }
  return normalize(d, 0.6)
}

/** A dropped magazine (pistol: short steel; rifle: long, heavier) on a floor. */
export function magazineDrop(sr: number, rifle: boolean, surface: Surface, seed: number): Float32Array {
  const random = seeded(seed), f = FLOORS[surface]
  const d = samples(sr, 0.7)
  const times = bounceTimes(0.02, f.restitution * 0.75, Math.max(2, f.bounces - 1))
  const base = rifle ? 640 : 880
  times.forEach((t, n) => {
    const at = t - times[0], k = (f.restitution * 0.75) ** n
    addThump(d, sr, at, { gain: 0.8, from: rifle ? 220 : 260, to: 110, decay: 0.012 + 0.01 * (1 - f.bright) }, k)
    addRing(d, sr, at, [[base + 80 * random(), 0.05, 0.5], [base * 1.97, 0.035, 0.4], [base * 3.35, 0.025, 0.35], [base * 5, 0.015, 0.2]], random, k * (0.3 + 0.7 * f.bright))
    addRing(d, sr, at, f.knock, random, k)
    addBurst(d, sr, random, { at, length: 0.02, decay: 0.003, low: 1500, high: 2500 + 5500 * f.bright, gain: 0.5 * k })
  })
  if (f.roll) addScrape(d, sr, random, 0.28, 0.25, 900, 4200, 0.05 * f.roll, 0.8)
  return normalize(d, 0.75)
}

// ---------------------------------------------------------------------------
// Rooms

export type RoomKind = 'tiled' | 'corridor' | 'stairwell' | 'outdoor'
export const ROOM_KINDS: readonly RoomKind[] = ['tiled', 'corridor', 'stairwell', 'outdoor']

export interface RoomShape extends HallShape {
  /** Level of the diffuse tail against the early reflections. */
  diffuse: number
  /** Cutoff the tail starts at and falls to (air, soft furnishing). */
  bright: number
  dull: number
  /** Send level, so a shot in a stairwell is louder in its tail than outside. */
  send: number
}

export const ROOMS: Record<RoomKind, RoomShape> = {
  // Washroom, ward or hydrotherapy room: hard tile all round, short and bright.
  tiled: { width: 3.6, height: 3.1, far: [4.8, 7.5], rt60: 1.15, length: 1.5, slap: 0.75, diffuse: 0.24, bright: 9500, dull: 1800, send: 1 },
  // The long plaster and tile corridor: flutter between the walls, a long run.
  corridor: { width: 4.5, height: 3.5, far: [9, 16, 24], rt60: 1.75, length: 2.3, slap: 0.55, diffuse: 0.22, bright: 8000, dull: 1100, send: 1 },
  // A tall shaft of stone and iron: late, dense, rolling.
  stairwell: { width: 3, height: 10, far: [6, 12, 19], rt60: 2.7, length: 3, slap: 0.45, diffuse: 0.3, bright: 7000, dull: 900, send: 1.15 },
  // Open air: no ceiling, a slapback off far walls and a short dull tail.
  outdoor: { width: 30, height: 80, far: [28, 55, 90], rt60: 0.75, length: 1.3, slap: 0.35, diffuse: 0.05, bright: 5000, dull: 900, send: 0.55 },
}

/** Stereo impulse response, unit energy per channel: early reflections from
 * the room's mirror images, a diffuse tail that builds after the first wall
 * answers and decays at rt60, air taking the top off as it dies. */
export function roomImpulse(sr: number, seed: number, room: RoomShape, scale = 1): [Float32Array, Float32Array] {
  const random = seeded(seed)
  const length = Math.max(0.2, room.length * scale)
  const sides: [Float32Array, Float32Array] = [samples(sr, length), samples(sr, length)]
  const decay = 6.91 / room.rt60, early = reflections(room), first = early[0]?.time ?? 0
  sides.forEach((d, channel) => {
    for (const r of early) {
      const own = r.side === 0 ? 1 : (r.side < 0) === (channel === 0) ? 1 : 0.55
      const at = Math.floor((r.time + (channel ? 0.0004 : 0) * (r.side || 1) + 0.0005 * random()) * sr)
      if (at < d.length) d[at] += r.gain * own * (random() < 0.5 ? -1 : 1)
    }
    let y = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const build = clamp01((t - first) / 0.04)
      const x = d[i] + room.diffuse * build * Math.exp(-decay * t) * (random() * 2 - 1)
      const cutoff = room.dull + (room.bright - room.dull) * Math.exp(-t / (room.rt60 * 0.2))
      y += (1 - Math.exp(-TAU * Math.min(cutoff, sr * 0.45) / sr)) * (x - y)
      d[i] = y
    }
    let energy = 0
    for (let i = 0; i < d.length; i++) energy += d[i] * d[i]
    const k = energy > 0 ? 1 / Math.sqrt(energy) : 0
    const fade = Math.min(d.length, Math.floor(0.06 * sr))
    for (let i = 0; i < d.length; i++) d[i] *= k * (i >= d.length - fade ? (d.length - i) / fade : 1)
  })
  return sides
}

// ---------------------------------------------------------------------------
// Measuring (used by the tests and the headless checks)

/** Seconds from the start to the first sample within 1 dB of the peak. */
export function attackTime(d: Float32Array, sr: number): number {
  let peak = 0
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
  const near = peak * 0.89
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) >= near) return i / sr
  return 0
}

/** RMS in windows of `window` seconds. */
export function envelope(d: Float32Array, sr: number, window = 0.005): number[] {
  const w = Math.max(1, Math.round(window * sr)), out: number[] = []
  for (let i = 0; i < d.length; i += w) {
    let e = 0, n = 0
    for (let j = i; j < Math.min(d.length, i + w); j++, n++) e += d[j] * d[j]
    out.push(Math.sqrt(e / Math.max(1, n)))
  }
  return out
}

/** Seconds until the RMS envelope stays `db` below its loudest window. */
export function decayTime(d: Float32Array, sr: number, db = 30, window = 0.005): number {
  const env = envelope(d, sr, window)
  const most = Math.max(...env), floor = most * Math.pow(10, -db / 20)
  for (let i = env.length - 1; i >= 0; i--) if (env[i] > floor) return (i + 1) * window
  return 0
}

/** Share of energy below `split` Hz, by a one-pole split. */
export function lowShare(d: Float32Array, sr: number, split: number): number {
  const a = 1 - Math.exp(-TAU * split / sr)
  let y = 0, low = 0, all = 0
  for (let i = 0; i < d.length; i++) {
    y += a * (d[i] - y)
    low += y * y
    all += d[i] * d[i]
  }
  return all > 0 ? low / all : 0
}
