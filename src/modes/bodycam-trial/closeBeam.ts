export const CONVERGENCE_RANGE = 2

// Lighting's resting direction (-0.145, 0.09, -5), expressed as slopes
// per metre of forward travel in chest-camera coordinates.
export const REST_AIM = { x: -0.145 / 5, y: 0.09 / 5, z: -1 } as const

type Vector = { x: number; y: number; z: number }

/** Reproject the last sample onto the live, unit camera ray. Walking
 * changes the depth between probes, but the target follows the current
 * view. Drop stale samples when a turn moves the ray off the patch. */
export function viewedDepth(origin: Vector, forward: Vector, hit: Vector | undefined) {
  if (!hit) return
  const x = hit.x - origin.x, y = hit.y - origin.y, z = hit.z - origin.z
  const depth = x * forward.x + y * forward.y + z * forward.z
  const lateralSq = x * x + y * y + z * z - depth * depth
  if (depth > 0 && lateralSq <= 0.25 ** 2) return depth
}

/** Fraction of the offset mount to keep as the wearer backs the lamp
 * against the vest. Ease from full extension at 60 cm to just off the
 * lens at 24 cm. This leaves the stock mount at least 27 cm of throw
 * (shadow near plane plus aim fade) for surfaces from 30 cm out. */
export function wallReach(distance: number | undefined) {
  if (distance === undefined || !(distance > 0 && distance < 0.6)) return 1
  const t = Math.max(0, (distance - 0.24) / 0.36)
  return 0.05 + 0.95 * t * t * (3 - 2 * t)
}

/**
 * Aim from the offset emitter at (0, 0, -distance) in camera space.
 * Interpolate slopes so the blend is linear in displacement on the door.
 * A miss returns no correction, leaving even a lagging target untouched.
 */
export function closeBeamAim(mount: Vector, distance: number | undefined) {
  if (distance === undefined || !(distance > 0 && distance < CONVERGENCE_RANGE)) return
  const travel = distance + mount.z
  // A surface inside the lamp's shadow near plane is unusable. Fade in
  // just beyond it to avoid turning the cone sideways against a wall.
  if (!(travel > 0.12)) return
  const t = Math.min(1, (travel - 0.12) / 0.15, (CONVERGENCE_RANGE - distance) / (CONVERGENCE_RANGE - 1))
  const weight = t * t * (3 - 2 * t)
  return {
    x: REST_AIM.x + (-mount.x / travel - REST_AIM.x) * weight,
    y: REST_AIM.y + (-mount.y / travel - REST_AIM.y) * weight,
    z: -1,
  }
}
