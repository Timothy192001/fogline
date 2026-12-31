// Weather and light over the trench: wind, rain, drifting smoke, the flares'
// flight and the shells' jolt. Plain numbers, no three and no page, so node
// tests them; modules/rain.ts, smoke.ts, flares.ts and shellfall.ts draw them.
//
// It is broad overcast daylight (modules/trench.ts) and stays that way: the
// weather and the battle only ever add to the picture. Nothing here dims the
// sky, the fog or the scene lights, and there is no dusk or night.
import type { Flare } from './battle.ts'

export type Tier = 'low' | 'medium' | 'high'

/** 'auto' settles on medium, or on low for a touch screen (the same phone
 * check the trench module makes for its own detail). */
export function tier(quality: string, coarse = false): Tier {
  if (quality === 'low' || (quality === 'auto' && coarse)) return 'low'
  return quality === 'high' ? 'high' : 'medium'
}

/** How much each tier can afford. Phones get thinner rain, fewer puffs and
 * clods and no rings on the water. */
export const BUDGET: Record<Tier, {
  drops: number; splashes: number; puffs: number; ripples: boolean; clods: number
}> = {
  low: { drops: 600, splashes: 20, puffs: 22, ripples: false, clods: 24 },
  medium: { drops: 1300, splashes: 48, puffs: 40, ripples: true, clods: 48 },
  high: { drops: 2400, splashes: 80, puffs: 64, ripples: true, clods: 80 },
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

/** How hard it is raining, 0..1: a fine drizzle out of the low cloud that
 * thickens to a steady fall now and then. Light enough that the overcast
 * stays bright and the far line stays readable. */
export const RAINFALL = { min: 0.2, max: 0.75 }
export function rainfall(time: number) {
  return RAINFALL.min + (RAINFALL.max - RAINFALL.min) * smooth(0.5 + 0.8 * wander(time * 0.21, 7.7))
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

/** Standing water from world-space puddle quads: the trench's puddles are
 * merged four corners at a time (one plane each), so every run of four
 * vertices is one pool. A pool is the quad's centre and most of its
 * half-diagonal, since the water mask fades well inside the card. */
export function poolsFromQuads(positions: ArrayLike<number>, into: Pool[] = []): Pool[] {
  for (let i = 0; i + 11 < positions.length; i += 12) {
    let x = 0, z = 0
    for (let k = 0; k < 4; k++) { x += positions[i + k * 3]; z += positions[i + k * 3 + 2] }
    x /= 4
    z /= 4
    let r = 0
    for (let k = 0; k < 4; k++) r = Math.max(r, Math.hypot(positions[i + k * 3] - x, positions[i + k * 3 + 2] - z))
    if (Number.isFinite(r) && r > 0.05) into.push({ x, z, r: r * 0.6 })
  }
  return into
}

/** What the next footfall lands in: standing water beats the boards beats the mud. */
export function footing(x: number, z: number, boards: (x: number, z: number) => boolean, pools: readonly Pool[]): Surface {
  if (pools.some(p => Math.hypot(x - p.x, z - p.z) < p.r)) return 'puddle'
  return boards(x, z) ? 'boards' : 'mud'
}

// ------------------------------------------------------------------ daylight on the air

/** A sky light as the particle shaders see it: linear colour and intensity. */
export interface SkyLight {
  kind: 'hemisphere' | 'directional'
  color: [number, number, number]
  /** Hemisphere lights only: the bounce from the ground. */
  ground?: [number, number, number]
  intensity: number
}

/** The daylight a mote of rain, smoke or dust receives from the overcast,
 * as radiance off a white Lambert surface (so it matches the lit trench
 * under the same lights). Smoke and drops are lit from every side, so the
 * cloud deck counts mostly from above, the ground bounce from below, and the
 * brightest patch of cloud (the directional) about half the time. */
export function skyAmbient(lights: readonly SkyLight[]): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0]
  for (const l of lights) {
    if (!(l.intensity > 0)) continue
    for (let c = 0; c < 3; c++) {
      out[c] += l.kind === 'hemisphere'
        ? l.intensity * (0.68 * l.color[c] + 0.32 * (l.ground ?? l.color)[c])
        : l.intensity * 0.5 * l.color[c]
    }
  }
  for (let c = 0; c < 3; c++) out[c] /= Math.PI
  return out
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
    shake: 0.045 * k,
    muffle: Math.min(0.85, 1.2 * k),
    ring: k > 0.7,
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
