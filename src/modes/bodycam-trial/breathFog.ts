// The wearer's breath in the cold of the ward. It leaves the mouth just above
// the lens and rolls out through the flashlight. Metres, seconds and radians.
// No three import, so node can test it.
import type { Gasp } from './breath.ts'
import type { Aim, Puff, Vec } from './discharge.ts'

export const FOG = {
  /** The mouth from the lens: right, up and forward. */
  mouth: [0, 0.15, 0.07],
  /** How far a breath is angled down off the line of sight. The lamp is clipped
   * below the lens, so a level breath would pass over the beam unseen. */
  droop: 0.34,
  /** Metres a second as it leaves the lips, at rest and winded. The air stops
   * it within a metre. */
  speed: [2.9, 5],
  spread: 0.3,
  /** Opacity of the thickest puff, at rest and winded. Sights stay readable. */
  density: [0.1, 0.27],
  /** Seconds a puff takes to thin away. */
  life: [1, 1.9],
  size: 0.022,
  growth: [0.2, 0.4],
  /** Share of the exhale that carries visible breath, as the foley trails off. */
  flow: 0.7,
} as const

/** Puffs in one breath, and room for the breaths that hang in the air together. */
export function fogBudget(quality: string) {
  return quality === 'low' ? { breath: 7, pool: 21 } : { breath: 14, pool: 42 }
}

export interface Exhale { age: number; seconds: number; effort: number; sent: number }

/** Only air going out shows. */
export function exhale({ way, effort, seconds }: Gasp): Exhale | null {
  return way === 'out' && seconds > 0 ? { age: 0, seconds, effort: Math.min(1, Math.max(0, effort)), sent: 0 } : null
}

/** How hard the air is coming, 0 to 1. The same swell as the sound of it. */
export const flow = (t: number) => t <= 0 || t >= 1 ? 0 : Math.min(1, t / 0.09) * (1 - t) ** 1.7

/** Strengths of the puffs that leave in this step. Evenly spaced through the
 * breath, so the count is the same at any frame rate. */
export function blow(o: Exhale, dt: number, count: number): number[] {
  o.age += Math.max(0, dt)
  const due: number[] = []
  for (; o.sent < count; o.sent++) {
    const t = FOG.flow * (o.sent + 0.5) / count
    if (t * o.seconds > o.age) break
    due.push(flow(t))
  }
  return due
}

const mix = ([low, high]: readonly [number, number], t: number) => low + (high - low) * t

/** One puff off the lips. `aim` is the lens, `walk` the wearer's own movement. */
export function breathPuff(lens: Vec, aim: Aim, walk: { x: number; z: number }, effort: number, strength: number,
  random: () => number): Puff {
  const local = (right: number, up: number, forward: number) =>
    aim.right.map((r, i) => r * right + aim.up[i] * up + aim.forward[i] * forward) as Vec
  const at = local(...FOG.mouth).map((v, i) => v + lens[i]) as Vec
  const speed = mix(FOG.speed, effort) * (0.4 + 0.6 * strength)
  const wander = () => FOG.spread * (2 * random() - 1)
  const velocity = local(speed * wander(), speed * (wander() - Math.sin(FOG.droop)), speed * Math.cos(FOG.droop))
  velocity[0] += walk.x
  velocity[2] += walk.z
  return {
    at, velocity, age: 0, life: mix(FOG.life, 0.35 * effort + 0.65 * random()), size: FOG.size,
    growth: mix(FOG.growth, 0.5 * effort + 0.5 * random()), density: mix(FOG.density, effort) * strength, seed: random(),
  }
}
