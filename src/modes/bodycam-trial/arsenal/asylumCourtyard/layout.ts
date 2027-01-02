import { HALL } from '../../asylum.ts'

// PR #15 measures the north wall from receptionZ = THRESHOLD - 4.
// Local -Z leads out through the passage below the last 3 m of upper ward.
export const south = HALL.end - 0.12 - 4 - 23
export const entrance = { id: 'north-ward', anchor: 'courtyard', x: 0, y: 0, z: south }
export const bounds = { minX: -11, maxX: 11, minZ: south - 22, maxZ: south, minY: -0.2, maxY: 12 }
export const naveX = -6.4
export const vanX = 7
export const lamps = [[-2.55, 2.6, -21.05], [2.55, 2.6, -21.05],
[-1.52, 2.45, -3.94], [4.76, 2.52, -11.19], [naveX, 1.35, -19.33]] as const

// Ground plan in local metres. A single list drives the masonry and collision.
export type Rect = readonly [x: number, z: number, width: number, depth: number]
export const beds: Rect[] = [
  [-5.85, -7.42, 7.1, 2.94], [3.03, -7.62, 1.44, 3.7],
  [3.72, -15.95, 2.9, 5.6], [8.8, -16.8, 1.66, 6.65],
]
export const trees = [
  [-3.37, -7.1, 1, 0], [-7.92, -7.85, 0.76, 1.7], [3, -8.34, 0.78, 4],
  [3.57, -14.3, 1.13, 2.2], [4.12, -18.08, 0.66, 5], [8.8, -16.45, 0.83, 0.08],
] as const
export const chapelWalls: Rect[] = [
  [naveX, -20.31, 5.86, 0.38],
  ...[-1, 1].flatMap(s => [
    [naveX + s * 2.73, -16.25, 0.4, 7.74],
    [naveX + s * 1.97, -12.19, 1.92, 0.38],
  ] as Rect[]),
]
export const buttresses: Rect[] = [-1, 1].flatMap(s => [
  [naveX + s * 2.59, -12.04, 0.51, 0.78] as const,
  ...[-12.95, -15.15, -17.35, -19.55].map(z => [naveX + s * 2.73, z, 0.79, 0.62] as const),
])
export const pews: Rect[] = [-14.55, -16.53].flatMap(z =>
  [-1, 1].map(s => [naveX + s * 1.58, z, 1.48, 0.54] as const))
export const posts: Rect[] = [4.76, 9.24].flatMap(x => [-4.14, -10.99].map(z => [x, z, 0.24, 0.24] as const))
export const altar: Rect = [naveX, -19.34, 2.18, 0.86]
const obstacles: Rect[] = [
  ...beds, ...chapelWalls, ...buttresses, ...pews, ...posts, altar, [vanX, -7.8, 2.32, 5.72],
  ...[-1, 1].map(s => [s * 6.06, -1.87, 9.88, 3.74] as const),
  ...[-1, 1].map(s => [s * 2.55, -21.5, 0.88, 0.88] as const),
]

export function floorAt(x: number, y: number, z: number) {
  if (!(Math.abs(x) <= 11 && z >= bounds.minZ && z <= south && Math.abs(y) < 1.9)) return
  if (z > south - 3.5 && Math.abs(x) > 1.12) return
  return 0
}

export function isClear(x: number, y: number, z: number, radius = 0.34) {
  if (floorAt(x, y, z) === undefined || Math.abs(y) > 0.21 || !(radius >= 0)) return false
  const local = z - south
  if (Math.abs(x) + radius > 10.5 || local - radius < -21.34) return false
  for (let i = 0; i < obstacles.length; i++) {
    const r = obstacles[i]
    const dx = Math.max(0, Math.abs(x - r[0]) - r[2] / 2)
    const dz = Math.max(0, Math.abs(local - r[1]) - r[3] / 2)
    if (dx * dx + dz * dz <= radius * radius) return false
  }
  return true
}

export function nearby(x: number, z: number) {
  return Math.abs(x) < 19 && z >= bounds.minZ - 8 && z <= south + 15
}
