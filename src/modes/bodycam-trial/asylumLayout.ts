import { BED, FOOTPRINT, HALL, THRESHOLD } from './asylum.ts'

// Reception uses local Z with its south edge at +4. Only the batches
// and the foot solver translate between this plan and world metres.
export const receptionZ = THRESHOLD - 4

// Metres, Y up. The ward is north (-Z) of reception. The stairwell is
// outside the east wall, so only the gallery and hall overlap in plan.
export const galleryY = 3.8
export const stair = { x: 3, right: 5.4, bottom: -1, top: -7.6, steps: 22 }
export const bodyRadius = 0.34

export function asylumRandom(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

export type Rect = { x0: number, x1: number, z0: number, z1: number }
function rect(x0: number, x1: number, z0: number, z1: number): Rect {
  return { x0, x1, z0, z1 }
}
export const parquet = rect(-5, 3, -12, 4)
export const ward = rect(-1.6, 1.6, -23, -12)
export const balcony = [
  rect(-5, 3, -12, -9.6), rect(1, 3, -9.6, 2), rect(-5, 3, 2, 4),
]
export const landings = [
  rect(3, 5.4, -9.8, stair.top), rect(3, 5.4, stair.bottom, 1.4),
]

export type Wall = Rect & { y: number, tile: boolean }
export const walls: Wall[] = []
function wall(x0: number, x1: number, z0: number, z1: number, y = 0, tile = false) {
  walls.push({ ...rect(x0, x1, z0, z1), y, tile })
}

for (const y of [0, galleryY]) {
  wall(-5, -5, -12, 4, y)
  wall(3, 3, -12, -9.8, y, true)
  wall(3, 3, stair.top, stair.bottom, y, true)
  wall(3, 3, 1.4, 4, y, true)
  // Sealed above the foot of the stairs and below the top landing.
  if (y) wall(3, 3, stair.bottom, 1.4, y)
  else wall(3, 3, -9.8, stair.top)
  wall(5.4, 5.4, -9.8, 1.4, y, true)
  for (const z of [-9.8, 1.4]) wall(3, 5.4, z, z, y)
  for (const z of [-12, 4]) {
    if (y) wall(-5, 3, z, z, y)
    else {
      // The corridor already supplies the middle wall and lintel.
      const half = z === 4 ? HALL.wall : 1.6
      wall(-5, -half, z, z)
      wall(half, 3, z, z)
    }
  }
}
for (const x of [-1.6, 1.6]) {
  wall(x, x, -23, -12, 0, true)
}
wall(-1.6, 1.6, -23, -23, 0, true)

export const rails = [
  rect(-5, 1, -9.6, -9.6), rect(1, 1, -9.6, 2), rect(-5, 1, 2, 2),
]
export const counter = [rect(-2.65, -1.85, -8, -1), rect(-4, -2.65, -1.8, -1)]
export const cabinets = [rect(-5, -4.2, -7.6, -4.6), rect(-5, -4.2, 0, 1.8)]
export const benches = [rect(2.29, 3, -6.9, -5)]
export const pillars = [-9.6, -5.8, -1.9, 2].map(z => rect(0.86, 1.14, z - 0.14, z + 0.14))
export const gates = [-12, -17.2].flatMap(z => [
  rect(-1.6, -0.95, z, z), rect(0.95, 1.6, z, z),
])

// Allow for the raised joinery, the handrails and the depth of the
// arched door or window frames. These bounds are shared at both levels.
function portal(z: number) {
  return [-1, 1].flatMap(side => [
    rect(side < 0 ? -HALL.wall : 0.78, side < 0 ? -0.78 : HALL.wall, z - 0.15, z + 0.1),
    rect(side < 0 ? -0.95 : 0.74, side < 0 ? -0.74 : 0.95, z - 0.92, z),
  ])
}
const wing = [...portal(HALL.far), ...portal(HALL.end), rect(BED.x - 1.05, BED.x + 0.03, BED.z - 1, BED.z + 1)]
// Include the ends of both banisters on each landing as well as the run.
const banisters = [
  rect(stair.x, stair.x + 0.26, stair.top, stair.bottom),
  rect(stair.right - 0.26, stair.right, stair.top, stair.bottom),
]
const lower = [
  ...banisters,
  // Back faces of the portal and its two open leaves, in reception coordinates.
  ...portal(HALL.end - receptionZ),
  ...counter, ...cabinets, ...benches, ...pillars, ...gates,
  ...walls.filter(w => w.y === 0),
  rect(-1, 1, -23, -22.7), rect(2.69, 3, -4, -2)]
const upper = [...banisters, ...rails, ...walls.filter(w => w.y === galleryY),
  rect(2.69, 3, -6.8, -4.8), rect(-1, 1, -12, -11.69), rect(-3.8, -1.8, 3.69, 4)]
const contains = (b: Rect, x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1

/** Continuous foot plane over the treads. Use the previous height to
 * disambiguate stacked surfaces. Undefined outside the playable footprint. */
export function asylumFloor(x: number, y: number, worldZ: number): number | undefined {
  if (worldZ >= THRESHOLD && y < galleryY / 2) {
    return worldZ <= FOOTPRINT.near && Math.abs(x) <= FOOTPRINT.x ? 0 : undefined
  }
  const z = worldZ - receptionZ
  if (x > stair.x && x <= stair.right && z >= landings[0].z0 && z <= landings[1].z1)
    return galleryY * Math.max(0, Math.min(1, (stair.bottom - z) / (stair.bottom - stair.top)))
  if (y > galleryY / 2) return balcony.some(b => contains(b, x, z)) ? galleryY : undefined
  if (contains(ward, x, z) || contains(parquet, x, z)) return 0
  return undefined
}

export function asylumClear(x: number, y: number, z: number, radius = bodyRadius) {
  const floor = asylumFloor(x, y, z)
  if (floor === undefined || Math.abs(floor - y) > 0.21) return false
  const localZ = z - receptionZ
  const obstacles = z >= THRESHOLD ? wing : floor > galleryY / 2 ? upper : lower
  const at = obstacles === wing ? z : localZ
  for (const b of obstacles) {
    const dx = Math.max(b.x0 - x, 0, x - b.x1)
    const dz = Math.max(b.z0 - at, 0, at - b.z1)
    const margin = b.x0 === b.x1 || b.z0 === b.z1 ? 0.2 : 0
    if (dx * dx + dz * dz < (radius + margin) ** 2) return false
  }
  return true
}

export interface Foot { x: number, y: number, z: number }

/** Substep even a long movement request. Resolve axes separately so the
 * player slides along panelling and rails without losing forward momentum. */
export function moveAsylum(from: Foot, dx: number, dz: number): Foot {
  let { x, y, z } = from
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.06))
  for (let i = 0; i < steps; i++) {
    const nx = x + dx / steps, nz = z + dz / steps
    if (asylumClear(nx, y, z)) x = nx
    if (asylumClear(x, y, nz)) z = nz
    y = asylumFloor(x, y, z) ?? y
  }
  return { x, y, z }
}
