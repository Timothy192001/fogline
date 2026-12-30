// Ways into the hall for a zombie: out of sight behind a wall, then through an
// open doorway. Metres on the floor plane. No three import, so node can test it.
import { DOORS, HALL as SHELL } from './asylum.ts'
import { ZOMBIE, sighting, type Viewer, type Zombie } from './zombieBrain.ts'

export interface Point { x: number; z: number }
type Wall = readonly [ax: number, az: number, bx: number, bz: number]

const { wall, near, far, end } = SHELL

/** Walls and open door leaves, seen from above. Doors that are shut count as wall. */
export const WALLS: readonly Wall[] = (() => {
  const walls: Wall[] = [
    // Double doors at the far end. Both leaves have swung into the wing.
    [-wall, far, -0.86, far], [0.86, far, wall, far],
    [-0.86, far - 0.05, -0.98, far - 0.89], [0.86, far - 0.05, 0.29, far - 0.69],
  ]
  for (const side of [-1, 1]) {
    let from: number = near
    for (const d of DOORS.filter(d => d.side === side && d.ajar).sort((a, b) => b.at - a.at)) {
      const jamb = d.at - d.width / 2, x = side * (wall + 0.05)
      walls.push([side * wall, from, side * wall, d.at + d.width / 2],
        [x, jamb, x + side * d.width * Math.sin(d.ajar), jamb + d.width * Math.cos(d.ajar)])
      from = jamb
    }
    walls.push([side * wall, from, side * wall, end])
  }
  return walls
})()

/** Nothing solid between two points at chest height. */
export function clearLine(a: Point, b: Point): boolean {
  const cross = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) =>
    (qx - px) * (rz - pz) - (qz - pz) * (rx - px)
  return !WALLS.some(([ax, az, bx, bz]) =>
    cross(ax, az, bx, bz, a.x, a.z) * cross(ax, az, bx, bz, b.x, b.z) < 0 &&
    cross(a.x, a.z, b.x, b.z, ax, az) * cross(a.x, a.z, b.x, b.z, bx, bz) < 0)
}

/** No part of a body standing here shows from there, arms included. */
export function concealed(at: Point, from: Point): boolean {
  const r = 0.38
  return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([x, z]) => !clearLine(from, { x: at.x + x, z: at.z + z }))
}

/** Each starts in hiding and ends inside the zombies' own part of the hall. */
export const ROUTES: readonly (readonly Point[])[] = [
  // Beside the double doors, between the leaf and the overturned bed.
  [{ x: 1.6, z: -9.1 }, { x: 0.3, z: -9.22 }, { x: -0.35, z: -8.95 }, { x: -0.3, z: -7.9 }, { x: -0.25, z: -6.9 }],
  // The ward, past the foot of its bed.
  [{ x: -2.95, z: -3.08 }, { x: -2.75, z: -3.72 }, { x: -1.35, z: -3.85 }],
]

/** A route the player cannot see the start of, or null. */
export function entrance(v: Viewer, others: readonly Zombie[], random: () => number): Point[] | null {
  const open = ROUTES.filter(([start]) => sighting(start, v).distance >= ZOMBIE.spawnRange && concealed(start, v) &&
    !others.some(o => o.mode !== 'waiting' && Math.hypot(o.x - start.x, o.z - start.z) < 1.2))
  return open.length ? [...open[Math.floor(random() * open.length)]] : null
}
