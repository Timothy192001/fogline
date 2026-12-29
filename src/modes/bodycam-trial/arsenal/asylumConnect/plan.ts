import { returnStair } from './returnStair.ts'
import { asylumClear, asylumFloor, bodyRadius, galleryY, receptionZ } from '../../asylumLayout.ts'
import type { Foot, Ground } from './navigation.ts'

export interface Area {
  entrances: readonly Foot[]
  floorAt(x: number, y: number, z: number): number | null | undefined
  isClear(x: number, y: number, z: number, radius: number): boolean
}
export interface Opening extends Foot {
  dx: number
  dz: number
  half: number
}

export const anchors: Record<string, Opening> = {
  'west-wards': { x: -5, y: 0, z: receptionZ - 10.4, dx: -1, dz: 0, half: 0.8 },
  'upper-ward': { x: 2, y: galleryY, z: receptionZ - 12, dx: 0, dz: -1, half: 0.8 },
  basement: { x: 5.4, y: 0, z: receptionZ + 0.2, dx: 1, dz: 0, half: 0.8 },
  courtyard: { x: 0, y: 0, z: receptionZ - 23, dx: 0, dz: -1, half: 0.8 },
}

export function connect(areas: Record<string, Area | undefined>) {
  const links: (Foot & { area: Area, id: string, door: Opening })[] = []
  let stair: ReturnType<typeof returnStair> | undefined
  for (const [id, door] of Object.entries(anchors)) {
    const area = areas[id]
    if (!area?.entrances.length) continue
    const distance = (p: Foot) => Math.hypot(p.x - door.x, p.y - door.y, p.z - door.z)
    const entry = area.entrances.reduce((a, b) => distance(a) <= distance(b) ? a : b)
    const x = door.x - entry.x, y = door.y - entry.y, z = door.z - entry.z
    links.push({ area, id, door, x, y, z })
    if (id === 'upper-ward') {
      const east = area.entrances.find(p => p !== entry && p.x > entry.x && Math.abs(p.y - entry.y) < 0.05)
      if (east) stair = returnStair({ x: east.x + x, y: door.y, z: east.z + z })
    }
  }

  function sample(x: number, y: number, z: number, collide: boolean) {
    const landing = stair?.sample(x, y, z, collide)
    if (landing !== undefined) return landing
    for (const link of links) {
      const d = link.door
      const depth = (x - d.x) * d.dx + (z - d.z) * d.dz
      const side = Math.abs((x - d.x) * d.dz - (z - d.z) * d.dx)
      // The two halves of a doorway meet at its centre. Permit a body
      // to straddle that seam, including the original deep glazed leaves.
      if (Math.abs(y - d.y) <= 0.21 && depth >= -0.66 && depth <= 0.38 &&
          side <= d.half - (collide ? bodyRadius : 0)) return d.y
      if (depth < 0) continue
      const ax = x - link.x, ay = y - link.y, az = z - link.z
      const floor = link.area.floorAt(ax, ay, az)
      if (floor == null || !Number.isFinite(floor) || Math.abs(floor - ay) > 0.21) continue
      if (!collide || link.area.isClear(ax, floor, az, bodyRadius)) return floor + link.y
    }
    if (collide && !asylumClear(x, y, z)) return
    return asylumFloor(x, y, z)
  }

  const map: Ground = {
    step: (x, y, z) => sample(x, y, z, true),
    floor: (x, y, z) => sample(x, y, z, false),
  }
  return { map, links, stair }
}
