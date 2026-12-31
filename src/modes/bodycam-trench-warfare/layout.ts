// The first trench segment: plain numbers, no three, so node can test them.
//
// Metres. Y up, the duckboards' top is y = 0, forward is -Z at yaw 0, the enemy
// lies toward -X. Seen from above it is a classic fire trench: two fire bays in
// line with each other, and between them a traverse (a solid block of earth
// left in place so a shell or an enfilading gun can only sweep one bay) that
// the trench steps back around.
//
//          z = +4  ┌──┐  bay 1 (start, facing -Z)
//                  │  │
//          z = -6.2│  └────┐
//          z = -8  └──┐    │ passage behind the traverse
//               traverse    │
//          z = -12 ┌──┘    │
//          z = -13.8│  ┌────┘
//                  │  │  bay 2
//          z = -24 └──┘
//              x = -0.95 .. 0.95, passage to x = 2.85

export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** A stretch of trench wall at floor level. (x0, z0) → (x1, z1), `nx, nz` the
 * unit normal pointing into the trench, `kind` what it is faced with. */
export interface Wall {
  x0: number; z0: number; x1: number; z1: number
  nx: number; nz: number
  kind: 'front' | 'rear' | 'traverse' | 'end'
}

export const TRENCH = {
  /** Duckboard tops (the walkway), and the mud they sit in. */
  floor: 0,
  mud: -0.09,
  /** Natural ground level above the duckboards. */
  ground: 2.0,
  /** Top of the sandbag parapet (enemy side) and parados (rear). */
  parapet: 2.62,
  parados: 2.34,
  /** Walls are cut leaning back this far at ground level. */
  batter: 0.14,
  /** Fire step: a bank of earth along the front wall to stand on and shoot over.
   * High enough that a man standing to on it has his chest above the bags. */
  stepHeight: 1.29,
  stepDepth: 0.59,
  /** The wearer's body, for keeping the chest out of the walls (m). */
  radius: 0.28,
  /** Chest-mounted camera height above the duckboards (as Bodycam Trial). */
  chest: 1.46,
} as const

export const WALKWAY: readonly Rect[] = [
  { x0: -0.95, x1: 0.95, z0: -8, z1: 4 }, // bay 1
  { x0: 0.95, x1: 2.85, z0: -13.8, z1: -6.2 }, // passage behind the traverse
  { x0: -0.95, x1: 0.95, z0: -24, z1: -12 }, // bay 2
]

/** Raised fire steps along the front wall. Not floor: facing the parapet beside
 * one, the wearer stands up to it (infantry.ts), and goes over from there (ground.ts). */
export const STEPS: readonly Rect[] = [
  { x0: -0.95, x1: -0.95 + TRENCH.stepDepth, z0: -7.6, z1: 3.4 },
  { x0: -0.95, x1: -0.95 + TRENCH.stepDepth, z0: -23.6, z1: -12.4 },
]

/** Duckboard runs: `along` is the axis the slats are laid across. */
export const DUCKBOARDS: readonly (Rect & { along: 'x' | 'z' })[] = [
  { x0: -0.1, x1: 0.52, z0: -7.9, z1: 3.9, along: 'z' },
  { x0: 1.6, x1: 2.22, z0: -13.7, z1: -6.3, along: 'z' },
  { x0: 0.52, x1: 1.6, z0: -7.5, z1: -6.88, along: 'x' },
  { x0: 0.52, x1: 1.6, z0: -13.2, z1: -12.58, along: 'x' },
  { x0: -0.1, x1: 0.52, z0: -23.9, z1: -12.1, along: 'z' },
]

/** Every wall at floor level, walked round the outline. */
export const WALLS: readonly Wall[] = [
  { x0: -0.95, z0: 4, x1: -0.95, z1: -8, nx: 1, nz: 0, kind: 'front' },
  { x0: -0.95, z0: -8, x1: 0.95, z1: -8, nx: 0, nz: 1, kind: 'traverse' },
  { x0: 0.95, z0: -8, x1: 0.95, z1: -12, nx: 1, nz: 0, kind: 'traverse' },
  { x0: 0.95, z0: -12, x1: -0.95, z1: -12, nx: 0, nz: -1, kind: 'traverse' },
  { x0: -0.95, z0: -12, x1: -0.95, z1: -24, nx: 1, nz: 0, kind: 'front' },
  { x0: -0.95, z0: -24, x1: 0.95, z1: -24, nx: 0, nz: 1, kind: 'end' },
  { x0: 0.95, z0: -24, x1: 0.95, z1: -13.8, nx: -1, nz: 0, kind: 'rear' },
  { x0: 0.95, z0: -13.8, x1: 2.85, z1: -13.8, nx: 0, nz: 1, kind: 'rear' },
  { x0: 2.85, z0: -13.8, x1: 2.85, z1: -6.2, nx: -1, nz: 0, kind: 'rear' },
  { x0: 2.85, z0: -6.2, x1: 0.95, z1: -6.2, nx: 0, nz: -1, kind: 'rear' },
  { x0: 0.95, z0: -6.2, x1: 0.95, z1: 4, nx: -1, nz: 0, kind: 'rear' },
  { x0: 0.95, z0: 4, x1: -0.95, z1: 4, nx: 0, nz: -1, kind: 'end' },
]

/** Where the wearer stands at the start, looking down bay 1 toward the traverse. */
export const START = { x: 0.21, z: 2.6, yaw: 0 } as const

export const inside = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1

/** Open trench at floor level (fire steps count as open: the rifle can be held over them). */
export function inTrench(x: number, z: number): boolean {
  return WALKWAY.some(r => inside(r, x, z))
}

/** Somewhere the feet can be: in the trench and off the fire steps. */
export function onFloor(x: number, z: number): boolean {
  return inTrench(x, z) && !STEPS.some(r => inside(r, x, z))
}

// Eight points round the body plus its centre. The walls are straight and at
// least a body wide apart, so this never lets the chest through a corner.
const RING = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)] as const)

/** The wearer fits here without touching a wall or a fire step. */
export function fits(x: number, z: number, radius: number = TRENCH.radius): boolean {
  if (!onFloor(x, z)) return false
  return RING.every(([c, s]) => onFloor(x + c * radius, z + s * radius))
}

/** Slide along walls: the whole step if it fits, else each axis on its own. The
 * returned flags say which velocity components the walls stopped. */
export function move(x: number, z: number, toX: number, toZ: number, radius: number = TRENCH.radius) {
  if (fits(toX, toZ, radius)) return { x: toX, z: toZ, blockedX: false, blockedZ: false }
  if (fits(toX, z, radius)) return { x: toX, z, blockedX: false, blockedZ: true }
  if (fits(x, toZ, radius)) return { x, z: toZ, blockedX: true, blockedZ: false }
  return { x, z, blockedX: true, blockedZ: true }
}

/** Open trench straight ahead of (x, z) along (dx, dz), metres, up to `max`.
 * The rifle comes up to high port when this is shorter than its reach. */
export function clearance(x: number, z: number, dx: number, dz: number, max = 1.5): number {
  const length = Math.hypot(dx, dz)
  if (!(length > 0)) return max
  const ux = dx / length, uz = dz / length
  const step = 0.03
  for (let d = 0; d <= max; d += step) {
    if (!inTrench(x + ux * d, z + uz * d)) return Math.max(0, d - step)
  }
  return max
}

/** Height a spent case or a dropped clip comes to rest at. */
export function floorAt(x: number, z: number): number {
  if (STEPS.some(r => inside(r, x, z))) return TRENCH.stepHeight
  if (DUCKBOARDS.some(r => inside(r, x, z))) return TRENCH.floor
  return inTrench(x, z) ? TRENCH.mud : TRENCH.ground
}

/** The battered face of wall `i`: its two ends at floor level and at ground
 * level. The tops are mitred with the neighbouring walls (each leans back by
 * TRENCH.batter), so corners close without gaps or overlaps. */
export function wallFace(i: number, walls: readonly Wall[] = WALLS) {
  const n = walls.length
  const w = walls[i], prev = walls[(i + n - 1) % n], next = walls[(i + 1) % n]
  const b = TRENCH.batter
  return {
    bottom: [[w.x0, w.z0], [w.x1, w.z1]] as const,
    top: [
      [w.x0 - (w.nx + prev.nx) * b, w.z0 - (w.nz + prev.nz) * b],
      [w.x1 - (w.nx + next.nx) * b, w.z1 - (w.nz + next.nz) * b],
    ] as const,
    length: Math.hypot(w.x1 - w.x0, w.z1 - w.z0),
  }
}

/** The open trench at ground level: each bay widened by the batter. */
export const MOUTH: readonly Rect[] = WALKWAY.map(r => ({
  x0: r.x0 - TRENCH.batter, x1: r.x1 + TRENCH.batter, z0: r.z0 - TRENCH.batter, z1: r.z1 + TRENCH.batter,
}))

/** Rectangles of untouched ground round the trench, out to `reach` metres
 * from it: a grid on the mouth's own edges, minus the cells inside it. With
 * `west`, nothing beyond that x (the field's own ground takes over there). */
export function groundCells(reach = 40, west = -Infinity): Rect[] {
  const xs = new Set<number>(), zs = new Set<number>()
  for (const r of MOUTH) { xs.add(r.x0); xs.add(r.x1); zs.add(r.z0); zs.add(r.z1) }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
  xs.add(Math.max(west, minX - reach)); xs.add(maxX + reach); zs.add(minZ - reach); zs.add(maxZ + reach)
  for (const x of xs) if (x < west) xs.delete(x)
  const sx = [...xs].sort((a, b) => a - b), sz = [...zs].sort((a, b) => a - b)
  const cells: Rect[] = []
  for (let i = 0; i < sx.length - 1; i++) {
    for (let j = 0; j < sz.length - 1; j++) {
      const cx = (sx[i] + sx[i + 1]) / 2, cz = (sz[j] + sz[j + 1]) / 2
      if (MOUTH.some(r => inside(r, cx, cz))) continue
      cells.push({ x0: sx[i], x1: sx[i + 1], z0: sz[j], z1: sz[j + 1] })
    }
  }
  return cells
}
