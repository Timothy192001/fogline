// Both hospitals batch by material, so a mesh bounding box spans many rooms.
// Test the triangles in each proposed bay once when the building arrives.
export interface Surface {
  position: ArrayLike<number>
  index?: ArrayLike<number>
}

export interface Building {
  name: string
  surfaces: readonly Surface[]
}

// Right-hand bays, facing -X. Local +X runs down the wall towards +Z.
// The first is between the -6.8 rib and the -3.25 lamp, away from the
// radiator and the double doors. The second lies between the reception
// bench and the sconce at -9.25, below the gallery, clear of the stair.
const bays = [
  { name: 'Asylum corridor', x: 1.945, z: -4.55, wall: 2.25, path: 1.68 },
  { name: 'Asylum', x: 2.737, z: -8.34, wall: 2.93, path: 3 - 0.34 },
] as const
export type Bay = typeof bays[number]

// Relief in the gallery must fit above the projecting 193 mm dado. Let
// the shoulders and head deepen into the space above the moulding.
export function carvingDepth(bay: Bay, y: number, depth: number) {
  if (bay.name === 'Asylum corridor') return depth
  const rise = Math.max(0, Math.min(1, (y - 1.17) / 0.46))
  return 0.27 * depth + rise * 0.06 * (depth - 0.21)
}

function free(bay: Bay, surfaces: readonly Surface[]) {
  let floor = false, wall = false
  const left = bay.z - 0.72, right = bay.z + 0.92
  const front = bay.x - carvingDepth(bay, 2.7, 0.222)
  if (front < bay.path + 0.015) return false
  for (const { position: p, index } of surfaces) {
    const count = index?.length ?? p.length / 3
    for (let i = 0; i < count; i += 3) {
      const a = 3 * (index ? index[i] : i)
      const b = 3 * (index ? index[i + 1] : i + 1)
      const c = 3 * (index ? index[i + 2] : i + 2)
      const z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2])
      if (z1 < left || z0 > right) continue
      const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c])
      const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1])
      if (z0 <= bay.z - 0.48 && z1 >= bay.z + 0.48) {
        if (Math.abs(y0) < 0.001 && Math.abs(y1) < 0.001 && x0 <= front && x1 >= bay.x + 0.06) floor = true
        if (Math.abs(x0 - bay.wall) < 0.001 && Math.abs(x1 - bay.wall) < 0.001 && y0 < 0.1 && y1 > 2.8) wall = true
      }
      // Ignore loose plaster at floor level. Include a buffer on both
      // faces, and test the thickest part at this triangle's height.
      if (y1 > 0.045 && y0 < 2.78 && x1 >= front - 0.01 &&
          x0 <= bay.x - carvingDepth(bay, y1, -0.2) + 0.005) return false
    }
  }
  return floor && wall
}

/** One choice even if both builds are present during a handover. */
export function selectBay<T extends Building>(buildings: readonly T[]) {
  for (const bay of bays) {
    for (const building of buildings) {
      if (building.name === bay.name && free(bay, building.surfaces)) return { building, bay }
    }
  }
  return undefined
}
