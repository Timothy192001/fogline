import { BODYCAM_POSTFX } from '../bodycam-trial/postfx.ts'

// Same sensor and optics as the Trial. Expose for faces under the parapet,
// reserving the top of the range for clouds, flares and muzzle flashes.
export const DAYLIGHT = {
  ...BODYCAM_POSTFX,
  reinhard: true,
  exposure: 1.9,
  saturation: 0.76,
  midGain: [1.026, 1, 0.94],
  vignetteStrength: 0.7,
  aberration: 0.008,
  grain: 0.021,
  bloom: { ...BODYCAM_POSTFX.bloom, threshold: 0.85, knee: 0.32, strength: 0.055 },
  // A faster daylight shutter keeps distant runners readable during turns.
  smear: { ...BODYCAM_POSTFX.smear, shutter: 1 / 96 },
}
