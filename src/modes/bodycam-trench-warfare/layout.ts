// The fire trench of one section: plain numbers, no three, so node can test them.
//
// Metres. Y up, the duckboards' top is y = 0, forward is -Z at yaw 0, the enemy
// lies toward -X. Seen from above it is a classic fire trench: fire bays in
// line with each other, and between each pair a traverse (a solid block of
// earth left in place so a shell or an enfilading gun can only sweep one bay)
// that the trench steps back around. The first two bays are the jumping-off
// bays of the assault; the line runs on for five more (line.ts).
//
//          z = +4  ┌──┐  bay 1 (start, facing -Z)
//                  │  │
//          z = -6.2│  └────┐
//          z = -8  └──┐    │ passage behind the traverse
//               traverse    │
//          z = -12 ┌──┘    │
//          z = -13.8│  ┌────┘
//                  │  │  bay 2, a sap ramp up to the lip at -18.6
//          z = -24 └──┘
//                   ...      bays 3 to 7 to z = -104, dugouts in the rear wall
//              x = -0.95 .. 0.95, passage to x = 2.85
import { BAYS, EXITS, EXIT_HALF, PORTS, PORT_HALF, RAMP_TOP, SHELTERS, SHELTER_HALF } from './line.ts'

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
  stepHeight: 1.29,
  stepDepth: 0.59,
  /** The wearer's body, for keeping the chest out of the walls (m). */
  radius: 0.28,
  /** Chest-mounted camera height above the duckboards (as Bodycam Trial). */
  chest: 1.46,
} as const

// One closed outline for the fire bays, rear traverses, dugouts and sap
// ramps, walked round so the revetment can mitre consecutive corners.
const floor: Rect[] = []
const steps: Rect[] = []
const treads: Rect[] = []
const boards: (Rect & { along: 'x' | 'z' })[] = []
const walls: Wall[] = []
const rear: Wall[] = []
function edge(out: Wall[], kind: Wall['kind'], x0: number, z0: number, x1: number, z1: number) {
  out.push({ kind, x0, z0, x1, z1, nx: Math.sign(z0 - z1), nz: Math.sign(x1 - x0) })
}
const STEP_X1 = -0.95 + TRENCH.stepDepth

for (const [i, centre] of BAYS.entries()) {
  const first = i === 0, last = i === BAYS.length - 1
  const z1 = centre + 4, z0 = centre - 8
  const a = first ? z1 : z1 - 1.8, b = last ? z0 : z0 + 1.8
  floor.push({ x0: -0.95, x1: 0.95, z0, z1 })
  boards.push({ x0: -0.1, x1: 0.52, z0: z0 + 0.1, z1: z1 - 0.1, along: 'z' })
  const exit = EXITS.find(z => z > z0 && z < z1)
  function bank(lo: number, hi: number) {
    edge(walls, 'front', -0.95, hi, -0.95, lo)
    steps.push({ x0: -0.95, x1: STEP_X1, z0: lo + 0.4, z1: hi - (hi === 4 ? 0.6 : 0.4) })
  }
  if (exit !== undefined) {
    const hi = exit + EXIT_HALF, lo = exit - EXIT_HALF
    bank(hi, z1)
    floor.push({ x0: RAMP_TOP, x1: -0.95, z0: lo, z1: hi })
    edge(walls, 'ramp', -0.95, hi, RAMP_TOP, hi)
    edge(walls, 'crest', RAMP_TOP, hi, RAMP_TOP, lo)
    edge(walls, 'ramp', RAMP_TOP, lo, -0.95, lo)
    bank(z0, lo)
  } else bank(z0, z1)
  const port = PORTS.find(z => z > z0 && z < z1)
  if (port !== undefined) {
    // Two treads in front of the step, solid like the step itself.
    treads.push({ x0: STEP_X1, x1: STEP_X1 + 0.26, z0: port - PORT_HALF, z1: port + PORT_HALF })
  }

  const door = SHELTERS.find(z => z > b && z < a)
  if (door === undefined) edge(rear, 'rear', 0.95, b, 0.95, a)
  else {
    const hi = door + SHELTER_HALF, lo = door - SHELTER_HALF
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
    for (const z of [z0 + 0.81, z0 - 4.89]) {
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

export const WALKWAY: readonly Rect[] = floor
/** Raised fire steps along the front wall. Too high to walk into: the wearer is lifted onto them. */
export const STEPS: readonly Rect[] = steps
/** Timber treads up the fire step at each firing gap. */
export const TREADS: readonly Rect[] = treads
/** Duckboard runs: `along` is the axis the slats are laid across. */
export const DUCKBOARDS: readonly (Rect & { along: 'x' | 'z' })[] = boards
/** Every wall at floor level, walked round the outline. */
export const WALLS: readonly Wall[] = walls

/** Where the wearer stands at the start, looking down bay 1 toward the traverse. */
export const START = { x: 0.21, z: 2.6, yaw: 0 } as const

export const inside = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1

/** Open trench at floor level (fire steps count as open: the rifle can be held over them). */
export function inTrench(x: number, z: number): boolean {
  return WALKWAY.some(r => inside(r, x, z))
}

/** Somewhere the feet can be: in the trench and off the fire steps and treads. */
export function onFloor(x: number, z: number): boolean {
  return inTrench(x, z) && !STEPS.some(r => inside(r, x, z)) && !TREADS.some(r => inside(r, x, z))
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

/** Duckboard height along a sap ramp, from the trench floor to the lip. */
export function rampHeight(x: number) {
  return TRENCH.ground * Math.min(1, Math.max(0, (x + 0.95) / (RAMP_TOP + 0.95)))
}

/** Where the boots are carried while walking the trench: the boards, or up a ramp. */
export function standingHeight(x: number, z: number) {
  return x < -0.95 && inTrench(x, z) ? rampHeight(x) : TRENCH.floor
}

/** Distance ahead to the near edge of a raised fire step (m), or `max` if the
 * look does not meet one. The steps are part of the open trench, so
 * `clearance` walks straight over them, but a hip-held rifle sits below the
 * step top and would pass through the boards. */
export function stepAhead(x: number, z: number, dx: number, dz: number, max = 1.5): number {
  const length = Math.hypot(dx, dz)
  if (!(length > 0) || STEPS.some(r => inside(r, x, z))) return max
  const ux = dx / length, uz = dz / length
  const step = 0.03
  for (let d = step; d <= max; d += step) {
    if (STEPS.some(r => inside(r, x + ux * d, z + uz * d))) return d - step
  }
  return max
}

/** Height a spent case or a dropped clip comes to rest at. */
export function floorAt(x: number, z: number): number {
  if (!inTrench(x, z)) return TRENCH.ground
  if (x < -0.95) return rampHeight(x)
  if (STEPS.some(r => inside(r, x, z))) return TRENCH.stepHeight
  if (TREADS.some(r => inside(r, x, z))) return x < STEP_X1 + 0.13 ? TRENCH.stepHeight * 2 / 3 : TRENCH.stepHeight / 3
  if (DUCKBOARDS.some(r => inside(r, x, z))) return TRENCH.floor
  return TRENCH.mud
}

/** The battered face of wall `i`: its two ends at floor level and at ground
 * level. The tops are mitred with the neighbouring walls (each leans back by
 * TRENCH.batter), so corners close without gaps or overlaps. */
export function wallFace(i: number, list: readonly Wall[] = WALLS) {
  const n = list.length
  const w = list[i], prev = list[(i + n - 1) % n], next = list[(i + 1) % n]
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
