import { HALL } from './asylum.ts'
import type { pistolPose } from './pistolMotion.ts'

// Start folding the elbows before the extended muzzle reaches the wall.
export const REACH = 0.96

/** Both halls share this clear volume inside the ribs, lamps and door leaves.
 * A segment entirely inside it can skip the triangle query. */
export function inAisle(p: { x: number; y: number; z: number }): boolean {
  return Math.abs(p.x) < HALL.wall - 0.5 && p.z > HALL.far + 0.4 && p.z < HALL.near - 0.4
    && p.y > 0.1 && p.y < HALL.height - 1
}

export function tuckTarget(distance: number): number {
  const t = Math.max(0, Math.min(1, (REACH - distance) / (REACH - 0.46)))
  return t * t * (3 - 2 * t)
}

/** Close quickly on approach, then extend more slowly past a door jamb. */
export function easeTuck(current: number, target: number, dt: number): number {
  const value = target + (current - target) * Math.exp(-(target > current ? 23 : 10) * dt)
  return Math.abs(value - target) < 0.0001 ? target : value
}

/** Work in the pistol's millimetres before the model attaches both cuffs.
 * The reload already brings the grip in. Keep its magazine path clear. */
export function tuckPistol(held: ReturnType<typeof pistolPose>, amount: number, lift: number, reduced: boolean) {
  const t = amount * (1 - lift) * (reduced ? 0.35 : 1)
  if (!t) return held
  return {
    x: held.x * (1 - 0.24 * t),
    y: held.y * (1 - 0.20 * t),
    z: held.z + 105 * t,
    pitch: held.pitch - 0.09 * t,
    yaw: held.yaw + 0.16 * t,
    roll: held.roll - 0.31 * t,
  }
}
