// A small camera in the dark averages frames together to hide its noise, so
// whatever moves through the shadows leaves a faint copy behind. Picture values
// are display values, 0 to 1. No three import, so node can test it. Read each
// frame, so it tunes live.
export const TRAIL = {
  settle: 0.16, // seconds for a trail to fade, to 1/e
  most: 0.09, // brightest a trail gets, so it never hides what comes next
  // The averaging is only worth it in the dark: all of it below `dark`, none above `lit`.
  dark: 0.08,
  lit: 0.3,
  shrink: 4, // screen pixels to one of memory. Grain averages out, so it stays crisp.
}

type RGB = readonly [number, number, number]

/** Share of a trail left after `dt` seconds. */
export const keep = (dt: number, config = TRAIL) => Math.exp(-Math.max(0, dt) / config.settle)

export const memorySize = (width: number, height: number, config = TRAIL) => ({
  width: Math.max(1, Math.ceil(width / config.shrink)), height: Math.max(1, Math.ceil(height / config.shrink)),
})

/** What the camera remembers, given the new frame and its last memory. The
 * limit is a hard one: a soft one would bite once a frame, and trails would
 * be shorter on fast screens. Match `remember` in modules/nightTrail.ts. */
export function remember(now: RGB, before: RGB, kept: number, config = TRAIL): RGB {
  const luma = 0.2126 * now[0] + 0.7152 * now[1] + 0.0722 * now[2]
  const t = Math.min(1, Math.max(0, (luma - config.dark) / (config.lit - config.dark)))
  const hold = kept * (1 - t * t * (3 - 2 * t))
  const trail = now.map((c, i) => hold * (before[i] - c))
  const size = Math.max(...trail.map(Math.abs))
  const scale = size > config.most ? config.most / size : 1
  return [now[0] + trail[0] * scale, now[1] + trail[1] * scale, now[2] + trail[2] * scale]
}
