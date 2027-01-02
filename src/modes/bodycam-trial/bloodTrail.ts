// What a wounded zombie leaves on the tiles while it is still coming. Metres,
// seconds and radians. No three import, so node can test it.
import type { Vec } from './asylum.ts'
import { fall } from './spatter.ts'
import { rayCapsule, type Capsule, type Part } from './zombieBrain.ts'

type Random = () => number

export const TRAIL = {
  /** Drops a second straight after the hit, on top of the steady drip. */
  spurt: { head: 14, torso: 14, limb: 9 } as Record<Part, number>,
  /** Seconds for the spurt to fall to about a third. */
  slows: 3.5,
  drip: 2.4,
  /** Width of a stain that falls straight down, smallest and largest. */
  size: [0.05, 0.16],
  /** Wounds on one body that go on bleeding. A new one closes the oldest. */
  wounds: 3,
  /** Faster than this is a body being placed, not moving. */
  topSpeed: 6,
} as const

/** Stains kept at once, and how many of the oldest are fading out. */
export function trailBudget(quality: string) {
  return quality === 'low' ? { drops: 96, fading: 16 } : { drops: 240, fading: 32 }
}

/** The body part a round enters first, and how far along the ray. */
export function entryWound(from: Vec, way: Vec, body: readonly Capsule[]): { index: number; distance: number } | null {
  let best: { index: number; distance: number } | null = null
  body.forEach((capsule, index) => {
    const distance = rayCapsule(from, way, capsule)
    if (distance !== null && (!best || distance < best.distance)) best = { index, distance }
  })
  return best
}

/** Drops lost by `age`. A running total rather than a rate, so that the same
 * number falls at any frame rate. */
export function dropsBy(age: number, part: Part, gore: number): number {
  if (age <= 0) return 0
  return gore * (TRAIL.drip * age + TRAIL.spurt[part] * TRAIL.slows * (1 - Math.exp(-age / TRAIL.slows)))
}

export interface Drop {
  x: number
  z: number
  /** Heading of its long axis: 0 is +Z, like the characters. */
  heading: number
  width: number
  length: number
  /** Seconds until it lands. */
  delay: number
  seed: number
}

/** One drop let go at `at` by a body moving at (vx, vz). Null if it meets a wall
 * on the way down. A drop from a running body lands at a slant and draws out. */
export function letGo(at: Vec, vx: number, vz: number, floor: number, gore: number, random: Random): Drop | null {
  const v: Vec = [vx + 0.5 * (random() - 0.5), 0, vz + 0.5 * (random() - 0.5)]
  const { time, at: [x, , z], normal, way } = fall(at, v, floor)
  if (normal[1] !== 1) return null
  const [small, large] = TRAIL.size
  const width = (small + (large - small) * random() ** 2) * Math.sqrt(gore)
  return {
    x, z, heading: Math.atan2(v[0], v[2]), width,
    length: width * Math.min(2.4, 1 / Math.max(0.2, -way[1])), delay: time, seed: random(),
  }
}

export class Wound {
  private age = 0
  private shed = 0
  private last: Vec | null = null
  readonly part: Part
  private readonly random: Random

  constructor(part: Part, random: Random) {
    this.part = part
    this.random = random
  }

  /** `at` is where the wound is now. Drops are spread along the way it came,
   * so a slow frame leaves a trail and not a heap. */
  bleed(dt: number, at: Vec, floor: number, gore: number): Drop[] {
    const from = this.last ?? at
    this.last = [...at]
    if (dt <= 0) return []
    const before = this.shed
    this.shed += dropsBy(this.age + dt, this.part, gore) - dropsBy(this.age, this.part, gore)
    this.age += dt
    const vx = (at[0] - from[0]) / dt, vz = (at[2] - from[2]) / dt
    if (Math.hypot(vx, vz) > TRAIL.topSpeed) return []
    const drops: Drop[] = []
    for (let n = Math.floor(before) + 1; n <= this.shed; n++) {
      const k = (n - before) / (this.shed - before)
      const start = at.map((to, i) => from[i] + (to - from[i]) * k) as unknown as Vec
      const drop = letGo(start, vx, vz, floor, gore, this.random)
      // It left part way through the frame, so it is already on its way.
      if (drop) drops.push({ ...drop, delay: Math.max(0, drop.delay - (1 - k) * dt) })
    }
    return drops
  }
}
