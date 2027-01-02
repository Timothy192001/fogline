/** Shared walking bounds for the fallback corridor and the streamed asylum. */
export const FOOTPRINT = { x: 1.68, near: 4.2, far: -7.2 } as const

type Point = { x: number; z: number }

/** Hold a body inside the footprint. Returns true if a wall took some speed. */
export function confine(position: Point, velocity: Point): boolean {
  const x = Math.min(FOOTPRINT.x, Math.max(-FOOTPRINT.x, position.x))
  const z = Math.min(FOOTPRINT.near, Math.max(FOOTPRINT.far, position.z))
  const hit = x !== position.x || z !== position.z
  if (x !== position.x) velocity.x = 0
  if (z !== position.z) velocity.z = 0
  position.x = x
  position.z = z
  return hit
}

function travelTime(attempted: number, clamped: number, speed: number, dt: number) {
  if (attempted === clamped || speed === 0) return dt
  const start = attempted - speed * dt
  return Math.min(dt, Math.max(0, (clamped - start) / speed))
}

/** The host has advanced by velocity * dt. On contact, return the distance
 * actually walked before stopping or sliding. Leave free steps to the host. */
export function confineStep(position: Point, velocity: Point, dt: number) {
  const { x, z } = position
  const { x: vx, z: vz } = velocity
  if (!confine(position, velocity)) return

  // Reconstruct the start of the step on each clipped axis. Travel at
  // full speed to the first wall, then along it until the frame ends or
  // the other wall stops us in a corner.
  const tx = travelTime(x, position.x, vx, dt)
  const tz = travelTime(z, position.z, vz, dt)
  const slideSpeed = tx < tz ? Math.abs(vz) : Math.abs(vx)
  return Math.hypot(vx, vz) * Math.min(tx, tz) + slideSpeed * Math.abs(tx - tz)
}
