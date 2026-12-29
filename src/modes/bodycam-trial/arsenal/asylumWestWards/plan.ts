import { HALL } from '../../asylum.ts'

// PR #15 places the arched west door 10.4 m north of reception's origin.
// Keep this side independent of asylumLayout until the halls are joined.
export const origin = { x: -23, z: HALL.end - 0.12 - 4 - 12 }
export const bounds = { x0: origin.x, x1: -5, z0: origin.z, z1: origin.z + 16, y0: -0.09, y1: 3.5 }
export const id = 'west-wards'
export const entrance = { id, anchor: id, x: bounds.x1, y: 0, z: origin.z + 1.6 }

// Local metres from the northwest corner. The long wall divides the two
// dormitories from the station. Doorways in both cross walls close loops.
export type Rect = { x: number, z: number, w: number, d: number }
export type Door = { at: number, width: number, sign?: string }
export type Wall = { alongZ: boolean, at: number, from: number, to: number, doors: Door[] }
export const walls: Wall[] = [
  { alongZ: false, at: 0.1, from: 0, to: 5, doors: [] },
  { alongZ: false, at: 0.1, from: 5, to: 18, doors: [] },
  { alongZ: false, at: 15.9, from: 0, to: 5, doors: [] },
  { alongZ: false, at: 15.9, from: 5, to: 18, doors: [] },
  { alongZ: true, at: 0.1, from: 0.2, to: 8, doors: [] },
  { alongZ: true, at: 0.1, from: 8, to: 15.8, doors: [] },
  { alongZ: true, at: 17.9, from: 0.2, to: 15.8, doors: [{ at: 1.6, width: 1.8 }] },
  { alongZ: true, at: 5, from: 0.2, to: 15.8, doors: [
    { at: 1.6, width: 1.6, sign: 'HYDROTHERAPY' }, { at: 6.55, width: 1.6 },
    { at: 10, width: 1.45, sign: 'ISOLATION' },
  ] },
  { alongZ: false, at: 8, from: 5.1, to: 17.8, doors: [
    { at: 8.2, width: 1.85, sign: 'WARD  01' }, { at: 14.8, width: 1.85, sign: 'WARD  02' },
  ] },
  { alongZ: false, at: 8, from: 0.2, to: 4.9, doors: [] },
  { alongZ: true, at: 11.5, from: 8.1, to: 15.8, doors: [{ at: 10, width: 1.6 }] },
]
export function span(wall: Wall, from: number, to: number): Rect {
  const mid = (from + to) / 2
  return wall.alongZ
    ? { x: wall.at, z: mid, w: 0.2, d: to - from }
    : { x: mid, z: wall.at, w: to - from, d: 0.2 }
}

export const panels = walls.flatMap(wall => {
  let at = wall.from
  return [...wall.doors, { at: wall.to, width: 0 }].map(door => {
    const rect = span(wall, at, door.at - door.width / 2)
    at = door.at + door.width / 2
    return rect
  })
})

export const desks = [
  { x: 11.6, z: 3, w: 5, d: 0.68 }, { x: 11.6, z: 5.25, w: 5, d: 0.68 },
  { x: 13.76, z: 4.125, w: 0.68, d: 1.57 },
]
export const cabinets = [{ x: 10, z: 0.52, w: 3.1, d: 0.56 }, { x: 5.39, z: 4.1, w: 0.51, d: 2.1 }]
export const beds = [5.1, 11.6].flatMap(x => [11.65, 14.55].flatMap(z => [
  { x: x + 1.24, z, w: 2.15, d: 0.99, side: 1 },
  { x: x + 4.96, z, w: 2.15, d: 0.99, side: -1 },
]))
export const screens = beds.filter(bed => bed.z < 13).map(({ x, side }) =>
  ({ x: x - side * 0.28, z: 13.07, w: 1.64, d: 0.16 }))
export const tubs = [1.6, 4, 6.4].map(z => ({ x: 1.74, z, w: 2.25, d: 1.04 }))
const solids = [
  ...panels.map(p => ({ ...p, w: p.w + 0.17, d: p.d + 0.17 })),
  ...desks, ...cabinets, ...beds, ...screens, ...tubs,
]

export function floorAt(x: number, y: number, z: number) {
  if (x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1 && Math.abs(y) < 1.9) return 0
  return undefined
}

export function isClear(x: number, y: number, z: number, radius = 0.34) {
  if (floorAt(x, y, z) === undefined || Math.abs(y) > 0.21 || !(radius >= 0)) return false
  const u = x - origin.x, v = z - origin.z
  for (const part of solids) {
    const dx = Math.max(0, Math.abs(u - part.x) - part.w / 2)
    const dz = Math.max(0, Math.abs(v - part.z) - part.d / 2)
    if (dx * dx + dz * dz <= radius * radius) return false
  }
  return true
}

// Use distance to the portal outside the wing, never to the room centre.
export function inView(x: number, y: number, z: number, phone: boolean) {
  return floorAt(x, y, z) === 0 ||
    (x >= entrance.x && Math.abs(y) < 2 && (x - entrance.x) ** 2 + (z - entrance.z) ** 2 < (phone ? 10 : 15) ** 2)
}
