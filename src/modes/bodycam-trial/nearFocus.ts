// A body camera has no focus motor. Its lens is set once so that a room is
// sharp, and whatever is right in front of it is not. Radii are fractions of
// the picture height, distances are metres. No three import, so node can test it.
export const FOCUS = {
  /** Everything from here to the end of the hall is sharp. */
  sharp: 0.45,
  /** Radius gained for each dioptre (1 / metres) nearer than that. */
  softness: 0.0012,
  /** Widest radius, for a sleeve or a hand right up against the glass. */
  limit: 0.013,
}

/** Radius of the disc that a point spreads into. The lift pass in
 * `nearFocusPass.ts` does the same sum. */
export function blurRadius(metres: number, focus = FOCUS): number {
  if (!(metres > 0)) return focus.limit
  return Math.min(focus.limit, focus.softness * Math.max(0, 1 / metres - 1 / focus.sharp))
}

/** Samples for each blurred pixel, at half size. Auto includes phones, and Low
 * keeps the plain picture. */
export function focusTaps(quality: string): number {
  return quality === 'low' ? 0 : quality === 'auto' ? 16 : 24
}

/** An even spiral over the unit disc, as x, y pairs. Its radius grows by equal
 * steps, so a small disc still catches several samples near its centre. */
export function focusSpiral(taps: number): [x: number, y: number][] {
  return Array.from({ length: taps }, (_, i) => {
    const r = (i + 0.5) / taps, angle = i * Math.PI * (3 - Math.sqrt(5))
    return [r * Math.cos(angle), r * Math.sin(angle)]
  })
}

/** How much of a pixel something `radius` out of focus covers, if it fills the
 * picture. Mirrors the weights in the gather pass: 1 at any radius. */
export function gatherWeight(radius: number, taps: number, limit = FOCUS.limit): number {
  const r = radius / limit
  return focusSpiral(taps).reduce((sum, [x, y]) => {
    const d = Math.hypot(x, y)
    return d <= r ? sum + 2 * d / (taps * r * r) : sum
  }, 0)
}
