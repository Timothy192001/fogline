export const FINGER_PAD = 0.01
export const WRIST_LIMIT = 1.2

/** Minimum angle to lift a joint out of the floor, in the vertical plane
 * through it and the pivot. All distances in metres, Y up. */
export function liftAngle(horizontal: number, vertical: number, depth: number) {
  const length = Math.hypot(horizontal, vertical)
  if (depth <= 0 || !length) return 0
  return Math.asin(Math.min(1, (vertical + depth) / length)) - Math.atan2(vertical, horizontal)
}
