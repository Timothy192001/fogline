import { HALL } from './asylum.ts'

// Hall-local metres. The bulb sits over the end of a 32 cm iron arm.
// Leave a little bare plaster above the 45 mm cap on the dado.
export const BRACKET = {
  reach: 0.32,
  range: 4.2,
  height: 2.13,
  bottom: HALL.dado + 0.04,
  width: 1,
  size: 128,
} as const

function smooth(low: number, high: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

/** Fraction of the bulb hidden at a point on the plaster. The backplate
 * ends 30 cm below the bulb. Its contact edge stays sharp while the stem
 * and socket further from the wall cast a much broader penumbra. */
function coverage(across: number, drop: number) {
  const d = Math.abs(across)
  const neck = (1 - smooth(0.055, 0.079, d)) * smooth(0.16, 0.21, drop)
    * (1 - smooth(0.3, 0.345, drop))
  const spread = Math.max(0, drop - 0.24)
  const radius = 0.048 + 0.22 * spread + 0.055 * smooth(0.24, 0.46, drop)
  const blur = 0.02 + 0.24 * spread
  const fan = (1 - smooth(radius - blur, radius + blur, d)) * smooth(0.195, 0.295, drop)
  const end = BRACKET.height - BRACKET.bottom
  const falloff = 1 - smooth(end - 0.21, end, drop)
  return Math.max(0.98 * neck, fan * (0.96 - 0.23 * spread) * falloff)
}

/** One linear R8 mask shared by both walls. Texture V increases downwards
 * from the bulb. Transparent border texels keep clamp-to-edge samples clear. */
export function bracketMask() {
  const { size, width, height, bottom } = BRACKET
  const pixels = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    const drop = (y + 0.5) / size * (height - bottom)
    for (let x = 0; x < size; x++) {
      const across = ((x + 0.5) / size - 0.5) * width
      pixels[y * size + x] = Math.round(255 * coverage(across, drop))
    }
  }
  return pixels
}
