// A body camera sharpens its picture before compressing it, and overdoes it.
// Contrasty edges pick up a thin pale line on the light side and a dark one on
// the dark side. The sensor never resolved single-pixel steps in the first
// place, so soften those first, or every stair-step gets an outline of its own.
// Display values, 0 to 1. No three import, so node can test it. Read each
// frame, so it tunes live.
export const SHARPEN = {
  // How much of an edge's contrast is added back on each side of it.
  amount: 1.8,
  // Reach of the outline as a fraction of picture height, 3.7 pixels in 1080.
  radius: 0.0034,
  // How far the softening reaches, as a fraction of that.
  soft: 0.22,
  // Contrast fainter than this is sensor grain. Neither step touches it.
  core: 0.026,
  // The most an outline can add on the light side, or take from the dark side.
  // Dark lines show less, so the camera lets them go further.
  pale: 0.18,
  dark: 0.26,
  // Around this local brightness and below, the camera gives up sharpening
  // rather than dig noise out of the shadows.
  shade: [0.03, 0.16],
}

/** Eight directions, at the same distance from the middle. */
export const RING = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)] as const)

/** In screen pixels. Never less than one, or the ring falls inside the pixel. */
export function outlineRadius(height: number, config = SHARPEN): number {
  return Math.max(1, config.radius * height)
}

/** The softened picture, with the grain left in. `mean` is the average of the
 * four corners close by. Match `soften` in modules/sharpening.ts. */
export function soften(value: number, mean: number, config = SHARPEN): number {
  return mean + Math.min(config.core, Math.max(-config.core, value - mean))
}

/** What to add to a pixel, given its brightness and the average around it,
 * both without grain.
 * Match `outline` in modules/sharpening.ts. */
export function outline(luma: number, around: number, config = SHARPEN): number {
  const detail = luma - around
  const edge = Math.max(0, Math.abs(detail) - config.core) * config.amount
  const most = detail > 0 ? config.pale : config.dark
  const [low, high] = config.shade
  const t = Math.min(1, Math.max(0, (around - low) / (high - low)))
  return Math.sign(detail) * t * t * (3 - 2 * t) * most * edge / (most + edge)
}
