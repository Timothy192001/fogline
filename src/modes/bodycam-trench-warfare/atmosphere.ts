// Weather and light over the trench: wind, rain, drifting smoke, the flares'
// flight and the shells' jolt. Plain numbers, no three and no page, so node
// tests them; modules/rain.ts, smoke.ts, flares.ts and shellfall.ts draw them.
import type { Flare } from './battle.ts'

export type Tier = 'low' | 'medium' | 'high'

/** 'auto' settles on medium here: the phone tier checks happen in the host. */
export function tier(quality: string): Tier {
  return quality === 'low' ? 'low' : quality === 'high' ? 'high' : 'medium'
}

/** How much each tier can afford. Phones get thinner rain and fewer puffs, and
 * the flares light without casting shadows. */
export const BUDGET: Record<Tier, {
  drops: number; splashes: number; puffs: number; ripples: boolean; flareShadow: boolean; clods: number
}> = {
  low: { drops: 650, splashes: 24, puffs: 22, ripples: false, flareShadow: false, clods: 24 },
  medium: { drops: 1500, splashes: 56, puffs: 44, ripples: true, flareShadow: false, clods: 48 },
  high: { drops: 2800, splashes: 96, puffs: 72, ripples: true, flareShadow: true, clods: 80 },
}

// ------------------------------------------------------------------ wind and rain

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

/** Slow, aperiodic: a sum of sines at unrelated rates. */
function wander(t: number, seed: number) {
  return 0.5 * Math.sin(t * 0.13 + seed) + 0.3 * Math.sin(t * 0.37 + seed * 2.1) + 0.2 * Math.sin(t * 0.91 + seed * 3.7)
}

/** The wind out over the open ground (m/s), blowing from the enemy side
 * toward ours and a little along the line, gusting. `gust` is 0..1. */
export function wind(time: number) {
  const gust = smooth(0.5 + 0.9 * wander(time, 1.3))
  const speed = 2.2 + 3.4 * gust
  const angle = 0.35 + 0.3 * wander(time * 0.5, 4.1)
  return { x: Math.cos(angle) * speed, z: Math.sin(angle) * speed, gust }
}

/** How hard it is raining, 0..1: never quite stops, sometimes sheets down. */
export function rainfall(time: number) {
  return 0.55 + 0.45 * smooth(0.5 + 0.8 * wander(time * 0.21, 7.7))
}

export const RAIN = {
  /** Terminal speed of a mid-sized drop (m/s). */
  fall: 8.6,
  /** The box of rain kept round the camera (m). */
  box: [10, 8, 10] as [number, number, number],
  /** How much of the wind the drops carry. Sheltered down in the trench. */
  carry: 0.55,
  /** The streak a drop leaves in one bodycam exposure (s). A little longer
   * than the shutter, so thin streaks still read on a phone. */
  streak: 1 / 30,
}

/** Where a drop with fixed offset `seed` (0..1) is along one axis after
 * moving `travel` metres, kept in the `size` box round `centre`. The same sum
 * the rain shader does on the card. */
export function wrap(seed: number, travel: number, centre: number, size: number) {
  const lo = centre - size / 2
  const v = seed * size + travel - lo
  return lo + (((v % size) + size) % size)
}

// ------------------------------------------------------------------ underfoot

export type Surface = 'boards' | 'mud' | 'puddle'

export interface Pool { x: number; z: number; r: number }

/** What the next footfall lands in: standing water beats the boards beats the mud. */
export function footing(x: number, z: number, boards: (x: number, z: number) => boolean, pools: readonly Pool[]): Surface {
  if (pools.some(p => Math.hypot(x - p.x, z - p.z) < p.r)) return 'puddle'
  return boards(x, z) ? 'boards' : 'mud'
}

// ------------------------------------------------------------------ smoke

/** A puff's life: it swells fast then slowly, thickens, and thins away. */
export function puff(age: number, life: number) {
  if (!(life > 0) || age < 0 || age >= life) return { grow: 0, alpha: 0 }
  const t = age / life
  return {
    grow: 0.35 + 0.65 * (1 - Math.exp(-t * 4)),
    alpha: smooth(t / 0.12) * (1 - smooth((t - 0.45) / 0.55)),
  }
}

// ------------------------------------------------------------------ flares

export interface FlarePoint {
  x: number; y: number; z: number
  /** 0 before it lights, ~1 burning, flickering, 0 once it is out. */
  light: number
  phase: 'climb' | 'burn' | 'out'
}

const ease = (t: number) => 1 - (1 - t) * (1 - t)

/** Where a flare is `age` seconds after it was fired and how bright it burns.
 * It climbs on a slowing arc, lights at the top, then sinks and drifts,
 * swinging under its parachute, and gutters out at the end. */
export function flareAt(f: Flare, age: number): FlarePoint {
  if (age < 0) return { x: f.x, y: 0, z: f.z, light: 0, phase: 'climb' }
  if (age < f.climb) {
    const t = age / f.climb
    return {
      x: f.x + (f.apexX - f.x) * t, y: 2 + (f.apex - 2) * ease(t), z: f.z + (f.apexZ - f.z) * t,
      light: 0.12 * t, phase: 'climb',
    }
  }
  const b = age - f.climb
  if (b >= f.burn) return { x: f.apexX, y: 0, z: f.apexZ, light: 0, phase: 'out' }
  const swingX = 1.6 * Math.sin(b * 1.9 + f.swing) * Math.min(1, b / 1.5)
  const swingZ = 0.9 * Math.sin(b * 1.3 + f.swing * 1.7)
  const ignite = smooth(b / 0.35)
  const gutter = 1 - smooth((b - (f.burn - 1.6)) / 1.6)
  // Magnesium sputters: a fast flutter, and now and then a deeper dip.
  const flicker = 0.9 + 0.06 * Math.sin(b * 53 + f.swing) + 0.04 * Math.sin(b * 31.7) - 0.12 * Math.max(0, Math.sin(b * 3.3 + f.swing * 2)) ** 12
  return {
    x: f.apexX + f.driftX * b + swingX,
    y: Math.max(3, f.apex - f.sink * b),
    z: f.apexZ + f.driftZ * b + swingZ,
    light: ignite * gutter * flicker,
    phase: 'burn',
  }
}

/** The flare's colour in linear light (before its intensity). */
export function flareColour(tint: Flare['tint']): [number, number, number] {
  return tint === 'red' ? [1, 0.25, 0.12] : tint === 'green' ? [0.35, 1, 0.42] : [1, 0.93, 0.8]
}

// ------------------------------------------------------------------ shells

/** How hard a shell `distance` metres away shakes the chest and the mic.
 * `shake` in radians of camera kick, `muffle` 0..1 of the mic's deafening,
 * `ring` whether the ears (and the capsule) ring after, `earth` the clods
 * that come down in the trench. */
export function concussion(distance: number, strength = 1) {
  const d = Math.max(1, Number.isFinite(distance) ? distance : 1e3)
  const s = Math.min(1, Math.max(0, strength))
  const k = s * Math.min(1, (28 / d) ** 1.6)
  return {
    shake: 0.065 * k,
    muffle: Math.min(0.85, 1.2 * k),
    ring: k > 0.45,
    earth: d < 50 ? Math.round(s * 30 * (1 - smooth((d - 20) / 30))) : 0,
    /** Seconds until the deafness lifts. */
    recover: 0.8 + 2.6 * k,
  }
}

/** A kick that rings out: a damped wobble at a body's frequency. Returns the
 * displacement for each of three axes after `age` seconds. */
export function jolt(age: number, amount: number, seed: number): [number, number, number] {
  if (!(age >= 0) || age > 2.5 || !(amount > 0)) return [0, 0, 0]
  const decay = Math.exp(-age * 5.5)
  const onset = smooth(age / 0.015)
  return [
    amount * onset * decay * Math.sin(age * 31 + seed),
    amount * 0.7 * onset * decay * Math.sin(age * 23 + seed * 1.9),
    amount * 0.55 * onset * decay * Math.sin(age * 37 + seed * 2.7),
  ]
}
