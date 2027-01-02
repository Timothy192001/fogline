// Where the muzzle flash is lit from when a body is in the way. The pistol is
// held further out than a clawing zombie's chest, and a light inside a body
// shows only as an outline round a black shape. Metres. No three import, so
// node can test it.
export const CLOSE_FLASH = {
  /** The light keeps this far off a body, if there is room. */
  clear: 0.4,
  /** As far back as it goes: just in front of the wearer's own chest. */
  chest: 0.1,
  /** A body nearer than this gets no more light than it would from here, or a
   * face at arm's length burns out to a white patch. */
  full: 1.1,
  /** Never dimmed as if nearer than this, so the hall always lights up. */
  least: 0.12,
} as const

export type Vec = readonly [number, number, number]
export interface Limb { a: Vec; b: Vec; radius: number }

/** From a point to the surface of the nearest part. Negative is inside it. */
export function clearance(p: Vec, body: readonly Limb[]): number {
  let gap = Infinity
  for (const { a, b, radius } of body) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
    const uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2
    const t = uu > 1e-12 ? Math.min(1, Math.max(0, (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / uu)) : 0
    gap = Math.min(gap, Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]) - radius)
  }
  return gap
}

/** How far to draw the light back towards the wearer, and what is left of it.
 * `way` is the unit direction of aim and `reach` how far along it the light
 * now is from the lens. Straight back keeps it low, under the chin. */
export function closeFlash(at: Vec, way: Vec, reach: number, body: readonly Limb[], decay: number) {
  const { clear, chest, full, least } = CLOSE_FLASH
  const room = Math.max(0, reach - chest), steps = Math.ceil(room / 0.02)
  let back = 0, gap = -Infinity
  for (let i = 0; i <= steps && gap < clear; i++) {
    const d = steps ? room * i / steps : 0
    const here = clearance([at[0] - way[0] * d, at[1] - way[1] * d, at[2] - way[2] * d], body)
    if (here > gap) {
      gap = here
      back = d
    }
  }
  return { back, level: Math.min(1, Math.max(gap, least) / full) ** decay }
}
