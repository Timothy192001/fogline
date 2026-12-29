import { RELOAD, smooth } from '../../weaponAnim.ts'

/** The cuff projects up to 47 mm behind the wrist on the way off the
 * slide. Allow another 8 mm for the seam and motion between frames.
 * Only the free return stroke of an empty reload can be redirected. */
export function wristClearance(progress: number, empty: boolean, depth: number, near: number) {
  if (!empty || progress <= RELOAD.rack || progress >= RELOAD.regrip) return 0
  const free = smooth(RELOAD.rack, RELOAD.rack + 0.02, progress) *
    smooth(RELOAD.regrip, RELOAD.regrip - 0.05, progress)
  return free * Math.max(0, near + 0.055 - depth)
}
