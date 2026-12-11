// Which parts of the map are worth drawing (plan Step 9). The world is split into areas (fire trench,
// support line, HQ dugout, the ruin...). Open areas are drawn unless far past the fog; enclosed ones
// (dugouts, cellars) only when you're in them, in an area that sees into them, or near their door.
// Plain rules here (tested); `src/game/areas.ts` hides and shows the groups.

export interface Box { x0: number; x1: number; z0: number; z1: number }
export interface AreaDef {
  id: string
  box: Box
  /** Rooms: hidden unless you're inside, in an area listed in `seenFrom`, or within `door` m of the box. */
  enclosed?: boolean
  /** Areas from which this one can be seen. */
  seenFrom?: string[]
  /** Enclosed areas: show from this close to the box (its door). Default 6 m. */
  door?: number
}

/** Tuning (Tim: change these). Open areas further than `farCull` m from you are hidden (fog has them anyway). */
export const AREAS = { farCull: 170, door: 6 }

export function inBox(b: Box, x: number, z: number): boolean { return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 }

/** Distance from a point to a box (0 inside). */
export function boxDist(b: Box, x: number, z: number): number {
  const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1)
  return Math.hypot(dx, dz)
}

/** The area you're standing in (the smallest box that holds you: rooms win over the trench around them). */
export function areaAt(defs: AreaDef[], x: number, z: number): string | null {
  let best: AreaDef | null = null, size = Infinity
  for (const d of defs) {
    if (!inBox(d.box, x, z)) continue
    const s = (d.box.x1 - d.box.x0) * (d.box.z1 - d.box.z0)
    if (s < size) { size = s; best = d }
  }
  return best ? best.id : null
}

/** The ids of the areas to draw for someone standing at x, z. */
export function visibleAreas(defs: AreaDef[], x: number, z: number): Set<string> {
  const here = areaAt(defs, x, z)
  const out = new Set<string>()
  for (const d of defs) {
    const dist = boxDist(d.box, x, z)
    if (d.id === here) out.add(d.id)
    else if (d.enclosed) { if ((here && d.seenFrom?.includes(here)) || dist <= (d.door ?? AREAS.door)) out.add(d.id) }
    else if (dist <= AREAS.farCull) out.add(d.id)
  }
  return out
}
