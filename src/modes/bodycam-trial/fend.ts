// With a zombie in arm's reach the support hand leaves the pistol and braces
// against its collarbone, and the wearer shoots one-handed. Only the picture
// changes: reach, damage and timing belong to zombieBrain.ts and the host.
// Metres, seconds and radians in camera space (right, up, back).
// No three import, so node can test it.
export const FEND = {
  /** It starts inside this distance and lets go beyond the second. */
  near: 0.98,
  far: 1.2,
  /** Cosine off the way the wearer faces, to start and to let go. */
  front: 0.7,
  lost: 0.35,
  /** How fast the arm goes out, comes back, and drops everything for a reload. */
  out: 13,
  back: 8,
  drop: 24,
  /** From the collarbone toward the lens, the depth of flesh and shirt until it
   * has been measured, the most it can be, and how fast the hand follows it. */
  skin: 0.1,
  deepest: 0.36,
  settle: 20,
  /** The glove's outline from the middle of the palm. */
  half: 0.05,
  heel: 0.06,
  fingers: 0.11,
  /** The hand stays this far from the lens, and no further than the arm goes. */
  close: 0.27,
  reach: 0.56,
  /** It stays on its own side of the pistol, and in the picture. */
  side: [-0.27, -0.075],
  height: [-0.2, 0.08],
  /** Fingers fall this far forward of upright, and lean this far outward. */
  tip: 0.45,
  lean: 0.3,
  curl: 0.28,
  thumb: 0.05,
  elbow: [-0.33, -0.33, -0.03],
  /** The arm shakes with the strain. */
  strain: 0.0022,
} as const

export interface Threat { distance: number; facing: number }

/** Which zombie the hand is on, or -1. It stays with the one it has. */
export function pickThreat(threats: readonly Threat[], held: number): number {
  const kept = threats[held]
  if (kept && kept.distance < FEND.far && kept.facing > FEND.lost) return held
  let best = -1
  threats.forEach(({ distance, facing }, i) => {
    if (distance >= FEND.near || facing <= FEND.front) return
    if (best < 0 || distance < threats[best].distance) best = i
  })
  return best
}

/** How far the hand has gone over, 0 on the pistol to 1 on the zombie. */
export function easeFend(amount: number, on: boolean, reloading: boolean, dt: number): number {
  const rate = on ? FEND.out : reloading ? FEND.drop : FEND.back
  const next = (on ? 1 : 0) + (amount - (on ? 1 : 0)) * Math.exp(-rate * Math.max(0, dt))
  return !on && next < 0.002 ? 0 : next
}

const clamp = (v: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, v))

/** Where on the picture's plane the palm goes for a collarbone at (x, y). */
export function palmSpot(x: number, y: number): [number, number] {
  return [clamp(x, FEND.side), clamp(y, FEND.height)]
}

/** How far the body bulges toward the lens in front of the collarbone, under
 * a hand at (px, py). `points` is xyz triples, `z` the collarbone's depth. */
export function bulge(points: ArrayLike<number>, px: number, py: number, z: number): number {
  let front = -Infinity
  for (let i = 0; i < points.length; i += 3) {
    if (Math.abs(points[i] - px) > FEND.half || points[i + 1] < py - FEND.heel || points[i + 1] > py + FEND.fingers) continue
    front = Math.max(front, points[i + 2])
  }
  return front === -Infinity ? FEND.skin : clamp(front - z, [0, FEND.deepest])
}

/** Depth of the palm. Never through the lens, nor on an arm longer than the wearer's. */
export function palmDepth(px: number, py: number, front: number): number {
  const across = px * px + py * py
  const nearest = Math.sqrt(Math.max(0.04, FEND.close ** 2 - across)), furthest = Math.sqrt(FEND.reach ** 2 - across)
  return -clamp(-front, [nearest, furthest])
}
