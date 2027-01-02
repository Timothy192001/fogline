import { HALL } from '../../asylum.ts'

// The low landing of the east gallery stair spans reception Z -1..1.4.
// Its midpoint is +0.2 in that plan, 4 m behind the threshold.
const eastWall = 5.4
const landingZ = HALL.end - 0.12 - 4 + 0.2
export const entrance = { id: 'east-landing', anchor: 'basement', x: eastWall, y: 0, z: landingZ }
export const stairs = { top: 1.2, foot: 7.2, count: 20, centre: 14.5, depth: 3.6 }
export const origin = { x: eastWall, y: -stairs.depth, z: landingZ - stairs.centre }
export const bounds = {
  minX: origin.x, maxX: origin.x + 14, minY: origin.y, maxY: 2.9,
  minZ: origin.z, maxZ: origin.z + 16,
}

export type Rect = { x: number; z: number; w: number; d: number }
function rect(x: number, z: number, w: number, d: number): Rect { return { x, z, w, d } }

// All dimensions below are local metres from the northwest corner.
// The high walls continue alongside the stair until its sloped lid meets the slab.
export const partitions = [
  rect(7, .1, 14, .2), rect(7, 15.9, 14, .2),
  rect(.1, 6.85, .2, 13.3), rect(.1, 15.65, .2, .3),
  rect(13.9, 8, .2, 15.6), rect(3.6, 13.1, 6.8, .2),
  rect(6, 1.05, .2, 1.7), rect(6, 6.65, .2, 5.9), rect(6, 12.2, .2, 1.6),
  rect(1.45, 5.2, 2.5, .2), rect(5.25, 5.2, 1.3, .2),
  rect(9, 2.4, .2, 4.4), rect(9, 8.05, .2, 3.3), rect(9, 12.25, .2, 1.5),
  rect(11.45, 8.5, 4.7, .2),
]
export const portals = [
  { x: 6, z: 2.8, yaw: Math.PI / 2, width: 1.8, sign: 0 },
  { x: 6, z: 10.5, yaw: Math.PI / 2, width: 1.8, sign: 1 },
  { x: 9, z: 5.5, yaw: -Math.PI / 2, width: 1.8, sign: 2 },
  { x: 9, z: 10.6, yaw: -Math.PI / 2, width: 1.8, sign: 3 },
  { x: 3.65, z: 5.2, yaw: 0, width: 1.9, sign: 0 },
]
export const boilers = [7.45, 10.85]
export const washers = [1.24, 2.75, 4.26]
export const equipment = [
  ...boilers.map(z => rect(1.58, z, 2.76, 2.44)),
  ...washers.map(z => rect(.96, z, 1.52, 1.43)),
  rect(3.61, .63, 3.74, .86), rect(5.33, 4.4, 1.12, .98),
  rect(4.72, 12.5, 2.32, 1), rect(5.46, 7.23, .88, 3.36),
  rect(11.45, 1.41, 4.7, 2.42), rect(9.78, 3.21, 1.06, 1.28),
  rect(12.23, 5.4, 1, 2.26), rect(11.46, 8.03, 4.6, .74),
  rect(11.46, 9.04, 4.6, .88), rect(13.42, 12.52, .76, 5.96),
  rect(11.85, 15.34, 2.4, .92), rect(7.52, .44, 2.78, .48),
]
const solids = [...partitions, ...equipment,
  rect(3.6, 13.34, 7.2, .28), rect(3.6, 15.66, 7.2, .28),
  ...portals.flatMap(({ x, z, yaw, width }) => [-1, 1].map(side =>
    rect(x + (yaw ? 0 : side * width / 2), z + (yaw ? side * width / 2 : 0), .38, .38))),
]

export function stairHeight(x: number) {
  return stairs.depth * Math.max(0, Math.min(1, (stairs.foot - x) / (stairs.foot - stairs.top)))
}

// The first landing meets the existing floor exactly. No overlap in plan,
// so y is only needed for the vertical step limit in isClear.
export function floorAt(x: number, _y: number, z: number) {
  if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return undefined
  return z - origin.z >= 13.2 ? stairHeight(x - origin.x) + origin.y : origin.y
}

export function isClear(x: number, y: number, z: number, radius = .34) {
  const floor = floorAt(x, y, z)
  if (floor === undefined || Math.abs(floor - y) > .21) return false
  const u = x - origin.x, v = z - origin.z
  for (const r of solids) {
    const dx = Math.max(0, Math.abs(r.x - u) - r.w / 2)
    const dz = Math.max(0, Math.abs(r.z - v) - r.d / 2)
    if (dx * dx + dz * dz <= radius * radius) return false
  }
  return true
}

export function nearby(x: number, y: number, z: number) {
  // Also keep the view down the flight open from across reception.
  return y < 1 && x > bounds.minX - 12 && x < bounds.maxX + 1 &&
    z > bounds.minZ - 1 && z < bounds.maxZ + 2
}
