import { FOOTPRINT } from './asylum.ts'
import { ZOMBIE } from './zombieBrain.ts'

interface Point { x: number; z: number }
interface Target { alive: boolean; root: { visible: boolean; position: Point } }
interface Limit extends Point { speed: number }

/** Clip this step before the camera and footsteps measure it. Each living
 * body limits speed towards it, leaving sideways and retreat motion free. */
export function blockBodies(at: Point, velocity: Point, zombies: readonly Target[], dt: number) {
  if (dt <= 0 || !zombies.length) return
  const vx = velocity.x, vz = velocity.z
  const desired = Math.hypot(vx, vz)
  if (!desired) return
  const step = desired * dt
  const reach = ZOMBIE.hold + step
  const limits: Limit[] = []
  for (const { alive, root } of zombies) {
    if (!alive || !root.visible) continue
    const dx = root.position.x - at.x, dz = root.position.z - at.z
    const distance = Math.hypot(dx, dz)
    if (distance >= reach || distance < 1e-6) continue
    // The tangent at the start of the step keeps the entire path clear.
    // If already squeezed, allow escape without shoving the camera back.
    limits.push({ x: dx / distance, z: dz / distance, speed: Math.max(0, distance - ZOMBIE.hold) / dt })
  }
  const bodies = limits.length
  if (!bodies) return

  // A glancing hit can slide into a wall. Account for the wall here too,
  // so clamping the slide later can't put us back inside the attacker.
  function wall(x: number, z: number, distance: number) {
    if (distance < step) limits.push({ x, z, speed: Math.max(0, distance) / dt })
  }
  wall(1, 0, FOOTPRINT.x - at.x)
  wall(-1, 0, FOOTPRINT.x + at.x)
  wall(0, 1, FOOTPRINT.near - at.z)
  wall(0, -1, at.z - FOOTPRINT.far)

  for (let i = 0; i < limits.length; i++) {
    const { x, z, speed } = limits[i]
    if (velocity.x * x + velocity.z * z <= speed) continue
    // Nearest legal velocity lies on this boundary. Clamp its tangential
    // component to the interval still allowed by all earlier contacts.
    let slide = -vx * z + vz * x
    // A few centimetres of sway should not steer a head-on sprint
    // around the attacker. Keep glancing blows free to slide.
    if (bodies === 1 && i === 0 && Math.abs(slide) < 0.12 * desired) slide = 0
    for (let j = 0; j < i; j++) {
      const other = limits[j]
      const along = other.z * x - other.x * z
      const room = other.speed - speed * (other.x * x + other.z * z)
      if (along > 1e-9) slide = Math.min(slide, room / along)
      if (along < -1e-9) slide = Math.max(slide, room / along)
    }
    velocity.x = speed * x - slide * z
    velocity.z = speed * z + slide * x
  }
}
