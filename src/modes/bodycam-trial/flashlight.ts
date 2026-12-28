// Metres and radians. The projected light and airborne scatter share the same cone.
export const FLASHLIGHT = {
  angle: 0.46, range: 18, focus: 6, intensity: 35, color: 0xd3e6ff,
  nearMist: 0.32, farMist: 11, haze: 0.045,
} as const

/** Relative irradiance across the reflector, in units of outer beam radius. */
export function beamProfile(r: number): number {
  if (r >= 1) return 0
  const feather = Math.max(0, (r - 0.7) / 0.3)
  const core = 0.76 * Math.exp(-16 * r * r)
  const spill = 0.24 * Math.exp(-1.6 * r * r)
  return (core + spill) * (1 - feather * feather * (3 - 2 * feather))
}

/** Log spacing concentrates samples near the emitter where parallax changes
 * fastest. Keep integrated opacity constant across quality presets. */
export function mistSlices(low: boolean) {
  const { nearMist, farMist, angle, haze } = FLASHLIGHT
  const count = low ? 6 : 16
  const layers = Array.from({ length: count }, (_, i) => {
    const depth = nearMist * (farMist / nearMist) ** ((i + 0.5) / count)
    return { depth, radius: depth * Math.tan(angle) }
  })
  return { layers, opacity: haze / count }
}
