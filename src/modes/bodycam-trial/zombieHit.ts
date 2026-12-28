// Bodycam Trial zombies: bullet ray against a body's capsules. Pure (no three, no DOM).
import { P } from './zombieRig.ts'
import type { HitPart } from './zombieBrain.ts'

/** Capsules over the ragdoll points: [part, point a, point b, radius]. The head is a sphere-ish capsule. */
export const HIT_SHAPES: readonly [HitPart, number, number, number][] = [
  ['head', P.neck, P.headTop, 0.105],
  ['torso', P.pelvis, P.chest, 0.16],
  ['torso', P.chest, P.neck, 0.15],
  ['armL', P.shoulderL, P.elbowL, 0.055],
  ['armL', P.elbowL, P.handL, 0.05],
  ['armR', P.shoulderR, P.elbowR, 0.055],
  ['armR', P.elbowR, P.handR, 0.05],
  ['legL', P.hipL, P.kneeL, 0.08],
  ['legL', P.kneeL, P.ankleL, 0.06],
  ['legR', P.hipR, P.kneeR, 0.08],
  ['legR', P.kneeR, P.ankleR, 0.06],
]

/**
 * Distance along a ray (unit direction) to where it enters a capsule (segment a-b, radius r), or Infinity.
 * Closest approach between the ray and the segment, then the entry point of the sphere at that segment point.
 */
export function rayCapsule(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number,
): number {
  const ux = bx - ax, uy = by - ay, uz = bz - az
  const wx = ox - ax, wy = oy - ay, wz = oz - az
  const a = ux * ux + uy * uy + uz * uz
  const b = ux * dx + uy * dy + uz * dz
  const c = ux * wx + uy * wy + uz * wz
  const e = dx * wx + dy * wy + dz * wz
  const den = a - b * b // |d| = 1
  // segment parameter of closest approach, clamped
  let s = den > 1e-9 ? (c - b * e) / den : 0
  if (a < 1e-9) s = 0
  s = Math.max(0, Math.min(1, s))
  // with s fixed, the ray parameter is the projection of that segment point
  const sx = ax + ux * s, sy = ay + uy * s, sz = az + uz * s
  let t = (sx - ox) * dx + (sy - oy) * dy + (sz - oz) * dz
  if (t < 0) t = 0
  // refine s once for the clamped t (keeps ends of capsules round)
  if (a > 1e-9) {
    const px = ox + dx * t - ax, py = oy + dy * t - ay, pz = oz + dz * t - az
    s = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / a))
  }
  const cx = ax + ux * s, cy = ay + uy * s, cz = az + uz * s
  // ray vs sphere at (c, r)
  const mx = ox - cx, my = oy - cy, mz = oz - cz
  const mb = mx * dx + my * dy + mz * dz
  const mc = mx * mx + my * my + mz * mz - r * r
  if (mc <= 0) return 0 // starts inside
  const disc = mb * mb - mc
  if (disc < 0 || mb > 0) return Infinity
  return -mb - Math.sqrt(disc)
}

export interface BodyHit { part: HitPart; t: number; x: number; y: number; z: number }

/** First body part a ray hits within maxT (points: POINT_COUNT*3 world positions). */
export function hitTest(
  points: ArrayLike<number>, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT = Infinity,
): BodyHit | null {
  let best: BodyHit | null = null
  for (const [part, a, b, r] of HIT_SHAPES) {
    const t = rayCapsule(ox, oy, oz, dx, dy, dz,
      points[a * 3], points[a * 3 + 1], points[a * 3 + 2], points[b * 3], points[b * 3 + 1], points[b * 3 + 2], r)
    if (t < maxT && (!best || t < best.t)) best = { part, t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t }
  }
  return best
}

/** Quick reject: does a ray pass within `r` of a point (the body's bounding sphere)? */
export function rayNear(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number, r: number): boolean {
  const mx = cx - ox, my = cy - oy, mz = cz - oz
  const t = Math.max(0, mx * dx + my * dy + mz * dz)
  const qx = mx - dx * t, qy = my - dy * t, qz = mz - dz * t
  return qx * qx + qy * qy + qz * qz <= r * r
}
