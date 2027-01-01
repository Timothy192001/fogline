// The walk clip hauls its left leg: that shoe clears the tiles by 2 cm, the
// right by 5. Take the lurch and the sway from the clip, so that a shambler
// slows while the bad leg drags through and lurches as it drops off it.
export const LIMP = {
  /** Metres per second swept back by a planted sole at 1x, on all three rigs. */
  sweep: 0.93,
  /** Metres from the middle of the body out to each planted sole. */
  left: 0.12,
  right: 0.37,
  /** Never quite still: the feet shuffle round while it turns on the spot. */
  least: 0.25,
  /** A run dropping into a walk is still at speed. Don't whirl the legs. */
  most: 1.6,
  /** How far the walk surges either side of its pace, as in zombieBrain.ts. */
  surge: 0.55,
  /** The body takes a moment to follow. Ask early, in fractions of a stride. */
  lead: 0.04,
} as const

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** Playback speed that holds the standing shoe still on the floor. `phase` is
 * how far through the clip it is, 0 to 1, and `turn` is radians per second to
 * its left. Turning carries the outer shoe forward and the inner one back. */
export function shambleRate(speed: number, phase: number, turn: number): number {
  const right = ease(phase, 0.58, 0.66) - ease(phase, 0.93, 1) // its weight is on that leg
  const out = (LIMP.left + LIMP.right) * right - LIMP.left
  return Math.min(LIMP.most, Math.max(LIMP.least, (speed + turn * out) / LIMP.sweep))
}

/** The limp's angle at a point in the clip, 0 to 1. Its sine is 1 at the
 * height of the lurch, on the bad leg, and -1 halfway through dragging it.
 *
 * The clip advances with distance, so it lingers in the slow half. Undo that
 * (Kepler's equation) and the limp turns evenly in time, which leaves a
 * shambler's average speed where it was. */
export function limpAt(phase: number): number {
  const along = 2 * Math.PI * (phase + LIMP.lead)
  let limp = along
  for (let i = 0; i < 6; i++) {
    limp -= (limp - LIMP.surge * Math.cos(limp) - along) / (1 + LIMP.surge * Math.sin(limp))
  }
  return limp
}
