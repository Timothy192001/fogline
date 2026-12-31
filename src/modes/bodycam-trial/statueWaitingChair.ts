import { Builder, FOOTPRINT, HALL, generator, type Sheet, type Vec } from './asylum.ts'
import type { Surface } from './stoneFigurePlacement.ts'

// Local +Z points out of the seat. Turn the back a little into the aisle so
// the cap and the four feet don't line up when viewed down the corridor.
const yaw = Math.PI - 0.185
const rib = -6.8
const centre = (FOOTPRINT.x + HALL.wall - 0.056) / 2

export function buildWaitingChair(figureZ: number): Sheet {
  const b = new Builder(generator(601))
  const sheet: Sheet = { position: [], normal: [], uv: [], color: [], index: [] }
  b.sheets.set('wood', sheet)
  const { position, normal, uv, color } = sheet
  const grain = generator(312)
  function board(at: Vec, size: Vec, bevel: number, value: number, seat = false) {
    const start = position.length
    b.box('wood', at, size, bevel, value)
    // Each board has a different cut. The bottom half of the atlas is
    // reserved for a continuous wear pattern across the seat slats.
    const u = grain() * 0.48, v = grain() * 0.19

    for (let i = start; i < position.length; i += 3) {
      const x = position[i], y = position[i + 1], z = position[i + 2]
      const j = i / 3 * 2
      if (seat) {
        uv[j] = 0.5 + x * 2.4
        uv[j + 1] = 0.24 + z * 1.14 + (y - at[1]) * 0.5
      } else {
        // Run the grain along the length on each face, including the
        // narrow returns. Map from board space before bending the back.
        const axis = normal[i] ? 0 : normal[i + 1] ? 1 : 2
        let short = (axis + 1) % 3, long = (axis + 2) % 3
        if (size[short] > size[long]) [short, long] = [long, short]
        uv[j] = 0.26 + u + (position[i + short] - at[short]) * 1.18
        uv[j + 1] = 0.65 + v + (position[i + long] - at[long]) * 0.6
      }
      // Dirt at the feet, rubbed edges on the seat lip, arms and cap.
      const light = y < 0.06 ? 0.38 + y * 6 : normal[i + 1] > 0 ? 1.27 : 1
      for (let k = i; k < i + 3; k++) color[k] *= light
    }
  }

  for (const side of [-1, 1]) {
    const x = 0.169 * side
    board([x, 0.21, -0.165], [0.042, 0.42, 0.044], 0.004, 0.88)
    board([x, 0.21, 0.16], [0.039, 0.42, 0.04], 0.004, 0.94)
    board([x, 0.385, 0], [0.026, 0.064, 0.307], 0.003, 0.66)
    board([x, 0.161, 0], [0.019, 0.025, 0.31], 0.003, 0.72)
    // Open arms with a short post set back from the rounded hand-end.
    board([x, 0.528, 0.129], [0.029, 0.185, 0.03], 0.004, 0.91)
    board([x, 0.626, 0.019], [0.05, 0.034, 0.365], 0.009, 1.32)
    board([x, 0.603, 0.129], [0.036, 0.016, 0.062], 0.004, 0.8)
    board([0, 0.387, side * 0.16], [0.307, 0.059, 0.026], 0.003, 0.83)
  }
  board([0, 0.161, -0.024], [0.332, 0.023, 0.019], 0.003, 0.6)
  for (let j = 0; j < 3; j++) {
    board([0, 0.428, -0.084 + j * 0.114], [0.392, 0.03, 0.113], 0.004, 1.06, true)
  }

  // Rake the complete back as one assembly. A recessed field between the
  // stiles gives two thin dark reveals even in the rear three-quarter view.
  const back = position.length
  for (const side of [-1, 1]) {
    board([side * 0.169, 0.622, -0.165], [0.042, 0.419, 0.044], 0.004, 0.98)
  }
  board([0, 0.512, -0.165], [0.313, 0.046, 0.035], 0.004, 0.78)
  board([0, 0.675, -0.165], [0.304, 0.298, 0.022], 0.004, 0.83)
  board([0, 0.805, -0.165], [0.31, 0.021, 0.036], 0.004, 0.64)
  board([0, 0.838, -0.165], [0.398, 0.054, 0.054], 0.01, 1.67)

  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (let i = 0; i < position.length; i += 3) {
    const y = position[i + 1]
    if (i >= back) {
      position[i + 2] -= (y - 0.42) * 0.066
      normal[i + 1] += normal[i + 2] * 0.066
      const length = Math.hypot(normal[i], normal[i + 1], normal[i + 2])
      for (let k = i; k < i + 3; k++) normal[k] /= length
    }
    for (const a of [position, normal]) {
      const x = a[i], z = a[i + 2]
      a[i] = c * x + s * z
      a[i + 2] = c * z - s * x
    }
    position[i] += centre
    position[i + 2] += figureZ - 1.355
  }
  return sheet
}

// A floor triangle must contain the point, not just have a bounding box
// over it. A gap on a diagonal seam can otherwise leave a leg in midair.
function supports(p: ArrayLike<number>, a: number, b: number, c: number, x: number, z: number) {
  const edge = (i: number, j: number) =>
    (p[j] - p[i]) * (z - p[i + 2]) - (p[j + 2] - p[i + 2]) * (x - p[i])
  const u = edge(a, b), v = edge(b, c), w = edge(c, a)
  return Math.abs(u + v + w) > 1e-9 && (Math.min(u, v, w) >= -1e-8 || Math.max(u, v, w) <= 1e-8)
}

export function chairFits(chair: Sheet, figureZ: number, surfaces: readonly Surface[]) {
  let left = Infinity, right = -Infinity, far = Infinity, near = -Infinity, top = 0
  const feet = new Set<number>()
  const xyz = chair.position
  for (let i = 0; i < xyz.length; i += 3) {
    left = Math.min(left, xyz[i])
    right = Math.max(right, xyz[i])
    top = Math.max(top, xyz[i + 1])
    far = Math.min(far, xyz[i + 2])
    near = Math.max(near, xyz[i + 2])
    if (xyz[i + 1] === 0) feet.add(i)
  }
  // Reserve the whole of the stone figure's bay, including its hanging
  // hand, and the projecting shoe at the foot of the ceiling rib.
  if (!feet.size || left <= FOOTPRINT.x || right >= HALL.wall - 0.056 ||
      far <= rib + 0.135 || near >= figureZ - 0.72) return false

  let foundRib = false
  for (const { position: p, index } of surfaces) {
    const n = index?.length ?? p.length / 3
    for (let i = 0; i < n; i += 3) {
      const a = 3 * (index ? index[i] : i)
      const b = 3 * (index ? index[i + 1] : i + 1)
      const c = 3 * (index ? index[i + 2] : i + 2)
      const z0 = Math.min(p[a + 2], p[b + 2], p[c + 2])
      const z1 = Math.max(p[a + 2], p[b + 2], p[c + 2])
      if (z1 < rib - 0.15 || z0 > near + 0.01) continue
      const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c])
      if (x1 < left - 0.01 || x0 > right + 0.01) continue
      const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1])
      const y1 = Math.max(p[a + 1], p[b + 1], p[c + 1])
      if (z0 < rib && z1 > rib && Math.abs(x0 - 2.05) < 0.001 && y0 < 0.1 && y1 > 3) foundRib = true
      if (z1 < far - 0.01 || y0 > top + 0.02) continue
      if (Math.abs(y0) < 0.001 && Math.abs(y1) < 0.001) {
        for (const f of feet) if (supports(p, a, b, c, xyz[f], xyz[f + 2])) feet.delete(f)
      }
      // Allow loose plaster and papers between the legs, never under a foot.
      if (y1 > 0.04) return false
      if (y1 > 0.001) {
        for (let f = 0; f < xyz.length; f += 3) {
          if (xyz[f + 1] === 0 && xyz[f] >= x0 - 0.01 && xyz[f] <= x1 + 0.01 &&
              xyz[f + 2] >= z0 - 0.01 && xyz[f + 2] <= z1 + 0.01) return false
        }
      }
    }
  }
  return foundRib && !feet.size
}

interface Node {
  name: string
  visible: boolean
}

// The stone figure can arrive after the hall or be removed independently.
// Cache even a refused mount so the triangle scan never runs per frame.
export function followFigure<T extends Node & { children: readonly T[] }>(
  mount: (hall: T, figure: T) => (() => void) | undefined,
) {
  let owner: T | undefined, statue: T | undefined
  let remove: (() => void) | undefined
  return (roots: readonly T[]) => {
    const hall = roots.find(o => o.visible && o.name === 'Asylum corridor')
    const figure = hall?.children.find(o => o.visible && o.name === 'Weathered stone figure')
    if (hall === owner && figure === statue) return
    remove?.()
    owner = hall
    statue = figure
    remove = hall && figure ? mount(hall, figure) : undefined
  }
}
