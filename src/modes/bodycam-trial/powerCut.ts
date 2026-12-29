// The generator by the ward door carries the wall lamps, and it is failing.
// Seconds, metres and Hz. No three import, so node can test it.
import { bandNoise, normalize, seeded, type Random } from './audioSynth.ts'

export const POWER = {
  first: 24, // seconds of light before the first cut
  lit: [55, 85], // and between one cut and the next
  dark: [15, 22],
  fail: 1.7, // from the first cough to darkness
  start: 2.1, // from the starter to full light
  /** Where it stands, at engine height. Same as wardGenerator.ts. */
  at: [-1.94, 0.4, -1.41],
} as const

// Share of full brightness against seconds. Each way rises twice at most, to
// stay under three flashes a second.
type Keys = readonly (readonly [time: number, level: number])[]
const FAIL: Keys = [[0, 1], [0.22, 0.42], [0.55, 0.9], [0.85, 0.2], [1.15, 0.5], [POWER.fail, 0]]
const START: Keys = [[0, 0], [0.35, 0.3], [0.7, 0.08], [1.4, 1.12], [POWER.start, 1]]

export type Way = 'fail' | 'start'

export function supply(way: Way, time: number, calm = false): number {
  const keys = way === 'fail' ? FAIL : START
  const [first, last] = [keys[0], keys[keys.length - 1]]
  if (time <= 0) return first[1]
  if (time >= last[0]) return last[1]
  const ease = (from: typeof first, to: typeof first) => {
    const t = (time - from[0]) / (to[0] - from[0])
    return from[1] + (to[1] - from[1]) * t * t * (3 - 2 * t)
  }
  if (calm) return ease(first, last)
  const i = keys.findIndex(key => key[0] > time)
  return ease(keys[i - 1], keys[i])
}

/** Green and blue left in a tungsten filament run this far down, relative to
 * its red. Light goes with the 3.4th power of the voltage and temperature with
 * the 0.42nd, then Wien's law at 610, 550 and 465 nm. */
export function ember(level: number): [r: number, g: number, b: number] {
  const full = 2400, kelvin = full * Math.min(1, Math.max(0.001, level)) ** (0.42 / 3.4)
  const cooler = 14388 * (1 / kelvin - 1 / full)
  return [1, Math.exp(-0.179 * cooler), Math.exp(-0.511 * cooler)]
}

export type Change = 'failing' | 'out' | 'starting' | 'back'

/** Runs the cuts. Each change is reported once, on the step it happens. */
export function makePower(random: Random, calm = false) {
  const between = ([low, high]: readonly [number, number]) => low + (high - low) * random()
  let phase: 'on' | 'fail' | 'off' | 'start' = 'on'
  let left: number = POWER.first
  return (dt: number): { level: number; change?: Change } => {
    left -= dt
    let change: Change | undefined
    if (left <= 0) {
      if (phase === 'on') [phase, left, change] = ['fail', POWER.fail, 'failing']
      else if (phase === 'fail') [phase, left, change] = ['off', between(POWER.dark), 'out']
      else if (phase === 'off') [phase, left, change] = ['start', POWER.start, 'starting']
      else [phase, left, change] = ['on', between(POWER.lit), 'back']
    }
    const level = phase === 'on' ? 1 : phase === 'off' ? 0 : supply(phase, POWER[phase] - left, calm)
    return { level, change }
  }
}

/** A single cylinder labouring in step with the lamps, and the contactor that
 * drops out as they die or slams in as they catch. */
export function generatorSound(sr: number, seed: number, way: Way): Float32Array {
  const random = seeded(seed), length = POWER[way] + 0.5
  const d = new Float32Array(Math.ceil(sr * length))
  const exhaust = bandNoise(random, sr, 70, 900), rattle = bandNoise(random, sr, 1200, 5000)
  let turn = 0, since = 1, kick = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, load = supply(way, t)
    turn += (7 + 19 * Math.sqrt(load)) / sr // power strokes a second
    since += 1 / sr
    if (turn >= 1) {
      turn -= 1
      since = 0
      kick = random() < 0.25 * (1 - load) ? 0.15 : 0.75 + 0.5 * random() // it misses when starved
    }
    // Comes up out of the hum, and sinks back into it.
    const fade = Math.min(1, t / 0.12) * Math.min(1, (length - t) / 0.5)
    const beat = Math.exp(-since / 0.016) * Math.min(1, since / 0.0015)
    d[i] = fade * Math.min(1, 0.25 + 1.4 * load) * kick * beat *
      (0.8 * Math.sin(2 * Math.PI * 88 * since) + 2.2 * exhaust() + 0.5 * rattle())
  }
  const at = Math.floor(sr * (way === 'fail' ? POWER.fail - 0.12 : 1.05))
  for (let i = at; i < d.length; i++) {
    const t = (i - at) / sr
    d[i] += 1.1 * rattle() * Math.exp(-t / 0.004) +
      0.55 * Math.sin(2 * Math.PI * 172 * t) * Math.exp(-t / 0.035) + 0.2 * Math.sin(2 * Math.PI * 1130 * t) * Math.exp(-t / 0.05)
  }
  return normalize(d, 0.85)
}
