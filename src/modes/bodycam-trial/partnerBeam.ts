// What the reflector of the partner's hand torch throws on a wall. Radii are
// fractions of the lit circle. No three import, so node can test it.
export const PARTNER_BEAM = {
  side: 128,
  /** Hot spot. The bulb never sits quite true in a cheap reflector. With the
   * glow it passes 1, for what the reflector gathers in from the rest. */
  core: { level: 0.75, radius: 0.27, x: 0.035, y: -0.025 },
  /** Soft glow round it. */
  corona: { level: 0.72, radius: 0.6 },
  /** The faint ring the reflector's rim leaves in the spill. */
  ring: { level: 0.03, radius: 0.72, width: 0.06 },
  /** Light straight off the bulb. The bezel cuts everything off, softly. */
  spill: { level: 0.1, from: 0.45, to: 0.98 },
  /** The light's own cone only trims the rim. The pattern does the rest. */
  penumbra: 0.1,
} as const

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (x: number) => Math.exp(-x * x)

/** Brightness at a point in the circle. 1 is the plain light's own middle. */
export function partnerSpot(x: number, y: number): number {
  const { core, corona, ring, spill } = PARTNER_BEAM
  const r = Math.hypot(x, y)
  if (r >= spill.to) return 0
  // Dents in the reflector. They vanish at the middle, where the angle flips.
  const a = Math.atan2(y, x)
  const dent = Math.min(1, r / 0.3) * (0.02 * Math.sin(5 * a + 0.8) + 0.013 * Math.sin(11 * a))
  const hot = core.level * bell(Math.hypot(x - core.x, y - core.y) / core.radius)
  const glow = corona.level * bell(r * (1 + dent) / corona.radius)
  const rim = ring.level * bell((r * (1 + dent) - ring.radius) / ring.width) * (1 + 14 * dent)
  return (hot + glow + rim + spill.level) * (1 - smooth(spill.from, spill.to, r))
}

/** One value per texel, row by row. */
export function partnerPattern(side: number = PARTNER_BEAM.side): Float32Array {
  const at = (i: number) => (i + 0.5) / side * 2 - 1
  return Float32Array.from({ length: side * side }, (_, i) => partnerSpot(at(i % side), at(Math.floor(i / side))))
}
