import { HALL } from '../../asylum.ts'

// PR #15: receptionZ = THRESHOLD - 4. The north gallery spans X -5..3,
// with a window at X -1..1. Keep the opening in the last two metres.
export const galleryY = 3.8
export const south = HALL.end - 0.12 - 4 - 12
export const bounds = { minX: -6, maxX: 10, minY: galleryY - 0.24, maxY: galleryY + 3.8, minZ: south - 14, maxZ: south }
export const entrances = [
  { id: 'gallery', anchor: 'upper-ward', x: 2, y: galleryY, z: south },
  { id: 'return-stair', anchor: 'upper-ward', x: 10, y: galleryY, z: south - 7 },
]

// Probe beyond the connector's doorway allowance (0.68 m). The ward's own
// floor and a doorway alone must never unlock the drop to the east.
export interface LandingMap {
  step(x: number, y: number, z: number): number | undefined
}
export function hasReturnLanding(map?: LandingMap) {
  const { x, y, z } = entrances[1]
  return map?.step(x + 0.85, y, z) === y
}

// X is shared with reception. Z is relative to the gallery threshold.
// Both the builder and capsule tests consume the same wall runs.
export type Run = readonly [number, number, number, number]
export const walls: Run[] = [
  [-6, 1.15, -0.1, -0.1], [2.85, 10, -0.1, -0.1], [-6, 10, -13.9, -13.9],
  [-5.9, -5.9, -13.8, -0.2], [9.9, 9.9, -13.8, -7.95], [9.9, 9.9, -6.05, -0.2],
  [-5.8, 0.45, -5.6, -5.6], [-5.8, 0.45, -8.4, -8.4], [3.55, 9.8, -5.6, -5.6],
  [0.45, 0.45, -5.6, -3.9], [0.45, 0.45, -2.1, -0.2],
  [0.45, 0.45, -13.8, -11.9], [0.45, 0.45, -10.1, -8.4],
  [3.55, 3.55, -5.6, -3.9], [3.55, 3.55, -2.1, -0.2],
]
export const rails: Run[] = [[3.55, 3.55, -13.8, -8.4], [3.55, 9.8, -8.4, -8.4]]
export const doors: Run[] = [
  [1.15, 2.85, -0.1, -0.1], [9.9, 9.9, -7.95, -6.05],
  [0.45, 0.45, -3.9, -2.1], [0.45, 0.45, -11.9, -10.1], [3.55, 3.55, -3.9, -2.1],
]

export const furniture = {
  exam: [-4.3, -1.7, -3.49, -2.51],
  trolley: [-5.6, -4.8, -1.72, -0.32],
  screen: [-3.8, -1.6, -5.3, -4.96],
  chair: [-3.9, -2.1, -11.6, -10.4],
  machine: [-5.69, -4.61, -12.2, -9.8],
  switchboard: [-3.96, -2.04, -13.7, -13.18],
  desk: [6.12, 7.28, -4.3, -1.7],
  seat: [7.42, 8.06, -3.32, -2.68],
  files: [8.88, 9.78, -5.2, -0.6],
  shelves: [4.4, 8.6, -0.94, -0.25],
  bench: [-4.2, -1.2, -6.42, -5.78],
} satisfies Record<string, Run>

const obstacles = [...walls, ...rails].map(([a, b, c, d]): Run => {
  // Deep sills on the two elevations with barred windows.
  const trim = a === -5.9 || c === -13.9 ? 0.25 : 0.2
  return [a - trim, b + trim, c - trim, d + trim]
}).concat(Object.values(furniture))
const stairGate: Run = [9.76, 10, -7.95, -6.05]

export function floorAt(x: number, y: number, z: number) {
  if (!(y > galleryY / 2 && y <= bounds.maxY && x >= bounds.minX && x <= bounds.maxX &&
    z >= bounds.minZ && z <= south)) return undefined
  // Exclude the whole collapsed bay, including the splintered perimeter.
  return x > 3.55 && z < south - 8.4 ? undefined : galleryY
}

function overlaps(x: number, z: number, radius: number, rect: Run) {
  const dx = Math.max(rect[0] - x, 0, x - rect[1])
  const dz = Math.max(rect[2] - z, 0, z - rect[3])
  return dx * dx + dz * dz <= radius * radius
}

export function isClear(x: number, y: number, z: number, radius = 0.34, gateClosed = true) {
  if (floorAt(x, y, z) === undefined || Math.abs(y - galleryY) > 0.21 || !(radius >= 0)) return false
  const localZ = z - south
  if (gateClosed && overlaps(x, localZ, radius, stairGate)) return false
  for (const obstacle of obstacles) if (overlaps(x, localZ, radius, obstacle)) return false
  return true
}
