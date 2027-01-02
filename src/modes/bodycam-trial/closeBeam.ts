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

/** The 20 Hz probe can cross from a near jamb to open air in one sample.
 * Ease only the change in aim relative to the vest. Never hold a world
 * target while the camera turns, or delay the light's own turning motion. */
export function makeBeamFocus() {
  const frequency = 44 // critically damped, 95% of a step in about 0.11 s
  const aim: Vector = { ...REST_AIM }
  let vx = 0, vy = 0
  let previous = -Infinity

  return (target: Vector | undefined, time: number) => {
    const goal = target ?? REST_AIM
    const dt = time - previous
    previous = time
    if (dt < 0 || dt > 0.15) {
      // First draw, clock reset or a light that has been off for a while.
      aim.x = goal.x
      aim.y = goal.y
      vx = vy = 0
    } else if (dt > 0) {
      // Exact spring step with a constant target between probe samples.
      const x = aim.x - goal.x, y = aim.y - goal.y
      const bx = vx + frequency * x, by = vy + frequency * y
      const decay = Math.exp(-frequency * dt)
      aim.x = goal.x + (x + bx * dt) * decay
      aim.y = goal.y + (y + by * dt) * decay
      vx = (vx - frequency * bx * dt) * decay
      vy = (vy - frequency * by * dt) * decay
    }
    // Give the unmodified beam back to lighting once the correction is
    // imperceptible. A zero crossing at speed is not a settled spring.
    if (!target && Math.abs(aim.x - goal.x) + Math.abs(aim.y - goal.y) < 1e-4 &&
        Math.abs(vx) + Math.abs(vy) < 0.005) {
      aim.x = goal.x
      aim.y = goal.y
      vx = vy = 0
      return
    }
    return aim
  }
}
