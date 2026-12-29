import { DOORS, HALL } from './asylum.ts'

interface Horizontal { x: number; z: number }

/** Approximate the muzzle and chest mic as one point. The first return
 * from each wall travels twice the perpendicular distance. Project its
 * direction onto the camera's right axis, including during a turn. */
export function shotReflections(at: Horizontal, right: Horizontal, asylum: boolean) {
  function wall(distance: number, pan: number, strength = 1) {
    const path = 2 * Math.max(0, distance)
    return { delay: path / 343, gain: strength * 0.30 / (1 + 0.38 * path), pan: 0.8 * pan }
  }

  // Openings return less of the crack. Fade across the jamb so two shots
  // a step apart don't switch abruptly. The fallback corridor is closed.
  function opening(offset: number, halfWidth: number) {
    const edge = Math.min(1, Math.abs(offset) / halfWidth)
    return 0.25 + 0.75 * edge * edge
  }
  function sideWall(side: -1 | 1) {
    const door = asylum && DOORS.find(d => d.side === side && d.ajar > 0 && Math.abs(d.at - at.z) < d.width / 2)
    const strength = door ? opening(at.z - door.at, door.width / 2) : 1
    return wall(HALL.wall - side * at.x, side * right.x, strength)
  }
  return [
    sideWall(-1), sideWall(1),
    // The double doors at HALL.far span a 1.72 m opening.
    wall(at.z - HALL.far, -right.z, asylum ? opening(at.x, 0.86) : 1),
    wall(HALL.near - at.z, right.z),
  ]
}
