import { phoneEligible } from './phoneResolution.ts'

// Light that never reaches the places where two things meet: under the cornice,
// behind a radiator, between the fingers and the grip. Metres unless noted.
// No three import, so node can test it. Read on each draw, so it tunes live.
export const OCCLUSION = {
  // How far one surface darkens another.
  radius: 0.42,
  // The same as a fraction of the distance to the lens, so that the gloves get
  // creases rather than one big smudge.
  close: 0.3,
  // Widest search, as a fraction of picture height.
  widest: 0.16,
  // Ignore anything this little above the surface (the sine of its elevation).
  // Depth has steps in it, and they would come out as stripes.
  bias: 0.09,
  // A bare corner should lose nearly half its light at the join.
  strength: 4.6,
  // The darkest a crease gets.
  floor: 0.2,
  // Linear light between which it lets go. The flashlight and the muzzle flash
  // shine straight into a corner. Only the glow around them is held back.
  lit: [0.1, 0.8],
}

export type Vec = readonly [number, number, number]

/** Samples per pixel. 0 leaves the pass out: phones have no fill rate to spare. */
export function occlusionTaps(quality: string, coarsePointer: boolean): number {
  if (quality === 'low' || phoneEligible(coarsePointer, quality)) return 0
  return quality === 'high' ? 14 : 10
}

/** How far to look from something this deep in the picture. */
export function searchRadius(depth: number, config = OCCLUSION): number {
  return Math.min(config.radius, depth * config.close)
}

/** What one sample hides of a surface. `to` runs from the surface to the
 * sample. Nothing past the radius counts, or the pistol would leave a dark
 * halo on the wall behind it. Match `hides` in occlusionPass.ts. */
export function hides(to: Vec, normal: Vec, radius: number, config = OCCLUSION): number {
  const squared = Math.max(1e-8, to[0] ** 2 + to[1] ** 2 + to[2] ** 2)
  const rise = (to[0] * normal[0] + to[1] * normal[1] + to[2] * normal[2]) / Math.sqrt(squared)
  return Math.max(0, 1 - squared / radius ** 2) * Math.max(0, rise - config.bias)
}

/** Sample `i` of `taps`, spread evenly over a unit disc. `turn` and `step`
 * are 0 to 1 and differ between neighbouring pixels. */
export function spiral(i: number, taps: number, turn: number, step: number) {
  const angle = i * 2.399963 + 2 * Math.PI * turn, r = Math.sqrt((i + step) / taps)
  return { x: r * Math.cos(angle), y: r * Math.sin(angle) }
}

/** The light left, 1 for all of it, from the mean of `hides`. */
export function lightLeft(mean: number, config = OCCLUSION): number {
  return Math.max(config.floor, 1 - config.strength * mean)
}
