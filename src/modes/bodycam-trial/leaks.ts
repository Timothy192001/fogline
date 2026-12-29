// Water coming through the ward ceiling. Metres and seconds, Y up, the floor
// at y = 0. No three import, so node can test it.
import { HALL } from './asylum.ts'

/** Each one drips into standing water that the floor already has. `every` is
 * the usual gap between drops, `rate` the pitch of its plink. */
export const LEAKS = [
  { x: -0.4, z: -1.6, every: 2.1, rate: 0.92 },
  { x: -0.9, z: -5.1, every: 1.3, rate: 1.12 },
  { x: 1.6, z: 1.6, every: 3.4, rate: 0.8 },
  { x: -0.5, z: -8.9, every: 1.7, rate: 1 }, // in the wing, past the doors
] as const

export const LEAK = {
  gravity: 9.81,
  radius: 0.0035,
  /** How long the shutter is open. A falling drop smears into a streak. */
  shutter: 1 / 40,
  /** Droplets thrown up by each landing. */
  crown: 7,
  /** Strength of the ring it sends across the puddle. A footstep is 0.25. */
  ring: 0.4,
  /** Anyone this close underneath is dripped on instead of the puddle. */
  under: 0.2,
  head: 1.72,
} as const

export interface Drip { x: number; z: number; rate: number }
export type Point = [x: number, y: number, z: number]

/** Seconds a drop takes to fall this far. */
export const fallTime = (height: number) => Math.sqrt(2 * height / LEAK.gravity)

/** One wet spot: the bead gathering on the plaster and the drops below it. */
export class Leak {
  /** Seconds since each drop let go. */
  readonly drops: number[] = []
  private wait: number
  private gap: number
  private readonly every: number
  private readonly random: () => number

  constructor(every: number, random: () => number) {
    this.every = every
    this.random = random
    this.gap = every
    this.wait = every * random()
  }

  /** Heights at which drops landed this frame. `head` is the top of whoever is
   * underneath, or 0. A drop already below it carries on to the floor. */
  advance(dt: number, head = 0): number[] {
    const landed: number[] = []
    const fall = (age: number, before: number) => {
      const y = Leak.height(age), from = Leak.height(before)
      const stop = head > 0 && from >= head && y <= head ? head : y <= 0 ? 0 : -1
      if (stop < 0) return true
      landed.push(stop)
      return false
    }
    const falling = this.drops.map(age => age + dt).filter(age => fall(age, age - dt))
    this.wait -= dt
    while (this.wait <= 0) {
      const age = -this.wait
      if (fall(age, 0)) falling.push(age)
      // Steady, but never a metronome. Now and then two come close together.
      this.gap = this.every * (this.random() < 0.12 ? 0.25 : 0.88 + 0.24 * this.random())
      this.wait += this.gap
    }
    this.drops.splice(0, Infinity, ...falling)
    return landed
  }

  /** Size of the bead on the ceiling, 0 to 1. */
  get bead(): number {
    const t = Math.min(1, Math.max(0, 1 - this.wait / this.gap))
    return Math.cbrt(t) // it fills at a constant rate
  }

  static height(age: number): number {
    return HALL.height - 0.5 * LEAK.gravity * age * age
  }
}

/** The crown of droplets off a landing. The oldest give way. */
export class Crown {
  readonly drops: { at: Point; way: Point; size: number; live: boolean }[]
  private next = 0
  private readonly random: () => number

  constructor(random: () => number, size = LEAK.crown * LEAKS.length) {
    this.random = random
    this.drops = Array.from({ length: size }, () => ({ at: [0, 0, 0], way: [0, 0, 0], size: 0, live: false }))
  }

  burst(x: number, y: number, z: number) {
    const { random } = this, turn = 2 * Math.PI * random()
    for (let i = 0; i < LEAK.crown; i++) {
      const a = turn + 2 * Math.PI * (i + 0.5 * random()) / LEAK.crown
      const out = 0.25 + 0.4 * random(), up = 0.7 + 0.8 * random()
      const drop = this.drops[this.next]
      this.next = (this.next + 1) % this.drops.length
      drop.at = [x + 0.01 * Math.cos(a), y + 0.002, z + 0.01 * Math.sin(a)]
      drop.way = [out * Math.cos(a), up, out * Math.sin(a)]
      drop.size = 0.25 + 0.4 * random() // of the drop that threw it
      drop.live = true
    }
  }

  advance(dt: number) {
    for (const drop of this.drops) {
      if (!drop.live) continue
      const { at, way } = drop
      at[0] += way[0] * dt
      at[1] += way[1] * dt - 0.5 * LEAK.gravity * dt * dt
      at[2] += way[2] * dt
      way[1] -= LEAK.gravity * dt
      drop.live = at[1] > 0
    }
  }
}
