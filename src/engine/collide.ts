// Simple walk-collision for the map: a ground height function plus solid boxes.
// Pure (no Three.js) so it runs in node tests.
//
// The ground can be any shape (the trench is just very steep ground): a walker can step up at most
// STEP metres, so a 2 m trench wall blocks you but a fire step does not. Boxes are crates, sandbag
// piles, posts: you can't walk through them, but you can stand on a low one.

export const STEP = 0.62

export interface Box {
  minX: number; maxX: number
  minZ: number; maxZ: number
  /** Top of the box (world y). Bottom is assumed to be on the ground. */
  top: number
}

export interface Ladder {
  /** A climbable spot: stand within r of (x, z) facing anywhere, push forward to climb to `top`. */
  x: number; z: number; r: number
  bottom: number; top: number
  /** Where you step off at the top. */
  exitX: number; exitZ: number
}

export interface Walkable {
  ground(x: number, z: number): number
  boxes: Box[]
  ladders: Ladder[]
  /** Keep inside these limits. */
  minX: number; maxX: number; minZ: number; maxZ: number
}

/** Highest standing surface under (x, z) with a body of radius r, for feet currently at y. */
export function floorAt(w: Walkable, x: number, z: number, y: number, r = 0.25): number {
  let g = w.ground(x, z)
  for (const b of w.boxes) {
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && b.top <= y + STEP) g = Math.max(g, b.top)
  }
  return g
}

export function blocked(w: Walkable, x: number, z: number, y: number, r: number): boolean {
  if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) return true
  // check the centre and four points of the body's ring against steep ground
  const pts = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]
  for (const [ox, oz] of pts) if (w.ground(x + ox, z + oz) > y + STEP) return true
  for (const b of w.boxes) {
    if (b.top <= y + STEP) continue
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return true
  }
  return false
}

/**
 * Move a walker from (x, z) by (dx, dz) with feet at y, sliding along whatever blocks it.
 * Returns the new position.
 */
export function slide(w: Walkable, x: number, z: number, dx: number, dz: number, y: number, r = 0.3): [number, number] {
  // big steps are split so you can't tunnel through a thin wall
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.8)))
  for (let i = 0; i < n; i++) {
    const sx = dx / n, sz = dz / n
    if (!blocked(w, x + sx, z + sz, y, r)) { x += sx; z += sz; continue }
    if (!blocked(w, x + sx, z, y, r)) { x += sx; continue }
    if (!blocked(w, x, z + sz, y, r)) { z += sz; continue }
    break
  }
  return [x, z]
}

/** The ladder you are standing at, if any. */
export function ladderAt(w: Walkable, x: number, z: number, y: number): Ladder | null {
  for (const l of w.ladders) {
    if (Math.hypot(x - l.x, z - l.z) < l.r && y < l.top - 0.05 && y > l.bottom - 0.3) return l
  }
  return null
}
