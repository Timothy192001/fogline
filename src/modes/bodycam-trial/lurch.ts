// A charge that keeps nearly coming apart. A leg gives, the body drops and is
// thrown to that side, and it drives on at the player again. Metres, seconds
// and radians on the floor plane. No three import, so node can test it.
import { HALL, type Zombie } from './zombieBrain.ts'

export const LURCH = {
  first: [0.12, 0.4], // seconds into a run before a leg first gives
  every: [0.5, 1.05], // and between one and the next
  clear: 1.9, // never closer to the player than this. The last rush is clean.
  least: 2.2, // slower than this it has not got into its run yet
  keep: [0.45, 0.65], // share of its speed it holds on to
  push: [1.9, 3], // thrown sideways, m/s. The brain's knock-back drag stops it.
  room: 0.5, // of floor it needs on that side
  lasts: 0.55, // seconds from the leg giving to a clean stride
} as const

export interface Lurch {
  random: () => number
  /** Seconds of running left before the next one. */
  wait: number
  /** Seconds since the last, which side it went, 1 for its own right, and how hard, 0 to 1. */
  age: number
  side: 1 | -1
  force: number
}

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}
const between = ([low, high]: readonly [number, number], k: number) => low + (high - low) * k

export function makeLurch(random: () => number): Lurch {
  return { random, wait: between(LURCH.first, random()), age: Infinity, side: 1, force: 0 }
}

type Runner = Pick<Zombie, 'mode' | 'x' | 'z' | 'heading' | 'speed' | 'kx' | 'kz'>

/** Call after the brain has moved it. Only touches its speed and knock-back, so
 * what it decides to do is unchanged. Returns true on the step a leg gives. */
export function lurch(l: Lurch, o: Runner, distance: number, dt: number): boolean {
  if (dt <= 0) return false
  l.age += dt
  if (o.mode !== 'sprint') {
    // Each new run starts its own count.
    if (l.wait < LURCH.first[0]) l.wait = between(LURCH.first, l.random())
    return false
  }
  l.wait -= dt
  if (l.wait > 0 || distance < LURCH.clear || o.speed < LURCH.least) return false

  // Its own right, along the floor.
  const rx = -Math.cos(o.heading), rz = Math.sin(o.heading)
  const free = (side: number) => HALL.x - Math.abs(o.x + side * rx * LURCH.room)
  l.side = l.random() < 0.5 ? 1 : -1
  if (free(l.side) < 0 && free(-l.side) > free(l.side)) l.side = l.side > 0 ? -1 : 1
  const hard = l.random()
  l.force = 0.65 + 0.35 * hard
  l.age = 0
  l.wait = between(LURCH.every, l.random())
  const push = l.side * between(LURCH.push, hard)
  o.kx += rx * push
  o.kz += rz * push
  o.speed *= between(LURCH.keep, 1 - hard)
  return true
}

/** How far into it the body is, each 0 to 1. The knee goes first, the trunk
 * follows it down, and the head is last to come up. */
export function lurchPose({ age, force }: Lurch) {
  const part = (rise: number, fall: number) => force * ease(age, 0, rise) * (1 - ease(age, fall, LURCH.lasts))
  return { knee: part(0.09, 0.14), trunk: part(0.12, 0.2), head: part(0.2, 0.26) }
}
