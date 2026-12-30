interface Horizontal { x: number; z: number }

/** Shoulder yaw in radians from the moment about the posed spine. Use the Y
 * component of (hit - pivot) × shot so the struck side follows the round.
 * Keep the shot's original horizontal components for steep shots. */
export function flinchYaw(pivot: Horizontal, hit: Horizontal, shot: Horizontal): number {
  const moment = (hit.z - pivot.z) * shot.x - (hit.x - pivot.x) * shot.z
  return 0.65 * Math.max(-1, Math.min(1, moment * 9))
}
