import { Builder, generator, type Vec } from '../../asylum.ts'
import { doors, rails, walls, type Run } from './layout.ts'
import { dressRooms, lampshade } from './details.ts'

const right = Math.PI / 2
export const signs = ['EXAMINATION', 'TREATMENT', 'RECORDS', 'STAIR  II   ↓', 'DANGER', 'GALLERY', '02', 'KEEP OUT']
export type Card = { cell: number, at: Vec, yaw: number, width: number, height: number, flat: boolean }
export const windows = [
  [2, -13.79, 0], [-5.79, -7, right], [-5.79, -3.56, right],
  [-1.12, -13.79, 0], [7, -13.79, 0],
] as const

export function buildUpperWard(seed = 1038) {
  const random = generator(seed)
  const b = new Builder(random), lit = new Builder(random), gate = new Builder(random)
  const cards: Card[] = []
  function card(cell: number, at: Vec, yaw: number, width: number, height: number, flat = false) {
    cards.push({ cell, at, yaw, width, height, flat })
  }
  function plaque(cell: number, x: number, y: number, z: number, yaw: number, w = 1.22) {
    b.place([x, y, z], yaw, () => b.box('wood', [0, 0, -0.028], [w + 0.06, 0.286, 0.048], 0.008, 2))
    card(cell, [x, y, z], yaw, w, 0.238)
  }
  // Floor over the lower ward: offset the finish by 3 mm from its existing roof.
  function floor(x0: number, x1: number, z0: number, z1: number) {
    b.box('floor', [(x0 + x1) / 2, -0.097, (z0 + z1) / 2], [x1 - x0, 0.2, z1 - z0])
  }
  floor(-6, 3.87, -14, 0)
  floor(3.87, 10, -8.72, 0)
  b.box('ceiling', [2, 3.69, -7], [16, 0.22, 14])
  function along([x0, x1, z0, z1]: Run, draw: (width: number) => void) {
    const width = x1 - x0 + z1 - z0
    b.place([(x0 + x1) / 2, 0, (z0 + z1) / 2], x0 === x1 ? right : 0, () => draw(width))
  }
  for (const wall of walls) along(wall, width => {
    b.box('wall', [0, 1.79, 0], [width, 3.58, 0.2])
    const faces = wall[2] === -0.1 || wall[0] === 9.9 ? [-1] :
      wall[2] === -13.9 || wall[0] === -5.9 ? [1] : [-1, 1]
    for (const side of faces) {
      const boards = Math.ceil(width / 0.84)
      const pitch = width / boards
      b.box('wood', [0, 0.54, 0.117 * side], [width, 1.08, 0.035], 0, 1.3)
      for (let i = 0; i < boards; i++) {
        const x = (i + 0.5) * pitch - width / 2
        b.box('wood', [x, 0.57, 0.143 * side], [pitch - 0.07, 0.849, 0.02], 0, 0.53)
        b.box('wood', [x, 0.57, 0.153 * side], [pitch - 0.137, 0.776, 0.023], 0, 1.65)
      }
      for (const [y, h, depth, shade] of [[0.08, 0.14, 0.09, 0.7], [1.04, 0.06, 0.071, 0.55],
        [1.11, 0.08, 0.1, 2.3], [3.43, 0.086, 0.058, 1.8], [3.53, 0.109, 0.098, 1]]) {
        b.box('wood', [0, y, (0.099 + depth / 2) * side], [width, h, depth], 0, shade)
      }
    }
  })
  doors.forEach((door, i) => along(door, width => {
    // Keep both external thresholds flush on the outside.
    const depth = i < 2 ? 0.2 : 0.375
    b.box('wall', [0, 3.19, 0], [width, 0.78, 0.2])
    b.box('wood', [0, 2.79, 0], [width, 0.14, depth], 0.012, 2)
    b.box('wood', [0, 2.36, 0], [width, 0.086, depth], 0.01, 2)
    b.box('glass', [0, 2.56, 0], [width, 0.36, 0.027])
    for (let k = -3; k <= 3; k++) b.box('iron', [k * 0.201, 2.56, 0], [0.024, 0.39, 0.081], 0, 2.8)
    for (const s of [-1, 1]) {
      const x = s * (width / 2 - 0.048)
      b.box('wood', [x, 1.39, 0], [0.102, 2.78, depth], 0.009, 1.8)
      b.box('wood', [x, 0.177, 0], [0.16, 0.354, depth], 0, 0.72)
    }
    b.box('iron', [0, 0.008, 0], [width, 0.011, depth], 0, 2)
  }))
  // A detachable stop. Integration can hide this one batch once a stair exists.
  for (const s of [-1, 1]) {
    const z = -7 + 0.444 * s
    gate.box('wood', [9.9, 1.155, z], [0.095, 2.31, 0.88])
    gate.box('wood', [9.844, 0.58, z], [0.04, 0.86, 0.67], 0.013, 2)
    gate.box('glass', [9.844, 1.71, z], [0.04, 0.91, 0.67])
    for (let i = -2; i <= 2; i++) gate.box('iron', [9.817, 1.71, z + i * 0.119], [0.03, 0.91, 0.024], 0, 3)
    gate.box('iron', [9.81, 1.08, z - s * 0.3], [0.099, 0.25, 0.057], 0.01, 3)
  }
  plaque(0, 0.648, 2.581, -3, right)
  plaque(1, 0.648, 2.581, -11, right)
  plaque(2, 3.352, 2.581, -3, -right)
  plaque(3, 9.787, 2.581, -7, -right)
  plaque(5, 2, 2.581, -0.213, Math.PI)
  plaque(6, 2, 3.082, -13.74, 0, 0.49)

  for (const [x, z, yaw] of windows) {
    b.place([x, 0, z], yaw, () => {
      for (const s of [-1, 1]) {
        b.box('wood', [0.93 * s, 1.99, 0.043], [0.119, 1.93, 0.095], 0.009, 2.7)
        b.box('wood', [0, 1.99 + 0.876 * s, 0.058], [2.1, 0.121, 0.151], 0.01, 2.7)
      }
      for (let i = -4; i <= 4; i++) {
        const dx = i * 0.194
        b.tube('iron', [dx, 1.15, 0.072], [dx, 2.86, 0.072], 0.023)
        for (const y of [1.49, 2.48]) b.box('iron', [dx, y, 0.072], [0.066, 0.072, 0.069], 0, 2)
      }
      for (const y of [1.49, 2.48]) b.box('iron', [0, y, 0.07], [1.84, 0.044, 0.029])
      b.box('wood', [0, 2, 0.034], [1.79, 0.057, 0.042], 0, 2.2)
    })
    card(8, [x, 2, z], yaw, 1.84, 1.74)
    if (x !== 7) card(9, [x + 1.9 * Math.sin(yaw), 0.009, z + 1.9 * Math.cos(yaw)], yaw, 2.56, 3.69, true)
  }
  for (const [x, z, yaw] of [[0.57, -1.14, right], [3.43, -4.83, -right],
    [0.57, -9.23, right], [5.2, -5.72, Math.PI], [-4.79, -8.28, 0]]) {
    const ox = x + Math.sin(yaw) * 0.284, oz = z + Math.cos(yaw) * 0.284
    b.place([x, 2.09, z], yaw, () => {
      b.box('iron', [0, -0.16, 0.032], [0.134, 0.48, 0.09], 0.018, 2)
      b.tube('iron', [0, -0.317, 0], [0, -0.227, 0.284], 0.027)
      b.tube('iron', [0, -0.25, 0.284], [0, -0.093, 0.284], 0.045, 0.144, 12, 2)
      b.tube('iron', [0, 0.138, 0.284], [0, 0.151, 0.284], 0.184, 0.184, 16)
    })
    lampshade(lit, [ox, 2, oz], 0.14, 0.18)
    card(10, [x, 2.18, z], yaw, 1.64, 2.42)
  }
  card(10, [5.76, 0.015, -3.93], 0, 2.69, 2.69, true)
  card(10, [6.8, 0.841, -3.89], 0, 0.86, 0.69, true)
  for (const run of rails) along(run, width => {
    const count = Math.ceil(width / 0.158)
    for (let i = 0; i <= count; i++) {
      const x = width * (i / count - 0.5)
      if (i % 8 === 0 || i === count) {
        b.box('wood', [x, 0.59, 0], [0.133, 1.18, 0.133], 0.009, 1.7)
        b.box('iron', [x, 1.187, 0], [0.161, 0.066, 0.161], 0, 3)
      } else {
        b.tube('iron', [x, 0.1, 0], [x, 1.04, 0], 0.024, 0.024, 6, 2)
        b.box('iron', [x, 0.54, 0], [0.061, 0.114, 0.061], 0, 2)
      }
    }
    for (const y of [0.09, 0.99, 1.071]) b.box('wood', [0, y, 0], [width, 0.084, 0.148], 0.009, 2)
  })
  plaque(4, 3.423, 0.69, -10.32, -right)
  plaque(7, 5.01, 0.7, -8.27, 0)
  // Exposed lath, torn plaster, snapped joists and a fallen diagonal beam.
  for (const [x, z, span] of [[6.4, -11.1, 4.45], [1.8, -5.6, 1.9], [-2.8, -1.3, 1.38]]) {
    b.box('iron', [x, 3.575, z], [span, 0.02, span * 0.64], 0, 0.19)
    for (let i = -7; i <= 7; i++) {
      const dz = z + span * i * 0.04
      const length = span * (0.47 + random() * 0.53)
      b.box('wood', [x + (span - length) * 0.5, 3.54, dz], [length, 0.06, span * 0.028], 0, 1.74)
      const w = span * (0.04 + random() * 0.25)
      b.place([x - span / 2 + w * 0.38, 3.493, dz], 0, () =>
        b.box('ceiling', [0, 0, 0], [w, 0.076, span * 0.052], 0, 1.8), -random() * 0.4)
    }
  }
  for (let i = 0; i < 27; i++) {
    const length = 0.32 + random() * 1.21
    b.place([3.84, -0.111, -13.61 + i * 0.181], 0, () =>
      b.box('wood', [length / 2, 0, 0], [length, 0.147, 0.169], 0, 2.1), random() * 0.088)
  }
  b.place([6.72, 1.56, -11.12], 0.51, () => b.box('wood', [0, 0, 0], [6.3, 0.28, 0.27], 0.019, 2), -0.51)
  for (let i = 0; i < 108; i++) {
    const x = i < 64 ? 2.77 + random() * 0.97 : 3.61 + random() * 5.72
    const z = i < 64 ? -13.52 + random() * 5.83 : -8.47 + random() * 0.69
    b.place([x, 0.015, z], random() * 3, () =>
      b.box('ceiling', [0, 0, 0], [0.04 + random() * 0.21, 0.037, 0.035 + random() * 0.09], 0, 1.56), random() * 0.4)
  }
  dressRooms(b, lit, random)
  return { solid: b.sheets, lamps: lit.sheets, gate: gate.sheets, cards }
}
