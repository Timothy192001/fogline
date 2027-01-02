// Leaning out from the hips to see round a door frame or past a body. The lens
// is strapped to the chest, so it slides out, sinks a little and tilts with it.
// Metres, seconds and radians. No three import, so node can test it.
import { FOOTPRINT } from './asylum.ts'

export const LEAN = {
  reach: 0.35, // weight onto one foot, then the chest swinging out over it
  drop: 0.05,
  roll: 0.27,
  run: 2.6, // m/s. Nobody leans at a run, and a walk is 1.85.
} as const

/** How far the lens may go. A shoulder beside it still clears the walls, the
 * pillars and the stone figure. */
export const BOUNDS = { x: FOOTPRINT.x + 0.04, near: FOOTPRINT.near + LEAN.reach, far: FOOTPRINT.far - LEAN.reach } as const

interface Point { x: number; z: number }

/** Clear floor from a point inside the bounds, along the unit way (x, z). */
export function roomBeside(p: Point, x: number, z: number): number {
  const along = (at: number, way: number, low: number, high: number) =>
    Math.abs(way) < 1e-6 ? Infinity : ((way > 0 ? high : low) - at) / way
  return Math.max(0, Math.min(along(p.x, x, -BOUNDS.x, BOUNDS.x), along(p.z, z, BOUNDS.far, BOUNDS.near)))
}

/** Exact solution of x'' + 2zw x' + w²(x - target) = 0 for z < 1, so a lean
 * takes the same path at any frame rate. */
function spring(w: number, z: number) {
  const damped = w * Math.sqrt(1 - z * z)
  let x = 0, v = 0
  return (target: number, dt: number) => {
    if (dt <= 0) return x
    const from = x - target, b = (v + z * w * from) / damped
    const decay = Math.exp(-z * w * dt), c = Math.cos(damped * dt), s = Math.sin(damped * dt)
    x = target + decay * (from * c + b * s)
    v = decay * (v * c - (z * w * v + w * w * from) / damped * s)
    if (Math.abs(x - target) < 1e-5 && Math.abs(v) < 1e-4) { x = target; v = 0 }
    return x
  }
}

/** World offsets along the floor, height, and a tilt that is positive to the left. */
export interface LeanPose { x: number; z: number; up: number; roll: number }

export function makeLean() {
  // The hips commit first. The camera swings after them and settles once.
  const hips = spring(10.5, 0.92), chest = spring(12, 0.66)
  /** `want` is 1 for right, -1 for left, 0 upright. */
  return (want: number, position: Point, yaw: number, dt: number, reducedMotion: boolean): LeanPose => {
    const x = Math.cos(yaw), z = -Math.sin(yaw) // the wearer's right
    const target = want && want * Math.min(1, roomBeside(position, want * x, want * z) / LEAN.reach)
    const out = hips(target, dt), tilt = chest(target, dt)
    // Turning with a wall alongside slides the lens down it. Shortening the lean
    // instead would snap the view in as the shoulder came round.
    const inside = (at: number, by: number, low: number, high: number) => Math.min(high, Math.max(low, at + by)) - at
    return {
      x: out && inside(position.x, out * LEAN.reach * x, -BOUNDS.x, BOUNDS.x),
      z: out && inside(position.z, out * LEAN.reach * z, BOUNDS.far, BOUNDS.near),
      up: -LEAN.drop * Math.min(1, out * out),
      roll: -LEAN.roll * tilt * (reducedMotion ? 0.16 : 1),
    }
  }
}
