// Plaster shaken off the ceiling by a gunshot. Metres and seconds, Y up. The
// shader in modules/ceilingDust.ts follows the same fall. No three import, so
// node can test it.
import { HALL } from './asylum.ts'

export const DUST = {
  /** Loosened by each shot. */
  sifts: 2,
  /** Ahead of the shooter, where the flashlight will catch it. */
  near: 1.5,
  far: 5.2,
  /** Longest crack it runs out of, and its distance from the walls. */
  crack: 0.75,
  inset: 0.45,
  life: 5.5,
  /** Grains go on trickling out for this long, most of them at once. */
  trickle: 1.3,
  /** Terminal speeds, from powder to grit. */
  slow: 0.55,
  fast: 3.4,
  gravity: 9.81,
} as const

export interface Sift {
  x: number
  z: number
  /** The crack's half length along each axis. */
  dx: number
  dz: number
  strength: number
  age: number
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** A crack in the ceiling ahead of the shooter. (fx, fz) is the unit way they
 * face along the floor. Facing a wall brings it back over the hall. */
export function loosen(from: { x: number; z: number; fx: number; fz: number }, random: () => number): Sift {
  const ahead = DUST.near + (DUST.far - DUST.near) * random(), aside = 1.4 * (random() - 0.5)
  const angle = Math.PI * random(), half = DUST.crack * (0.4 + 0.6 * random()) / 2
  const dx = half * Math.cos(angle), dz = half * Math.sin(angle)
  const x = HALL.wall - DUST.inset - Math.abs(dx), z = DUST.inset + Math.abs(dz)
  return {
    x: clamp(from.x + from.fx * ahead - from.fz * aside, -x, x),
    z: clamp(from.z + from.fz * ahead + from.fx * aside, HALL.far + z, HALL.near - z),
    dx, dz, strength: 0.6 + 0.4 * random(), age: 0,
  }
}

/** A fixed set of places on the ceiling. While they are all still shedding,
 * more shots bring down nothing new, so nothing in the air ever vanishes. */
export class Ceiling {
  readonly slots: (Sift | null)[]

  constructor(count: number) {
    this.slots = Array.from({ length: count }, () => null)
  }

  shake(from: Parameters<typeof loosen>[0], random: () => number) {
    for (let i = 0; i < DUST.sifts; i++) {
      const free = this.slots.indexOf(null)
      if (free < 0) return
      this.slots[free] = loosen(from, random)
    }
  }

  advance(dt: number) {
    this.slots.forEach((s, i) => { if (s && (s.age += dt) >= DUST.life) this.slots[i] = null })
  }
}

/** How far a grain has dropped, from rest, against linear drag. */
export function fallen(time: number, terminal: number): number {
  if (time <= 0) return 0
  const lag = terminal / DUST.gravity
  return terminal * (time + lag * Math.expm1(-time / lag))
}

/** Seconds after the shot that a grain lets go. `chance` is 0 to 1. */
export const release = (chance: number) => DUST.trickle * chance ** 2.5

/** Mostly powder. `chance` is 0 to 1. */
export const terminal = (chance: number) => DUST.slow + (DUST.fast - DUST.slow) * chance ** 2

export function dustBudget(quality: string) {
  // Auto includes phones. One draw for all the grains, another for the veils.
  return quality === 'low' ? { slots: 4, grains: 110, veils: 4 } : { slots: 8, grains: 280, veils: 7 }
}
