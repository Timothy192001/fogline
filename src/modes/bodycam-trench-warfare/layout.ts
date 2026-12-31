import { EXITS, FIELD, FRONT, LIP, PORTS, SHELTERS, localX, obstructed, terrain } from './battlefield.ts'

export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** A stretch of trench wall at floor level. (x0, z0) → (x1, z1), `nx, nz` the
 * unit normal pointing into the trench, `kind` what it is faced with. */
export interface Wall {
  x0: number; z0: number; x1: number; z1: number
  nx: number; nz: number
  kind: 'front' | 'rear' | 'traverse' | 'end' | 'shelter' | 'ramp' | 'crest'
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
  /** Fire step: a bank of earth along the front wall to stand on and shoot over. */
  stepHeight: 0.46,
  stepDepth: 0.45,
  /** The wearer's body, for keeping the chest out of the walls (m). */
  radius: 0.28,
  /** Chest-mounted camera height above the duckboards (as Bodycam Trial). */
  chest: 1.46,
} as const

// Build a single closed outline for the fire bays, rear traverses, dugouts
// and assault ramps. Mirror it at draw time for the other side of the field.
const floor: Rect[] = []
const steps: Rect[] = []
const boards: (Rect & { along: 'x' | 'z' })[] = []
const walls: Wall[] = []
const rear: Wall[] = []
function edge(out: Wall[], kind: Wall['kind'], x0: number, z0: number, x1: number, z1: number) {
  out.push({ kind, x0, z0, x1, z1, nx: Math.sign(z0 - z1), nz: Math.sign(x1 - x0) })
}

for (const [i, centre] of PORTS.entries()) {
  const first = i === 0, last = i === PORTS.length - 1
  const z1 = centre + 4, z0 = centre - 8
  const a = first ? z1 : z1 - 1.8, b = last ? z0 : z0 + 1.8
  floor.push({ x0: -0.95, x1: 0.95, z0, z1 })
  boards.push({ x0: -0.1, x1: 0.52, z0: z0 + 0.1, z1: z1 - 0.1, along: 'z' })
  const exit = EXITS.find(z => z > z0 && z < z1)
  function bank(lo: number, hi: number) {
    edge(walls, 'front', -0.95, hi, -0.95, lo)
    steps.push({ x0: -0.95, x1: -0.95 + TRENCH.stepDepth, z0: lo + 0.25, z1: hi - 0.25 })
  }
  if (exit !== undefined) {
    const hi = exit + 0.96, lo = exit - 0.96
    bank(hi, z1)
    floor.push({ x0: LIP, x1: -0.95, z0: lo, z1: hi })
    edge(walls, 'ramp', -0.95, hi, LIP, hi)
    edge(walls, 'crest', LIP, hi, LIP, lo)
    edge(walls, 'ramp', LIP, lo, -0.95, lo)
    bank(z0, lo)
  } else bank(z0, z1)

  const door = SHELTERS.find(z => z > b && z < a)
  if (door === undefined) edge(rear, 'rear', 0.95, b, 0.95, a)
  else {
    const hi = door + 0.92, lo = door - 0.92
    floor.push({ x0: 0.95, x1: 4.8, z0: lo, z1: hi })
    boards.push({ x0: 0.52, x1: 4.7, z0: door - 0.31, z1: door + 0.31, along: 'x' })
    edge(rear, 'rear', 0.95, hi, 0.95, a)
    edge(rear, 'shelter', 4.8, hi, 0.95, hi)
    edge(rear, 'shelter', 4.8, lo, 4.8, hi)
    edge(rear, 'shelter', 0.95, lo, 4.8, lo)
    edge(rear, 'rear', 0.95, b, 0.95, lo)
  }

  if (last) edge(walls, 'end', -0.95, z0, 0.95, z0)
  else {
    floor.push({ x0: 0.95, x1: 2.85, z0: z0 - 5.8, z1: b })
    boards.push({ x0: 1.6, x1: 2.22, z0: z0 - 5.7, z1: b - 0.1, along: 'z' })
    for (const z of [z0 + 0.9, z0 - 4.9]) {
      boards.push({ x0: 0.52, x1: 1.6, z0: z - 0.31, z1: z + 0.31, along: 'x' })
    }
    edge(walls, 'traverse', -0.95, z0, 0.95, z0)
    edge(walls, 'traverse', 0.95, z0, 0.95, z0 - 4)
    edge(walls, 'traverse', 0.95, z0 - 4, -0.95, z0 - 4)
    edge(rear, 'rear', 2.85, b, 0.95, b)
    edge(rear, 'rear', 2.85, z0 - 5.8, 2.85, b)
    edge(rear, 'rear', 0.95, z0 - 5.8, 2.85, z0 - 5.8)
  }
}
walls.push(...rear.reverse())
edge(walls, 'end', 0.95, 4, -0.95, 4)
export const WALLS: readonly Wall[] = walls
export const WALKWAY: readonly Rect[] = floor
export const STEPS: readonly Rect[] = steps
export const DUCKBOARDS: readonly (Rect & { along: 'x' | 'z' })[] = boards

export const START = { x: 0.21, z: 2.6, yaw: 0 } as const
export const inside = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1

export function inTrench(x: number, z: number): boolean {
  const u = localX(x)
  return u >= LIP && WALKWAY.some(r => inside(r, u, z))
}

export function atPort(x: number, z: number) {
  return localX(x) < -0.32 && localX(x) >= -0.95 && PORTS.some(p => Math.abs(p - z) < 0.92)
}

export function onFloor(x: number, z: number): boolean {
  if (inside(FIELD, x, z)) return true
  const u = localX(x)
  return inTrench(x, z) && (atPort(x, z) || !STEPS.some(r => inside(r, u, z)))
}

// Eight points round the body plus its centre. The walls are straight and at
// least a body wide apart, so this never lets the chest through a corner.
const RING = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)] as const)

/** The wearer fits here without touching a wall or a fire step. */
export function fits(x: number, z: number, radius: number = TRENCH.radius): boolean {
  if (inside(FIELD, x, z) && obstructed(x, z, radius)) return false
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
    if (!inTrench(x + ux * d, z + uz * d) && !inside(FIELD, x + ux * d, z + uz * d)) return Math.max(0, d - step)
  }
  return max
}

export function rampHeight(u: number) {
  return TRENCH.ground * Math.min(1, Math.max(0, (u + 0.95) / (LIP + 0.95)))
}

/** Vertical support for the harness. Step up onto a raised firing platform
 * only at a break in the parapet. The ordinary duckboard lane stays level. */
export function standingHeight(x: number, z: number) {
  const u = localX(x)
  if (u <= LIP) return terrain(x, z)
  if (u < -0.95) return rampHeight(u)
  if (atPort(x, z)) return Math.min(1.04, (-u - 0.32) * 3.4)
  return 0
}

export function floorAt(x: number, z: number): number {
  const u = localX(x)
  if (!inTrench(x, z)) return terrain(x, z)
  if (u < -0.95) return rampHeight(u)
  if (STEPS.some(r => inside(r, u, z))) return atPort(x, z) ? 1.04 : TRENCH.stepHeight
  if (DUCKBOARDS.some(r => inside(r, u, z))) return TRENCH.floor
  return TRENCH.mud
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
export const MOUTH: readonly Rect[] = [...WALKWAY, ...WALKWAY.map(r => ({ ...r, x0: FRONT - r.x1, x1: FRONT - r.x0 }))].map(r => ({
  x0: r.x0 - TRENCH.batter, x1: r.x1 + TRENCH.batter, z0: r.z0 - TRENCH.batter, z1: r.z1 + TRENCH.batter,
}))

/** Rectangles of untouched ground round the trench, out to `reach` metres
 * from it: a grid on the mouth's own edges, minus the cells inside it. */
export function groundCells(reach = 40): Rect[] {
  const xs = new Set<number>(), zs = new Set<number>()
  for (const r of MOUTH) { xs.add(r.x0); xs.add(r.x1); zs.add(r.z0); zs.add(r.z1) }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
  xs.add(minX - reach); xs.add(maxX + reach); zs.add(minZ - reach); zs.add(maxZ + reach)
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
