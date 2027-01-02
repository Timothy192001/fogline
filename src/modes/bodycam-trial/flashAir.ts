// Dust and old smoke in the hall, lit for as long as a muzzle flash lasts.
// Metres, Y up. No three import, so node can test it.

export const FLASH_AIR = {
  /** Share of the flash thrown towards the lens by each metre of air. */
  density: 0.00032,
  /** The burning gas is a ball, not a point. Keeps the air beside it finite. */
  core: 0.18,
  /** From just past the hands to where the flash no longer matters. */
  near: 0.3,
  far: 14,
  /** Too dim to see below this share of the peak, so stop paying for it. */
  cutoff: 0.03,
  /** How uneven the air is, 0 to 1. */
  wisps: 0.8,
} as const

/** Slices of the view. Each covers the whole picture, but only on the two to
 * four frames that a flash lasts. Auto includes phones. */
export function airSlices(quality: string): number {
  return quality === 'low' ? 4 : quality === 'auto' ? 8 : 12
}

/** Where slice `index` starts and ends along the view, in metres. Evenly
 * spaced in ratio, because the light and the shadows crowd up close. */
export function airSlab(index: number, count: number): [from: number, to: number] {
  const { near, far } = FLASH_AIR
  const edge = (i: number) => near * (far / near) ** (i / count)
  return [edge(index), edge(index + 1)]
}

/** Light scattered back from one stretch of a view ray by a flash of 1 cd,
 * before density. `ahead` is how far along the ray the flash is abreast of it
 * and `aside` how far off the ray it is then. Exact, so the slices of a clear
 * ray add up to the same light however many there are. Same as the shader. */
export function airLight(ahead: number, aside: number, from: number, to: number): number {
  const h = Math.hypot(aside, FLASH_AIR.core)
  return (Math.atan((to - ahead) / h) - Math.atan((from - ahead) / h)) / h
}

/** Whether a flash this bright, against its peak, is worth drawing. */
export function airShows(intensity: number, peak: number): boolean {
  return peak > 0 && intensity > peak * FLASH_AIR.cutoff
}
