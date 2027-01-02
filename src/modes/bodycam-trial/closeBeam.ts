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

const CLOSEST = 0.54

/** Meter an animated joint in camera space. A body at the edge of the
 * sight line contributes less as it leaves the picture centre. Only the
 * range changes, never the point in the picture we converge on. */
export function bodyRange(point: Vector, radius: number): number {
  const depth = -point.z
  if (depth <= 0.24 || depth >= CONVERGENCE_RANGE) return CONVERGENCE_RANGE
  const edge = Math.hypot(point.x, point.y) / radius
  const t = Math.max(0, Math.min(1, 1.6 - edge, (depth - 0.24) / 0.16))
  // Stop short of swinging the lamp sideways as a face leans over it.
  const near = Math.max(CLOSEST, depth)
  return CONVERGENCE_RANGE + (near - CONVERGENCE_RANGE) * t * t * (3 - 2 * t)
}

/** Ease the angle as a body crosses the beam. At the offset mount, the
 * aiming slopes are proportional to inverse distance from the emitter. */
export function followRange(previous: number, target: number, dt: number, mountZ: number): number {
  if (previous === target || dt <= 0) return previous
  if (CLOSEST + mountZ <= 0) return CONVERGENCE_RANGE
  const blend = 1 - Math.exp(-dt / 0.08)
  const slope = (1 - blend) / (previous + mountZ) + blend / (target + mountZ)
  const next = 1 / slope - mountZ
  return Math.abs(target - next) < 0.001 ? target : next
}

/** Draw the lamp in toward the vest at grappling distance. Keeping part
 * of the offset preserves the shadows without swinging up at the ceiling.
 * A nearer door keeps the original mount and its own convergence. */
export function lampTuck(range: number, wall: number | undefined) {
  const lead = wall === undefined ? 1 : (wall - range) / 0.25
  const t = Math.max(0, Math.min(1, lead, (1.2 - range) / (1.2 - CLOSEST)))
  return 0.45 * t * t * (3 - 2 * t)
}
