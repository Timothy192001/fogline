// Linear scene values unless noted. Read on each draw so the look can be tuned live.
export const BODYCAM_POSTFX = {
  // Elliptical radius: zero at the optical axis, one at any corner.
  vignetteStart: 0.21,
  vignetteStrength: 0.965,
  // One channel's displacement at a corner, as a fraction of picture height.
  aberration: 0.012,
  aberrationPower: 3.2,
  // Peak amplitude in display space. Triangular noise has ~41% of this RMS.
  grain: 0.024,
  exposure: 1.04,
  // Additional response to bright practicals without raising unlit surfaces.
  highlightGain: 2.8,
  saturation: 0.56,
  // Faint sensor pedestal and tobacco/olive bias. Both fade out in highlights.
  black: [0.0023, 0.0021, 0.0012],
  midGain: [1.08, 1, 0.8],
  bloom: {
    threshold: 0.32,
    knee: 0.2,
    // Let neutral glints through more sparingly than tungsten light.
    neutral: 0.14,
    limit: 3.5,
    strength: 0.085,
    // Gaussian sigma as a fraction of picture height.
    radius: 0.028,
  },
  smear: {
    // Seconds the shutter stays open. A night exposure, whatever the frame rate.
    shutter: 1 / 48,
    // Longest streak, as a fraction of picture height. Flicks stay readable.
    limit: 0.085,
    // Metres from the lens. The pistol and sleeves ride on the same chest, so
    // everything inside the first distance stays sharp.
    held: [0.3, 0.5],
  },
}

export function lensRadius(u: number, v: number): number {
  return Math.min(1, Math.hypot(2 * u - 1, 2 * v - 1) / Math.SQRT2)
}

/** Linear light transmission, before highlight compression. */
export function vignette(radius: number, config = BODYCAM_POSTFX): number {
  const t = Math.min(1, Math.max(0, (radius - config.vignetteStart) / (1 - config.vignetteStart)))
  return 1 - config.vignetteStrength * t * t * (3 - 2 * t)
}

/** Red and blue move by this many physical pixels in opposite directions. */
export function aberrationPixels(radius: number, height: number, config = BODYCAM_POSTFX): number {
  return height * config.aberration * Math.pow(Math.min(1, Math.max(0, radius)), config.aberrationPower)
}

/** Match the blur's 2.2-texel sigma to the requested screen-space radius.
 * There's no extra detail to gain beyond the quarter-size prefilter. */
export function bloomHeight(height: number, radius = BODYCAM_POSTFX.bloom.radius): number {
  const maxHeight = Math.ceil(height / 4)
  const desired = radius > 0 ? Math.round(2.2 / radius) : maxHeight
  return Math.max(1, Math.min(maxHeight, desired))
}

/** How far the last frame's camera movement carries over one exposure. A long
 * frame moved further than the shutter saw, a short one not far enough. */
export function shutterScale(dt: number, shutter = BODYCAM_POSTFX.smear.shutter): number {
  return dt > 0 ? shutter / dt : 0
}

/** Rough streak in pixels, for something a metre away in the middle of the
 * picture. Turn in radians and travel in metres since the last frame. */
export function smearPixels(turn: number, travel: number, dt: number, height: number, fov: number): number {
  return shutterScale(dt) * (turn + travel) * height / (2 * Math.tan(fov * Math.PI / 360))
}

/** Estimate motion from the same current-to-previous view transform as
 * the shader, before projection. Rolling shutter stretches and shears the
 * axes, so neither camera matrix is necessarily a pure rotation. */
export function viewSmearPixels(m: ArrayLike<number>, dt: number, height: number, fov: number): number {
  // For a rotation the combined axis displacement divided by sqrt(2) is
  // 2 sin(angle / 2), effectively radians at the half-pixel cutoff.
  const turn = Math.SQRT1_2 * Math.hypot(
    m[0] - 1, m[1], m[2],
    m[4], m[5] - 1, m[6],
    m[8], m[9], m[10] - 1,
  )
  return smearPixels(turn, Math.hypot(m[12], m[13], m[14]), dt, height, fov)
}

/** Enough samples to hide the steps at the longest streak. Auto includes phones. */
export function smearTaps(quality: string): number {
  return quality === 'low' ? 5 : 9
}
