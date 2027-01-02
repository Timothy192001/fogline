// Building-local metres. The stone mount already checked for a full wall,
// floor and unobstructed relief here. Keep the trim inside its tested span.
const corridor = { wall: 2.25, minGap: 0.29, left: -0.61, right: 0.82, from: -6.7, to: -3.38 }
const gallery = { wall: 2.93, minGap: 0.19, left: -0.56, right: 0.57, from: -9.08, to: -7.64 }
type Bay = typeof corridor
interface Mount {
  name: string
  visible: boolean
  position: { x: number; y: number; z: number }
}
interface Hall extends Mount { children: readonly Mount[] }

const lip = 0.088
const bottom = 1.245, top = 2.485

/** The hall may stream in first, and two halls can overlap for a frame.
 * Watch the actual carving, including replacement on the same parent. */
export function followFigure<T extends Hall>(attach: (hall: T, bay: Bay, z: number) => () => void) {
  let owner: T | undefined, figure: Mount | undefined, at = 0
  let detach: (() => void) | undefined
  function clear() {
    detach?.()
    detach = owner = figure = undefined
  }
  return (roots: readonly T[]) => {
    for (const hall of roots) {
      if (!hall.visible) continue
      const bay = hall.name === 'Asylum corridor' ? corridor : hall.name === 'Asylum' ? gallery : undefined
      if (!bay) continue
      for (const child of hall.children) {
        if (!child.visible || child.name !== 'Weathered stone figure') continue
        const { x, y, z } = child.position
        const gap = bay.wall - x
        if (!(gap >= bay.minGap && gap <= 0.32 && y === 0 &&
          z + bay.left - lip > bay.from && z + bay.right + lip < bay.to)) continue
        if (owner === hall && figure === child && at === z) return
        clear()
        detach = attach(hall, bay, z)
        owner = hall
        figure = child
        at = z
        return
      }
    }
    clear()
  }
}

// Local +Z is towards the viewer. The upper strip of the map is reserved
// for the moulding and bars, so all the joinery shares the glazing draw.
export const size = 512, glassRows = 480
export function windowMesh({ left, right }: Bay) {
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
  type Point = [number, number, number]
  function face(a: Point, b: Point, c: Point, d: Point, value: number, glass = false) {
    const start = position.length / 3
    const vertical = Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0])
    for (const p of [a, b, c, d]) {
      position.push(...p)
      if (glass) {
        uv.push((p[0] - left) / (right - left), (p[1] - bottom) / (top - bottom) * glassRows / size)
        color.push(1, 1, 1)
      } else {
        const u = vertical ? (p[1] - bottom + lip) / (top - bottom + 2 * lip) :
          (p[0] - left + lip) / (right - left + 2 * lip)
        uv.push(Math.min(1, u), (p === a || p === b ? 487 : 505) / size)
        color.push(value, value * 0.87, value * 0.7)
      }
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  face([left, bottom, 0.009], [right, bottom, 0.009], [right, top, 0.009], [left, top, 0.009], 1, true)

  // Trace mitred rings from the putty through two worn beads back to
  // plaster. Separate faces retain sharp edges in a grazing flashlight.
  function ring(w: number, depth: number): Point[] {
    return [[left - w, bottom - w, depth], [right + w, bottom - w, depth],
      [right + w, top + w, depth], [left - w, top + w, depth]]
  }
  let inner = ring(0, 0.009)
  for (const [width, depth, tint] of [
    [0.009, 0.022, 0.065], [0.015, 0.026, 0.25], [0.019, 0.021, 0.085],
    [0.032, 0.021, 0.052], [0.041, 0.041, 0.14], [0.061, 0.041, 0.165],
    [0.068, 0.035, 0.24], [0.068, 0.003, 0.055],
  ]) {
    const outer = ring(width, depth)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face(outer[i], outer[j], inner[j], inner[i], tint)
    }
    inner = outer
  }

  // A narrow sill with a broken profile, and two reinforcing saddle bars.
  function rail(x0: number, x1: number, y: number, h: number, back: number, depth: number, tint: number) {
    const a: Point = [x0, y, depth], b: Point = [x1, y, depth]
    const c: Point = [x1, y + h, depth], d: Point = [x0, y + h, depth]
    const e: Point = [x0, y, back], f: Point = [x1, y, back]
    const g: Point = [x1, y + h, back], k: Point = [x0, y + h, back]
    face(a, b, c, d, tint)
    face(b, f, g, c, tint * 0.5)
    face(e, a, d, k, tint * 0.5)
    face(d, c, g, k, tint * 1.35)
    face(e, f, b, a, tint * 0.3)
  }
  rail(left - lip, right + lip, 1.169, 0.041, 0.004, 0.074, 0.215)
  rail(left - 0.083, right + 0.083, 1.21, 0.009, 0.005, 0.069, 0.30)
  for (const row of [1, 2]) rail(left - 0.006, right + 0.006, bottom + row * (top - bottom) / 5 - 0.01,
    0.02, 0.01, 0.024, row === 1 ? 0.39 : 0.24)
  return { position, color, uv, index }
}

// Bake the fine lead into the mipmapped albedo. At approach distance a
// came is only a pixel wide. Thin intersecting strips alias as the camera
// rolls, and lose whole diamonds when the phone drops resolution.
export function windowFinish() {
  const pixels = new Uint8ClampedArray(size * size * 4)
  let seed = 793
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  const dirt = new Float32Array(size * size)
  for (let step = 64; step >= 2; step /= 2) {
    const n = size / step + 1
    const grid = Float32Array.from({ length: n * n }, random)
    const weight = (step / 64) ** 0.34
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / step) * n, v = y % step / step
      for (let x = 0; x < size; x++) {
        const i = row + Math.floor(x / step), u = x % step / step
        const a = grid[i] + u * (grid[i + 1] - grid[i])
        const b = grid[i + n] + u * (grid[i + n + 1] - grid[i + n])
        dirt[y * size + x] += (a + v * (b - a) - 0.5) * weight
      }
    }
  }
  // Two sloping families of lead meet at little pools of solder. Index
  // the panes in the same diagonal coordinates to contain the chalking.
  const halfWidth = 0.027
  for (let i = 0; i < dirt.length; i++) {
    const x = i % size, y = Math.floor(i / size)
    const u = 6 * (x + 0.5) / size, v = 5 * (y + 0.5) / glassRows
    const a = u + v, b = u - v
    const da = Math.abs(a - Math.round(a)), db = Math.abs(b - Math.round(b))
    const line = Math.min(da, db), joint = da * da + db * db < 0.006
    const upright = Math.abs(u - 5)
    const speckle = random() - 0.5
    const stain = dirt[i] + speckle * 0.38
    const run = dirt[Math.floor(y / 6) * size + x]
    let tone: number, green: number, blue: number
    if (y >= glassRows) {
      tone = 202 + 63 * stain + 55 * dirt[(y % 4) * size + x]
      green = 0.99
      blue = 0.95
    } else if (upright < 0.041) {
      // The narrow upright at the raised hand survives longer than
      // the diagonal web as the light moves down onto the sill.
      tone = (157 - 1350 * upright + stain * 72) * (1 - 0.12 * v)
      green = 0.94
      blue = 0.8
    } else if (line < halfWidth || joint) {
      const ridge = joint ? 1 : 1 - line / halfWidth
      const tarnish = Math.max(0.42, 1 - 0.18 * Math.max(0, v - 1.2))
      tone = (74 + ridge * 76 + 63 * stain) * tarnish * (stain < -0.43 ? 0.48 : 1)
      green = 0.97
      blue = 0.88
    } else {
      const col = Math.floor(a) + Math.floor(b) + 1
      const row = Math.floor(a) - Math.floor(b)
      const cloud = col === 11 && (row === 4 || row === 6) ? 90 :
        col === 10 && row === 5 ? 64 : col === 2 && row === 7 ? 34 : 0
      const crust = Math.max(0, 1 - 12 * (line - halfWidth))
      tone = 5 + 6 * stain + 5 * run + crust * (16 + 26 * stain)
        + cloud * Math.max(0.04, 0.88 + 0.85 * stain + 0.52 * run - crust)
      green = 1.01
      blue = cloud ? 0.77 : 0.95
    }
    pixels[4 * i] = tone
    pixels[4 * i + 1] = tone * green
    pixels[4 * i + 2] = tone * blue
    pixels[4 * i + 3] = 255
  }
  return new Uint8Array(pixels.buffer)
}
