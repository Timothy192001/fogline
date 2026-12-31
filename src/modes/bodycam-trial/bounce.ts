import { DOORS, HALL } from './asylum.ts'
import { FLASHLIGHT, reflector } from './lighting.ts'

// Light the flashlight throws back off whatever it hits. Metres, radians and
// candela, linear RGB. No three import, so node can test it.
export const BOUNCE = {
  /** Over the physical amount. One lamp stands in for every later bounce. */
  gain: 1.3,
  /** Most it may reach. The hall has to stay darker than the beam. */
  limit: 5,
  /** Seconds for the glow to follow the beam onto a new surface. */
  settle: 0.07,
  /** The lamp stands this far off the surface. */
  lift: 0.12,
  range: 13,
} as const

export type Vec = readonly [number, number, number]
interface Point { x: number; y: number; z: number }
interface Capsule { a: Point; b: Point; radius: number }
/** A posed body segment, or the upright fallback for a figure without joints. */
export type Figure = Capsule | { x: number; z: number }
export interface Hit { distance: number; normal: Vec; tint: Vec }
export interface Glow { position: Vec; normal: Vec; color: Vec; intensity: number }

// Average reflectance of the materials in asylumMaterials.ts, with their dirt.
const PLASTER: Vec = [0.17, 0.15, 0.105]
const WOOD: Vec = [0.07, 0.042, 0.026]
const TILE: Vec = [0.075, 0.066, 0.05]
const CLOTH: Vec = [0.12, 0.105, 0.09]
const FIGURE = { radius: 0.24, height: 1.7 } as const
const LEAVES = { half: 0.86, height: 2.76 } as const // the double doors

interface Room { low: Vec; high: Vec }
const hall: Room = { low: [-HALL.wall, 0, HALL.far], high: [HALL.wall, HALL.height, HALL.near] }
const wing: Room = { low: [-HALL.wall, 0, HALL.end], high: [HALL.wall, HALL.height, HALL.far] }
const ward: Room = { low: [-4.7, 0, -5.1], high: [-HALL.wall, HALL.height, -2.7] }
const open = DOORS.find(d => d.ajar > 0)!

/** Where a ray from inside a room leaves it. */
function leave(from: Vec, way: Vec, { low, high }: Room) {
  let distance = Infinity, axis = 1
  for (let i = 0; i < 3; i++) {
    if (Math.abs(way[i]) < 1e-9) continue
    const t = ((way[i] > 0 ? high[i] : low[i]) - from[i]) / way[i]
    if (t < distance) { distance = t; axis = i }
  }
  return { distance: Math.max(0, distance), axis }
}

function uprightAt(from: Vec, way: Vec, { x, z }: { x: number; z: number }): Hit | null {
  const dx = from[0] - x, dz = from[2] - z
  const a = way[0] ** 2 + way[2] ** 2, b = dx * way[0] + dz * way[2]
  const root = b * b - a * (dx * dx + dz * dz - FIGURE.radius ** 2)
  if (a < 1e-9 || root < 0) return null
  const distance = (-b - Math.sqrt(root)) / a
  const y = from[1] + distance * way[1]
  if (distance <= 0 || y < 0 || y > FIGURE.height) return null
  const normal: Vec = [(dx + distance * way[0]) / FIGURE.radius, 0, (dz + distance * way[2]) / FIGURE.radius]
  return { distance, normal, tint: CLOTH }
}

/** First surface of a posed capsule. The light needs the actual surface
 * normal, including the rounded ends when looking down at a fallen body. */
function capsuleAt(from: Vec, way: Vec, { a, b, radius }: Capsule): Hit | null {
  const x = from[0] - a.x, y = from[1] - a.y, z = from[2] - a.z
  const u = b.x - a.x, v = b.y - a.y, w = b.z - a.z
  const length2 = u * u + v * v + w * w
  const along = x * u + y * v + z * w
  const slope = way[0] * u + way[1] * v + way[2] * w
  const dot = x * way[0] + y * way[1] + z * way[2]
  const gap = x * x + y * y + z * z - radius * radius

  // Solve the cylinder in the plane perpendicular to its axis.
  const A = length2 - slope * slope
  const B = length2 * dot - along * slope
  const C = length2 * gap - along * along
  let distance = 0, t = slope < 0 ? 1 : 0
  if (A > 1e-10) {
    const disc = B * B - A * C
    if (disc < 0) return null
    distance = (-B - Math.sqrt(disc)) / A
    t = (along + distance * slope) / length2
  }
  // Beyond the segment, or parallel to it, intersect the nearer end cap.
  // A collapsed segment is just one sphere.
  if (A <= 1e-10 || t < 0 || t > 1) {
    t = t > 0 ? 1 : 0
    const d = dot - t * slope
    const disc = d * d - (gap + t * (length2 - 2 * along))
    if (disc < 0) return null
    distance = -d - Math.sqrt(disc)
  }
  if (distance <= 0) return null
  const normal: Vec = [
    (x + distance * way[0] - t * u) / radius,
    (y + distance * way[1] - t * v) / radius,
    (z + distance * way[2] - t * w) / radius,
  ]
  return { distance, normal, tint: CLOTH }
}

/** First thing along a unit ray that starts in the hall. */
export function castHall(from: Vec, way: Vec, figures: readonly Figure[] = []): Hit {
  let room = hall
  let { distance, axis } = leave(from, way, room)
  const at = (i: number) => from[i] + distance * way[i]
  if (axis === 2 && way[2] < 0 && Math.abs(at(0)) < LEAVES.half && at(1) < LEAVES.height) room = wing
  else if (axis === 0 && way[0] < 0 && Math.abs(at(2) - open.at) < open.width / 2 && at(1) < open.height) room = ward
  if (room !== hall) ({ distance, axis } = leave(from, way, room))

  const side = [0, 0, 0]
  side[axis] = way[axis] > 0 ? -1 : 1
  const door = axis === 2 && room !== ward && Math.abs(at(0)) < LEAVES.half && at(1) < LEAVES.height
  const panelled = room !== ward && at(1) < HALL.dado
  let hit: Hit = {
    distance, normal: side as unknown as Vec,
    tint: axis === 1 ? (way[1] < 0 ? TILE : PLASTER) : door || panelled ? WOOD : PLASTER,
  }
  for (const figure of figures) {
    const near = 'a' in figure ? capsuleAt(from, way, figure) : uprightAt(from, way, figure)
    if (near && near.distance < hit.distance) hit = near
  }
  return hit
}

/** Light arriving square on to the beam's centre, dimmed up close exactly as
 * the walls dim it (meterBeam in asylumMaterials.ts). */
export function received(distance: number): number {
  const d = Math.max(0.05, distance)
  const raw = FLASHLIGHT.intensity * d ** -1.3 * Math.max(0, 1 - (d / FLASHLIGHT.range) ** 4) ** 2
  const knee = 3 + 0.7 * d * d, excess = Math.max(0, raw - knee)
  return Math.min(raw, knee) + 3 * excess / (3 + excess)
}

// Rays across the beam: the core, then two rings. `share` is the solid angle
// each stands for, times how bright the reflector is there.
const RAYS = [[0, 0.2, 0, 1], [0.2, 0.5, 0.36, 6], [0.5, 0.9, 0.68, 6]].flatMap(([inner, outer, r, count]) => {
  const spread = Math.tan(FLASHLIGHT.angle)
  const share = Math.PI * (outer ** 2 - inner ** 2) * spread ** 2 * reflector(r, 0) / count
  return Array.from({ length: count }, (_, i) => {
    const turn = 2 * Math.PI * (i + r) / count
    return { x: r * spread * Math.cos(turn), y: r * spread * Math.sin(turn), share }
  })
})

/** One lamp standing in for the whole lit patch. `way` is a unit vector. */
export function bounceFrom(from: Vec, way: Vec, figures: readonly Figure[] = []): Glow {
  const flat = Math.hypot(way[0], way[2])
  const right: Vec = flat > 1e-4 ? [-way[2] / flat, 0, way[0] / flat] : [1, 0, 0]
  const up: Vec = [right[1] * way[2] - right[2] * way[1], right[2] * way[0] - right[0] * way[2], right[0] * way[1] - right[1] * way[0]]
  const position = [0, 0, 0], normal = [0, 0, 0], color = [0, 0, 0]
  let total = 0
  for (const { x, y, share } of RAYS) {
    const ray = way.map((w, i) => w + x * right[i] + y * up[i])
    const size = Math.hypot(...ray)
    const unit = ray.map(c => c / size) as unknown as Vec
    const hit = castHall(from, unit, figures)
    const flux = share * received(hit.distance) * hit.distance ** 2
    // Weigh places by the light they send on, so dark wood hardly counts.
    const sent = flux * (hit.tint[0] + hit.tint[1] + hit.tint[2]) / 3
    for (let i = 0; i < 3; i++) {
      position[i] += sent * (from[i] + hit.distance * unit[i] + BOUNCE.lift * hit.normal[i])
      normal[i] += sent * hit.normal[i]
      color[i] += flux * hit.tint[i]
    }
    total += sent
  }
  const peak = Math.max(...color, 1e-9)
  const length = Math.hypot(...normal)
  return {
    position: position.map(p => p / Math.max(total, 1e-9)) as unknown as Vec,
    // Opposite walls can cancel out. Then the light simply comes back.
    normal: (length > 1e-3 * total && length > 0 ? normal.map(n => n / length) : way.map(w => -w)) as unknown as Vec,
    color: color.map(c => c / peak) as unknown as Vec,
    intensity: Math.min(BOUNCE.limit, BOUNCE.gain * peak / Math.PI),
  }
}

/** Fraction of the way to the new glow after `dt`, the same at any frame rate. */
export function follow(dt: number): number {
  return 1 - Math.exp(-Math.max(0, dt) / BOUNCE.settle)
}
