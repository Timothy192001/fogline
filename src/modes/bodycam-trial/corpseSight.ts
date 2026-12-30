export const CLEAR_TIME = 0.25 // seconds continuously out of view

interface Plane<T> { distanceToPoint(point: T): number }

// The standing root stays where the shot landed. Use the posed joints
// instead, with room beyond the wrists, skull and clothes. All joints must
// clear the SAME plane: a limb can cross the picture with both ends outside.
export function outsideFrame<T>(planes: readonly Plane<T>[], joints: readonly T[]): boolean {
  if (!joints.length) return false
  for (const plane of planes) {
    let clear = true
    for (const joint of joints) {
      if (plane.distanceToPoint(joint) >= -0.22) {
        clear = false
        break
      }
    }
    if (clear) return true
  }
  return false
}
