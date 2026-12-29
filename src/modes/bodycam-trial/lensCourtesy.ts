// Where a trained partner keeps their light when a target stands between them
// and the wearer: on the target, but dipped under the chest camera. Metres and
// radians, Y up. No three import, so node can test it.
export const COURTESY = {
  /** The beam's axis stays this far off the lens. Its cone is 0.31 across half,
   * and light scatters into a lens from well outside that. */
  clear: 0.5,
  /** Never dips further than this, so the target keeps the edge of the beam. */
  dip: 0.44,
} as const

export interface Offset { x: number; y: number; z: number }

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0 when the light is behind the wearer, where it only lights their way, to 1
 * when it is in front. `ahead` is the cosine between the way the lens looks and
 * the way from the lens to the light. */
export const facingLens = (ahead: number) => smooth(0.1, 0.6, ahead)

/** Height to aim at in place of `aim.y`, at the same distance and bearing. Both
 * offsets are from the light. Returns `aim.y` if the lens is already clear. */
export function underLens(aim: Offset, lens: Offset, weight: number): number {
  const reach = Math.hypot(aim.x, aim.z), away = Math.hypot(lens.x, lens.z)
  if (weight <= 0 || reach < 1e-3 || away < 1e-3) return aim.y
  const pitch = Math.atan2(aim.y, reach)
  const across = (aim.x * lens.x + aim.z * lens.z) / (reach * away)
  // Along this bearing, the cosine of the angle to the lens is a cosine curve
  // in pitch: `peak` high at `nearest`. Find where it falls to the clearance.
  const range = Math.hypot(away, lens.y)
  const flat = away * across / range, high = lens.y / range
  const peak = Math.hypot(flat, high), limit = Math.cos(COURTESY.clear)
  if (peak <= limit) return aim.y
  const nearest = Math.atan2(high, flat), spread = Math.acos(limit / peak)
  if (Math.abs(pitch - nearest) >= spread) return aim.y
  const dip = Math.min(COURTESY.dip, pitch - (nearest - spread)) * weight
  return reach * Math.tan(Math.max(-1.4, pitch - dip))
}
