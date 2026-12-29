import { litPatches, type Figure, type Vec } from './bounce.ts'

// Light on the wearer's own gloves and pistol: what the flashlight throws back
// off whatever it is pointed at. Metres, linear RGB. No three import, so node
// can test it.
export const HAND_LIGHT = {
  /** The dark of the hall itself, with the beam lost down a ward. */
  floor: 0.13,
  /** From light arriving at the hands to the viewmodel's fill. */
  gain: 15,
  /** Most it may reach: a wall or a shirt at arm's length. */
  limit: 1.6,
  /** How much of the surface's own colour comes back with it. */
  tint: 0.6,
  /** Share that has been round the ceiling and walls first, so arrives from above. */
  overhead: 0.85,
  /** The hall still glowing after a shot, at the muzzle flash's peak. */
  flash: [2.6, 1.7, 0.95],
  /** No lit patch counts as nearer than this. */
  near: 0.35,
} as const

export interface Arriving { color: Vec; /** Unit vector to where most of it comes from. */ from: Vec }

/** Light reaching `hands` from everything a beam at `lamp` lands on. Each patch
 * counts from where it is: averaging them would lose a body at arm's length
 * against the far end of the hall behind it. */
export function arriving(lamp: Vec, way: Vec, hands: Vec, figures: readonly Figure[] = []): Arriving {
  const color = [0, 0, 0], from = [0, 0, 0]
  for (const { flux, distance, normal, tint, way: ray } of litPatches(lamp, way, figures)) {
    const to = ray.map((r, i) => lamp[i] + distance * r - hands[i])
    const gap = Math.max(1e-6, Math.hypot(...to))
    const facing = Math.max(0, -to.reduce((sum, t, i) => sum + t * normal[i], 0) / gap)
    const share = flux * facing / (Math.PI * Math.max(HAND_LIGHT.near, gap) ** 2)
    const weight = share * (tint[0] + tint[1] + tint[2]) / 3
    for (let i = 0; i < 3; i++) {
      color[i] += share * tint[i]
      from[i] += weight * to[i] / gap
    }
  }
  const length = Math.hypot(...from)
  return { color: color as unknown as Vec, from: length > 1e-9 ? from.map(f => f / length) as unknown as Vec : way }
}

/** Fill for the viewmodel's shader. `power` is the flashlight's, 0 to 1. */
export function handFill({ color }: Arriving, power: number): Vec {
  const peak = Math.max(...color)
  const level = Math.min(HAND_LIGHT.limit, HAND_LIGHT.floor + HAND_LIGHT.gain * peak * Math.max(0, power))
  return color.map(c => level * (1 + HAND_LIGHT.tint * (peak > 0 ? c / peak - 1 : 0))) as unknown as Vec
}
