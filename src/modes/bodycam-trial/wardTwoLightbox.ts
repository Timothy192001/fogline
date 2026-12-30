import { Builder, FOOTPRINT, generator, HALL } from './asylum.ts'

export interface BaseBounds { minX: number; maxX: number; minZ: number; maxZ: number }

// The shelf sits below the dado rail. X runs along the shelf toward the
// entrance, +Z out into the room, with the origin on the upper back edge.
export const shelfHeight = 0.49
export const lens = { width: 0.674, height: 0.38, y: 0.236 }
const width = 0.76

function recess(name: string) {
  if (name === 'Asylum corridor') {
    return {
      back: HALL.wall - 0.016, path: FOOTPRINT.x, end: -2.45, start: -6.7,
      length: 1.04, depth: 0.43, thickness: 0.13, angle: 0.33,
    }
  }
  // The gallery has a deeper wainscot and a bench starting at -6.9.
  if (name === 'Asylum') {
    return {
      back: 2.807, path: 2.66, end: -6.9, start: -9.1,
      length: 0.84, depth: 0.12, thickness: 0.078, angle: 0,
    }
  }
}

export function fitShelf(name: string, base: BaseBounds) {
  const bay = recess(name)
  if (!bay) return
  const { back, path, start, end, length, depth, thickness, angle } = bay
  const { minX, maxX, minZ, maxZ } = base
  const z = maxZ + 0.08 + length / 2
  if (!(minX >= path && minX < maxX && maxX <= back && minZ >= start && minZ < maxZ &&
      z + length / 2 <= end - 0.06 && back - depth >= path + 0.02)) return
  // Account for the turned lid's rear corner as well as the aisle edge.
  const reach = (width * Math.sin(angle) + thickness * Math.cos(angle)) / 2
  const centre = depth - reach - 0.012
  if (centre - reach < 0.012) return
  return { back, z, length, depth, thickness, angle, centre }
}
export type Shelf = NonNullable<ReturnType<typeof fitShelf>>

// One static iron batch. Tints are linear, from the tarred seams to the
// rubbed steel along the edge of the tray.
export function lightboxMetal({ length, depth, thickness, angle, centre }: Shelf) {
  const b = new Builder(generator(2))
  function part(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, edge = 0.003) {
    b.box('iron', [x, y, z], [w, h, d], edge, tint)
  }
  part(0.058, 0, -0.015, (depth - 0.006) / 2, length, 0.03, depth - 0.006, 0.005)
  part(0.105, 0, -0.029, depth - 0.008, length - 0.004, 0.034, 0.016)
  for (const side of [-1, 1]) {
    const x = side * length * 0.34
    part(0.04, x, -0.151, 0.018, 0.06, 0.244, 0.036)
    part(0.045, x, -0.047, depth * 0.46, 0.046, 0.034, depth * 0.88)
    b.tube('iron', [x, -0.226, 0.031], [x, -0.056, depth * 0.82], 0.013, 0.013, 8, 0.075)
    for (const y of [-0.104, -0.25]) part(0.17, x, y, 0.039, 0.014, 0.014, 0.009)
  }

  b.place([0, 0, centre], angle, () => {
    const front = thickness / 2
    part(0.16, 0, 0.239, -0.012, 0.74, 0.446, thickness - 0.024, 0.009)
    // Rubber gasket behind the recessed glass, rolled sill and overhanging hood.
    part(0.005, 0, lens.y, front - 0.022, 0.71, 0.414, 0.008)
    part(0.115, 0, 0.029, front - 0.015, 0.744, 0.025, 0.025)
    part(0.015, 0, 0.474, 0, width, 0.084, thickness, 0.006)
    part(0.028, 0, 0.435, front - 0.004, width - 0.002, 0.012, 0.01)
    for (const side of [-1, 1]) {
      part(0.026, side * 0.27, 0.008, 0, 0.082, 0.016, thickness * 0.7)
      const x = side * 0.358
      part(0.135, x, lens.y, front - 0.014, 0.029, 0.392, 0.022, 0.004)
      for (const y of [0.064, 0.408]) {
        b.tube('iron', [x, y, front - 0.004], [x, y, front], 0.009, 0.006, 10, 0.22)
        part(0.018, x, y, front - 0.002, 0.01, 0.01, 0.002)
      }
      // Stamped cooling slots in the return on each end.
      for (let i = 0; i < 5; i++) {
        part(0.009, side * 0.37, 0.31 + i * 0.018, -0.011, 0.002, 0.008, thickness * 0.49)
      }
    }
  })
  return b.sheets.get('iron')!
}

interface Node { name: string; visible: boolean }

// The ward can already be in the scene when its carving arrives. Follow
// both identities, measuring only once per installation.
export function followFigure<F extends Node, T extends Node & { children: readonly F[] }>(
  measure: (figure: F) => BaseBounds | undefined,
  mount: (hall: T, shelf: Shelf) => () => void,
) {
  let current: T | undefined
  let statue: F | undefined
  let remove: (() => void) | undefined
  function sync(halls: readonly T[]) {
    let hall: T | undefined, figure: F | undefined
    for (const child of halls) {
      if (!child.visible || (child.name !== 'Asylum corridor' && child.name !== 'Asylum')) continue
      figure = child.children.find(item => item.visible && item.name === 'Weathered stone figure')
      if (figure) {
        hall = child
        break
      }
    }
    if (hall === current && figure === statue) return
    remove?.()
    remove = undefined
    current = hall
    statue = figure
    if (!hall || !figure) return
    const base = measure(figure)
    const shelf = base && fitShelf(hall.name, base)
    if (shelf) remove = mount(hall, shelf)
  }
  return sync
}
