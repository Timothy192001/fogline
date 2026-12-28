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
  // Maximum fractional gain reduction. Never lift the blacks in a dark hall.
  autoExposure: 0.44,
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
