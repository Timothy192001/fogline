import { DOORS, HALL } from './asylum.ts'
import { muzzleReach } from './lighting.ts'

interface Point { x: number; y?: number; z: number }

/** Mirror the muzzle across each wall. The line from the chest mic to
 * that image gives both the return direction and where it met the wall.
 * Without a posed weapon the source stays at the mic. */
export function shotReflections(at: Point, right: Point, asylum: boolean, muzzle: Point = at) {
  const reach = muzzleReach(at, muzzle)
  const dx = (muzzle.x - at.x) * reach
  const dy = ((muzzle.y ?? 0) - (at.y ?? 0)) * reach
  const dz = (muzzle.z - at.z) * reach
  const direct = Math.hypot(dx, dy, dz)

  function wall(x: number, z: number, strength = 1) {
    const path = Math.hypot(x, dy, z)
    const pan = (x * right.x + dy * (right.y ?? 0) + z * right.z) / (path || 1)
    // The dry report already represents arrival at the mic.
    const delay = Math.max(0, path - direct) / 343
    return { delay, gain: strength * 0.30 / (1 + 0.38 * path), pan: 0.8 * pan }
  }

  // Openings return less of the crack. Fade across the jamb so two shots
  // a step apart don't switch abruptly. The fallback corridor is closed.
  function opening(offset: number, halfWidth: number) {
    const edge = Math.min(1, Math.abs(offset) / halfWidth)
    return 0.25 + 0.75 * edge * edge
  }
  function sideWall(side: -1 | 1) {
    const distance = side * HALL.wall - at.x
    const x = 2 * distance - dx
    const z = at.z + dz * distance / (x || 1)
    const door = asylum && DOORS.find(d => d.side === side && d.ajar > 0 && Math.abs(d.at - z) < d.width / 2)
    return wall(x, dz, door ? opening(z - door.at, door.width / 2) : 1)
  }
  // The double doors at HALL.far span a 1.72 m opening.
  const far = HALL.far - at.z
  const z = 2 * far - dz
  return [
    sideWall(-1), sideWall(1),
    wall(dx, z, asylum ? opening(at.x + dx * far / (z || 1), 0.86) : 1),
    wall(dx, 2 * (HALL.near - at.z) - dz),
  ]
}
