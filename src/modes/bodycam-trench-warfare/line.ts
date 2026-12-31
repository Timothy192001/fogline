// The long fire trench every section of the front is built from: plain
// numbers, no three and no other imports, so the outline (layout.ts), its
// joinery (earthworks.ts) and node's tests all read the same plan.
//
// Metres, local to a section: the front wall faces -X, bays run down -Z from
// z = 4. Bay 1 and bay 2 are the jumping-off bays of the repeating assault
// (assault.ts): ladders, the rear firing shelf and the wearer's start. The
// line carries on past them as five more bays, each with a firing position
// at a gap in the parapet; some with a sap ramp up to the lip, some with a
// roofed dugout let into the rear wall.

/** Bay centres. Each bay is 12 m long, with a traverse and its rear passage between bays. */
export const BAYS = [0, -16, -32, -48, -64, -80, -96]
/** Firing positions: a gap in the parapet and timber treads up the fire step.
 * The two jumping-off bays keep the assault ladders, an unbroken parapet and
 * a clear front wall to land against when a captured trench is entered. */
export const PORTS = BAYS.slice(2)
/** Ramps cut up through the front wall to the lip. The one in bay 2, between
 * its two section posts, leads out over the top when the whistle goes. */
export const EXITS = [-18.6, -36, -68, -99]
/** Dugout doors in the rear wall, clear of the bays the assault drops into. */
export const SHELTERS = [-34.4, -51, -83]
/** Top of the sap ramps: ground level, inside the level apron round each line. */
export const RAMP_TOP = -3.45
/** Half widths: a sap ramp's cut, a dugout's door, a firing gap's treads. */
export const EXIT_HALF = 0.96
export const SHELTER_HALF = 0.92
export const PORT_HALF = 0.9

/** Small deterministic generator, so the trench is the same every visit. */
export function random(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

// ------------------------------------------------------------------ shell holes

export interface Hole { x: number; z: number; r: number; depth: number; stretch: number }

/** Non-overlapping shell holes in a box, each with a depth and an elongation. */
export function shellHoles(seed: number, x0: number, x1: number, z0: number, z1: number, tries: number): Hole[] {
  const rand = random(seed)
  const holes: Hole[] = []
  for (let i = 0; i < tries; i++) {
    const r = 1.25 + rand() * 2
    const x = x0 + r + rand() * (x1 - x0 - 2 * r), z = z0 + r + rand() * (z1 - z0 - 2 * r)
    if (holes.some(h => (h.x - x) ** 2 + (h.z - z) ** 2 < (h.r + r) ** 2)) continue
    holes.push({ x, z, r, depth: r * (0.3 + 0.16 * rand()), stretch: 0.84 + rand() * 0.34 })
  }
  return holes
}

/** A dished centre and a thrown-up, broken rim. Zero well away from every hole. */
export function holeRelief(holes: readonly Hole[], x: number, z: number) {
  const grit = 0.036 * Math.sin(4.7 * x + 1.7 * z) * Math.cos(z * 3.1 - x * 2.1)
  let y = 0
  for (const h of holes) {
    if (Math.abs(z - h.z) > 5.5 || Math.abs(x - h.x) > 5) continue
    const d = Math.hypot(x - h.x, (z - h.z) / h.stretch) / h.r * (1 + grit * 1.6)
    if (d > 1.5) continue
    y += h.depth * (0.31 * Math.max(0, 1 - ((d - 1) / 0.44) ** 2) ** 2 - Math.max(0, 1 - d * d) ** 2)
  }
  return y
}
