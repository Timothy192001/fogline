// Phones held upright or sideways.
// Upright, the screen is tall and narrow, so a normal camera would only show a thin slice of the
// trench. fitFov widens the view just enough that the sides aren't cut off, without a fisheye look.

/** Narrowest side view kept when the screen is taller than wide (as if the screen were this wide). */
const KEEP_ASPECT = 0.9
/** Never open the camera wider than this (degrees, top to bottom). */
const MAX_FOV = 98

/** The camera's top-to-bottom field of view for this screen shape. `fov` is the sideways value. */
export function fitFov(fov: number, aspect: number): number {
  if (!(aspect > 0) || aspect >= KEEP_ASPECT) return fov
  const half = (fov * Math.PI) / 360
  const tall = (2 * Math.atan((Math.tan(half) * KEEP_ASPECT) / aspect) * 180) / Math.PI
  return Math.min(Math.max(fov, tall), Math.max(fov, MAX_FOV))
}

/** True when the phone is held upright (screen taller than wide). */
export function isUpright(): boolean {
  return innerHeight > innerWidth
}
