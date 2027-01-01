import { HALL } from './asylum.ts'

interface Point { x: number; y: number; z: number }

/** Mirror the muzzle through each plane. The dry crack is already at
 * the chest mic, so only the extra travel time belongs in the delay. */
export function verticalReflections(at: Point, right: Point, muzzle: Point) {
  const dx = muzzle.x - at.x, dz = muzzle.z - at.z
  const direct = Math.hypot(dx, muzzle.y - at.y, dz)
  function bounce(height: number, strength: number) {
    const dy = 2 * height - muzzle.y - at.y
    const path = Math.hypot(dx, dy, dz)
    return {
      delay: Math.max(0, path - direct) / 343,
      gain: strength / (1 + 0.38 * path),
      pan: 0.8 * (dx * right.x + dy * right.y + dz * right.z) / (path || 1),
    }
  }
  return [bounce(0, 0.19), bounce(HALL.height, 0.12)]
}
