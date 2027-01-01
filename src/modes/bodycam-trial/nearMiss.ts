// A round that misses a zombie's head by a hand's breadth still cracks past
// its ear. Metres, seconds and radians. No three import, so node can test it.
import { HALL } from './asylum.ts'
import type { Vec } from './zombieBrain.ts'

export const NEAR_MISS = {
  /** Radius of a head. The rest is measured from its skin. */
  head: 0.13,
  /** Full start inside the first gap, none beyond the second. */
  close: 0.1,
  reach: 0.45,
  /** Startled in a tenth of a second, over it in about half of one. */
  rate: 10,
} as const

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** What a round does as it goes by. `strength` is 0 to 1. `side` is where it
 * passed as the zombie sees it, 1 for hard by its right ear, -1 for its left. */
export interface Pass { strength: number; side: number }

/** (from, way) is the shot, a unit ray, and `limit` how far along it something
 * stopped it. `right` is the zombie's own right along the floor. */
export function passing(from: Vec, way: Vec, head: Vec, right: { x: number; z: number }, limit = Infinity, floor = 0): Pass | null {
  const to = head.map((h, i) => h - from[i])
  const along = to[0] * way[0] + to[1] * way[1] + to[2] * way[2]
  if (along <= 0 || along >= limit) return null
  const x = from[0] + way[0] * along, y = from[1] + way[1] * along, z = from[2] + way[2] * along
  // The hall is a plain box, so a round still inside it met no wall on the way.
  if (Math.abs(x) > HALL.wall || y < floor || y > floor + HALL.height) return null
  const dx = x - head[0], dz = z - head[2]
  const miss = Math.hypot(dx, y - head[1], dz)
  const t = clamp((NEAR_MISS.reach - (miss - NEAR_MISS.head)) / (NEAR_MISS.reach - NEAR_MISS.close), 0, 1)
  if (t <= 0) return null
  return { strength: t * t * (3 - 2 * t), side: clamp((dx * right.x + dz * right.z) / NEAR_MISS.head, -1, 1) }
}

/** Critically damped, kicked by each round. A second one adds to the first, so
 * rapid fire never snaps the body back upright to start again. */
export interface Startle { duck: number; duckRate: number; lean: number; leanRate: number }

export const makeStartle = (): Startle => ({ duck: 0, duckRate: 0, lean: 0, leanRate: 0 })

export function startle(s: Startle, { strength, side }: Pass) {
  const kick = Math.E * NEAR_MISS.rate * strength // peaks at `strength`
  s.duckRate += kick
  s.leanRate -= kick * side // away from it
}

export function advanceStartle(s: Startle, dt: number) {
  if (dt <= 0 || !(s.duck || s.duckRate || s.lean || s.leanRate)) return
  const w = NEAR_MISS.rate, decay = Math.exp(-w * dt)
  const settle = (at: number, rate: number) => {
    const b = rate + w * at
    return [(at + b * dt) * decay, (rate - w * b * dt) * decay]
  }
  ;[s.duck, s.duckRate] = settle(s.duck, s.duckRate)
  ;[s.lean, s.leanRate] = settle(s.lean, s.leanRate)
  if (Math.abs(s.duck) + Math.abs(s.lean) + (Math.abs(s.duckRate) + Math.abs(s.leanRate)) / w < 1e-3) Object.assign(s, makeStartle())
}

/** Bends for the skeleton. `pitch` is forward, `roll` to its right, and `arms`
 * how far the hands jump up. The neck goes further than the back. */
export function startlePose(s: Startle) {
  const duck = Math.tanh(s.duck), lean = Math.tanh(s.lean)
  return { pitch: 0.34 * duck, roll: 0.36 * lean, chin: 0.42 * duck, tilt: 0.3 * lean, arms: 0.55 * duck }
}
