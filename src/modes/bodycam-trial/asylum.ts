// Asylum layout and mesh data. Metres and radians, Y up, the player starts
// looking down -Z. No three import, so node can test it.

/** Where the player may stand. Same as the scaffold corridor, which the
 * zombies' own walkable area was measured from. */
export const FOOTPRINT = { x: 1.68, near: 4.2, far: -7.2 } as const

export const HALL = {
  wall: 2.25, // inner face, either side of the centre line
  height: 3.5,
  near: 5,
  far: -8, // the double doors
  end: -19, // the wing beyond them, out of reach
  dado: 1.12,
} as const

/** Wall lamps. `side` is the wall, -1 for left. */
export const LAMPS = [
  { side: -1, z: -5.6, power: 1.7, faulty: false },
  { side: 1, z: -3.25, power: 1.35, faulty: true },
  { side: -1, z: 3.4, power: 1.5, faulty: false },
] as const

export interface Opening { at: number; width: number; height: number }

/** Side doors, by wall. `ajar` is how far the leaf has swung into the room. */
export const DOORS = [
  { side: -1, at: -3.9, width: 0.96, height: 2.15, ajar: 1.15, boarded: false },
  { side: -1, at: -0.1, width: 0.96, height: 2.15, ajar: 0, boarded: false },
  { side: 1, at: 0.7, width: 0.96, height: 2.15, ajar: 0, boarded: true },
  { side: 1, at: 3.55, width: 0.96, height: 2.15, ajar: 0, boarded: false },
  { side: -1, at: -11.4, width: 0.96, height: 2.15, ajar: 0, boarded: false },
  { side: 1, at: -14.2, width: 0.96, height: 2.15, ajar: 0, boarded: false },
] as const
const ROOM = { x: -4.7, near: -2.7, far: -5.1 } as const
export const RIBS = [2.1, -2.35, -6.8, -9.6, -13, -17] as const

/** Hold a body inside the footprint. Returns true if a wall took some speed. */
export function confine(position: { x: number; z: number }, velocity: { x: number; z: number }): boolean {
  const x = Math.min(FOOTPRINT.x, Math.max(-FOOTPRINT.x, position.x))
  const z = Math.min(FOOTPRINT.near, Math.max(FOOTPRINT.far, position.z))
  const hit = x !== position.x || z !== position.z
  if (x !== position.x) velocity.x = 0
  if (z !== position.z) velocity.z = 0
  position.x = x
  position.z = z
  return hit
}

/** Brightness of a failing lamp, 0.25 to 1. Two quick sags in each cycle and
 * never more, to stay well under three flashes a second. */
export function flicker(time: number): number {
  const t = ((time % 6.7) + 6.7) % 6.7
  const sag = (at: number, width: number) => Math.max(0, 1 - Math.abs(t - at) / width)
  return 0.94 + 0.06 * Math.sin(time * 9) - 0.6 * Math.max(sag(4.1, 0.12), 0.8 * sag(4.75, 0.2))
}

export function generator(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seamless RGBA turbulence: three independent fields, each stretched to the
 * full range. Peeling, damp and cracks all read from this one texture. */
export function decayNoise(side = 256): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(side * side * 4).fill(255)
  const random = generator(0x5a11)
  for (let channel = 0; channel < 3; channel++) {
    const field = new Float32Array(side * side)
    for (let cells = 4, weight = 1; cells <= side / 4; cells *= 2, weight *= 0.55) {
      const lattice = Float32Array.from({ length: cells * cells }, random)
      for (let y = 0; y < side; y++) {
        const v = y * cells / side, j = Math.floor(v), fy = (v - j) ** 2 * (3 - 2 * (v - j))
        for (let x = 0; x < side; x++) {
          const u = x * cells / side, i = Math.floor(u), fx = (u - i) ** 2 * (3 - 2 * (u - i))
          const k = (i + 1) % cells, l = (j + 1) % cells
          const top = lattice[j * cells + i] * (1 - fx) + lattice[j * cells + k] * fx
          const low = lattice[l * cells + i] * (1 - fx) + lattice[l * cells + k] * fx
          field[y * side + x] += weight * (top * (1 - fy) + low * fy)
        }
      }
    }
    let least = Infinity, most = -Infinity
    for (const f of field) { least = Math.min(least, f); most = Math.max(most, f) }
    field.forEach((f, i) => { pixels[i * 4 + channel] = Math.round(255 * (f - least) / (most - least)) })
  }
  return pixels
}

/** Solid rectangles of a wall left around its doorways. */
export function wallPanels(from: number, to: number, height: number, openings: readonly Opening[]) {
  const panels: { from: number; to: number; bottom: number; top: number }[] = []
  let at = from
  for (const o of [...openings].sort((a, b) => a.at - b.at)) {
    const a = o.at - o.width / 2, b = o.at + o.width / 2
    if (a < at || b > to) continue
    if (a > at) panels.push({ from: at, to: a, bottom: 0, top: height })
    if (o.height < height) panels.push({ from: a, to: b, bottom: o.height, top: height })
    at = b
  }
  if (at < to) panels.push({ from: at, to, bottom: 0, top: height })
  return panels
}

export type Surface = 'wall' | 'ceiling' | 'floor' | 'wood' | 'iron' | 'glass' | 'paper'
export type Vec = readonly [number, number, number]
/** One mesh per surface. UVs are in metres. */
export interface Sheet {
  position: number[]; normal: number[]; uv: number[]; color: number[]; index: number[]
  /** Which vertices belong to the leaves of side doors, for anything that moves them. */
  leaves?: Leaves[]
}
/** `door` indexes DOORS. Vertices run up to but not including `to`. */
export interface Leaves { door: number; from: number; to: number }
type Move = (p: Vec, direction: boolean) => Vec

/** Collects every solid of one surface into one draw call. */
export class Builder {
  readonly sheets = new Map<Surface, Sheet>()
  private move: Move = p => p
  private readonly random: () => number
  constructor(random: () => number) { this.random = random }

  /** Draw a part in its own space: turned about its origin, then moved. */
  place(at: Vec, yaw: number, draw: () => void, roll = 0) {
    const outer = this.move
    const c = Math.cos(yaw), s = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll)
    this.move = ([x, y, z], direction) => {
      const rx = x * cr - y * sr, ry = x * sr + y * cr
      const turned: Vec = [rx * c + z * s, ry, z * c - rx * s]
      return outer(direction ? turned : [turned[0] + at[0], turned[1] + at[1], turned[2] + at[2]], direction)
    }
    try { draw() } finally { this.move = outer }
  }

  private sheet(surface: Surface): Sheet {
    let s = this.sheets.get(surface)
    if (!s) this.sheets.set(surface, s = { position: [], normal: [], uv: [], color: [], index: [] })
    return s
  }

  private vertex(s: Sheet, p: Vec, n: Vec, u: number, v: number, tint: number) {
    s.position.push(...this.move(p, false))
    s.normal.push(...this.move(n, true))
    s.uv.push(u, v)
    s.color.push(tint, tint, tint)
    return s.position.length / 3 - 1
  }

  /** A bevel shares its corners with the faces, so the edge shades as rounded
   * and catches the light. */
  box(surface: Surface, centre: Vec, size: Vec, bevel = 0, tint = 1) {
    const s = this.sheet(surface)
    const wood = surface === 'wood'
    const shade = wood ? tint * (0.8 + 0.4 * this.random()) : tint
    const du = wood ? 4 * this.random() : 0, dv = wood ? 4 * this.random() : 0
    const grain = size.indexOf(Math.max(...size))
    const b = Math.min(bevel, ...size.map(d => d * 0.45))
    // corner[axis][signs] is the vertex of that axis' face at that corner.
    const corner: number[][] = []
    for (let axis = 0; axis < 3; axis++) {
      const list: number[] = []
      for (let k = 0; k < 8; k++) {
        const sign = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]
        const p = sign.map((g, i) => centre[i] + g * (size[i] / 2 - (i === axis ? 0 : b))) as unknown as Vec
        const n = sign.map((g, i) => i === axis ? g : 0) as unknown as Vec
        let [u, v] = axis === 0 ? [p[2], p[1]] : axis === 1 ? [p[0], p[2]] : [p[0], p[1]]
        const across = axis === 0 ? 2 : 0
        if (wood && grain === across) [u, v] = [v, u]
        list.push(this.vertex(s, p, n, u + du, v + dv, shade))
      }
      corner.push(list)
    }
    const face = (a: number, c: number, d: number, e: number, flip: boolean) =>
      s.index.push(...(flip ? [a, d, c, c, d, e] : [a, c, d, c, e, d]))
    for (let axis = 0; axis < 3; axis++) {
      const i = 1 << (axis + 1) % 3, j = 1 << (axis + 2) % 3, k = 1 << axis
      face(corner[axis][k], corner[axis][k | i], corner[axis][k | j], corner[axis][k | i | j], false)
      face(corner[axis][0], corner[axis][i], corner[axis][j], corner[axis][i | j], true)
      if (!b) continue
      // The four edges that run along this axis, between the other two faces.
      const f = (axis + 1) % 3, g = (axis + 2) % 3
      for (const q of [0, i, j, i | j]) {
        face(corner[f][q], corner[g][q], corner[f][q | k], corner[g][q | k], q === i || q === j)
      }
    }
    if (!b) return
    for (let q = 0; q < 8; q++) {
      const even = ((q & 1) + (q >> 1 & 1) + (q >> 2 & 1)) % 2 === 0
      const [x, y, z] = [corner[0][q], corner[1][q], corner[2][q]]
      s.index.push(...(even ? [x, z, y] : [x, y, z]))
    }
  }

  /** Open-ended pipe, or a cone if the ends differ. */
  tube(surface: Surface, from: Vec, to: Vec, radius: number, end = radius, sides = 8, tint = 1) {
    const s = this.sheet(surface)
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
    const length = Math.hypot(...d)
    if (!length) return
    const w = d.map(v => v / length)
    // Any direction not parallel to the pipe will do.
    const up = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const raw = cross(up, w), size = Math.hypot(...raw), a = raw.map(v => v / size), c = cross(w, a)
    for (let i = 0; i <= sides; i++) {
      const t = 2 * Math.PI * i / sides, x = Math.cos(t), y = Math.sin(t)
      const n: Vec = [a[0] * x + c[0] * y, a[1] * x + c[1] * y, a[2] * x + c[2] * y]
      const ring = (p: Vec, r: number, v: number) =>
        this.vertex(s, [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, t * radius, v, tint)
      const p = ring(from, radius, 0)
      ring(to, end, length)
      if (i < sides) s.index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3)
    }
  }
}

/** Panelled leaf. Hinged at the origin and reaching along +X. */
function leaf(b: Builder, width: number, height: number, glazed: boolean) {
  const t = 0.045, stile = 0.11, y = height / 2
  b.box('wood', [width / 2, y, 0], [width - 0.02, height - 0.02, t * 0.4], 0, 0.75)
  for (const x of [stile / 2, width - stile / 2]) b.box('wood', [x, y, 0], [stile, height, t], 0.006)
  const rails = [0.11, height * 0.36, height * 0.52, height - 0.07]
  rails.forEach((r, i) => b.box('wood', [width / 2, r, 0], [width - 2 * stile, i ? 0.13 : 0.22, t], 0.006))
  const inner = width - 2 * stile
  b.box('wood', [width / 2, height * 0.22, 0], [inner - 0.09, height * 0.17, t * 0.75], 0.012, 0.9)
  const low = rails[2] + 0.065, high = rails[3] - 0.065
  if (glazed) {
    b.box('glass', [width / 2, (low + high) / 2, 0], [inner, high - low, t * 0.5])
    b.box('wood', [width / 2, (low + high) / 2, 0], [0.028, high - low, t * 0.85], 0.005)
    for (const k of [1, 2]) b.box('wood', [width / 2, low + (high - low) * k / 3, 0], [inner, 0.028, t * 0.85], 0.005)
  } else {
    b.box('wood', [width / 2, (low + high) / 2, 0], [inner - 0.09, high - low - 0.09, t * 0.75], 0.012, 0.9)
  }
  for (const side of [-1, 1]) {
    b.box('iron', [width - stile / 2, height * 0.45, side * t * 0.6], [0.05, 0.2, 0.012], 0.003)
    b.tube('iron', [width - stile / 2, height * 0.46, side * t * 0.5], [width - stile / 2, height * 0.46, side * 0.085], 0.012, 0.026, 8, 1.6)
  }
}

/** Bare ward bedstead. Origin under its middle, length along X. */
function bedstead(b: Builder) {
  const long = 0.95, wide = 0.42, deck = 0.46
  for (const [x, top] of [[-long, 1.02], [long, 0.8]]) {
    for (const z of [-wide, wide]) b.tube('iron', [x, 0, z], [x, top, z], 0.019)
    for (const y of [top, deck]) b.tube('iron', [x, y, -wide], [x, y, wide], 0.017)
    for (let i = 1; i < 6; i++) {
      const z = wide * (i / 3 - 1)
      b.tube('iron', [x, deck, z], [x, top, z], 0.009, 0.009, 6)
    }
  }
  for (const z of [-wide, wide]) b.box('iron', [0, deck, z], [long * 2, 0.045, 0.025])
  for (let i = 1; i < 14; i++) {
    const x = long * (i / 7 - 1)
    b.box('iron', [x, deck, 0], [0.022, 0.006, wide * 2])
  }
  for (let i = 1; i < 6; i++) b.box('iron', [0, deck + 0.004, wide * (i / 3 - 1)], [long * 2, 0.005, 0.02])
}

function radiator(b: Builder, side: number, z: number) {
  for (let i = 0; i < 9; i++) {
    b.box('iron', [side * 2.09, 0.43, z + (i - 4) * 0.085], [0.13, 0.62, 0.055], 0.022, 1.25)
  }
  for (const y of [0.18, 0.68]) b.tube('iron', [side * 2.09, y, z - 0.4], [side * 2.09, y, z + 0.4], 0.024)
  b.tube('iron', [side * 2.09, 0.18, z + 0.36], [side * 2.09, 0.18, z + 0.5], 0.014)
  b.tube('iron', [side * 2.09, 0, z + 0.5], [side * 2.09, 0.2, z + 0.5], 0.014)
}

/** The whole set. The same seed always builds the same hospital. */
export function buildAsylum(seed = 1897): Map<Surface, Sheet> {
  const random = generator(seed)
  const b = new Builder(random)
  const { wall, height, near, far, end, dado } = HALL
  const middle = (near + end) / 2, run = near - end

  // One slab each, wide enough to run on under the side room.
  b.box('floor', [-1.1, -0.05, middle], [7.4, 0.1, run + 0.2])
  b.box('ceiling', [-1.1, height + 0.05, middle], [7.4, 0.1, run + 0.2])

  for (const side of [-1, 1]) {
    const doors = DOORS.filter(d => d.side === side)
    for (const p of wallPanels(end, near, height, doors)) {
      const z = (p.from + p.to) / 2, d = p.to - p.from
      b.box('wall', [side * (wall + 0.06), (p.bottom + p.top) / 2, z], [0.12, p.top - p.bottom, d])
      b.box('wood', [side * (wall - 0.03), height - 0.06, z], [0.09, 0.12, d], 0.02, 0.7)
      if (p.bottom) continue
      // Wainscot. A back board, framing proud of it, fielded panels between.
      b.box('wood', [side * (wall - 0.008), dado / 2, z], [0.016, dado, d], 0, 0.7)
      b.box('wood', [side * (wall - 0.028), 0.09, z], [0.056, 0.18, d], 0.01, 0.8)
      b.box('wood', [side * (wall - 0.024), dado - 0.09, z], [0.04, 0.09, d], 0.006)
      b.box('wood', [side * (wall - 0.045), dado, z], [0.09, 0.045, d], 0.014, 1.1)
      const bays = Math.max(1, Math.round(d / 0.62)), step = d / bays
      for (let i = 0; i <= bays; i++) {
        const at = p.from + Math.min(d - 0.035, Math.max(0.035, i * step))
        b.box('wood', [side * (wall - 0.022), 0.6, at], [0.036, 0.86, 0.07], 0.006)
        if (i < bays && step > 0.25) {
          b.box('wood', [side * (wall - 0.018), 0.6, p.from + (i + 0.5) * step], [0.024, 0.7, step - 0.18], 0.012, 0.9)
        }
      }
    }
    for (const d of doors) {
      const x = side * (wall - 0.02)
      for (const e of [-1, 1]) b.box('wood', [x, d.height / 2, d.at + e * (d.width / 2 + 0.05)], [0.1, d.height, 0.12], 0.012)
      b.box('wood', [x, d.height + 0.07, d.at], [0.11, 0.15, d.width + 0.3], 0.014)
      // Hinged on the far jamb and opening away from the corridor.
      const drawn = new Map([...b.sheets].map(([name, s]) => [name, s.position.length / 3]))
      b.place([side * (wall + 0.05), 0.01, d.at - d.width / 2], -Math.PI / 2 + side * d.ajar,
        () => leaf(b, d.width - 0.01, d.height - 0.02, d.boarded))
      for (const [name, s] of b.sheets) {
        const from = drawn.get(name) ?? 0, to = s.position.length / 3
        if (to > from) (s.leaves ??= []).push({ door: DOORS.indexOf(d), from, to })
      }
      if (d.boarded) {
        for (const [y, roll] of [[0.75, 0.09], [1.3, -0.13], [1.72, 0.05]]) {
          b.place([side * (wall - 0.085), y, d.at], Math.PI / 2, () => {
            b.box('wood', [0, 0, 0], [1.36, 0.16, 0.026], 0.005, 1.5)
            for (const nail of [-0.6, 0.6]) b.box('iron', [nail, 0.03, 0], [0.014, 0.014, 0.034])
          }, roll)
        }
      }
    }
  }

  // Ribs and beams break up the silhouette at the edge of the light.
  for (const z of RIBS) {
    for (const side of [-1, 1]) {
      b.box('wood', [side * 2.15, height / 2, z], [0.2, height, 0.2], 0.014, 0.85)
      b.box('wood', [side * 2.13, 0.11, z], [0.26, 0.22, 0.27], 0.016, 0.8)
      b.box('wood', [side * 2.07, 3.2, z], [0.36, 0.12, 0.3], 0.03, 0.85)
    }
    b.box('wood', [0, 3.38, z], [4.3, 0.24, 0.2], 0.016, 0.8)
  }

  // Double doors at both ends of the reachable hall.
  for (const [z, face] of [[near, 1], [far, -1], [end, -1]]) {
    const open = z === far
    for (const p of wallPanels(-wall, wall, height, [{ at: 0, width: 1.72, height: 2.76 }])) {
      const x = (p.from + p.to) / 2, w = p.to - p.from
      b.box('wall', [x, (p.bottom + p.top) / 2, z + face * 0.06], [w, p.top - p.bottom, 0.12])
      if (p.bottom) continue
      b.box('wood', [x, dado / 2, z - face * 0.012], [w, dado, 0.024], 0, 0.75)
      b.box('wood', [x, dado, z - face * 0.045], [w, 0.045, 0.09], 0.014, 1.1)
      b.box('wood', [x, 0.09, z - face * 0.028], [w, 0.18, 0.056], 0.01, 0.8)
      b.box('wood', [x, 0.6, z - face * 0.024], [w - 0.35, 0.7, 0.04], 0.012, 0.9)
    }
    for (const s of [-1, 1]) {
      b.box('wood', [s * 0.92, 1.38, z - face * 0.02], [0.13, 2.76, 0.16], 0.014)
      // Turning the right-hand leaf half round puts its hinge on that side.
      const swing = open ? (s < 0 ? 1.72 : 0.85) : 0
      b.place([s * 0.855, 0.01, z + face * 0.05], (s < 0 ? 0 : Math.PI) - s * swing,
        () => leaf(b, 0.85, 2.73, true))
    }
    b.box('wood', [0, 2.85, z - face * 0.03], [2.12, 0.17, 0.2], 0.018)
  }

  // The room behind the open door.
  const deep = ROOM.near - ROOM.far, centre = (ROOM.near + ROOM.far) / 2
  b.box('wall', [ROOM.x - 0.06, height / 2, centre], [0.12, height, deep])
  for (const [z, s] of [[ROOM.near, 1], [ROOM.far, -1]]) {
    b.box('wall', [(ROOM.x - wall - 0.12) / 2, height / 2, z + s * 0.06], [-ROOM.x - wall - 0.12, height, 0.12])
  }
  b.place([-3.95, 0, -4.2], 1.35, () => bedstead(b))

  // Another bed, on its side across the wing. Its bars throw the long shadows.
  // Quarter turns either side of the roll tip it about its own length.
  b.place([0.1, 0.44, -10.3], 0.16 + Math.PI / 2, () => {
    b.place([0, 0, 0], 0, () => b.place([0, 0, 0], -Math.PI / 2, () => bedstead(b)), Math.PI / 2)
  })

  radiator(b, 1, -1.25)
  radiator(b, -1, 1.05)
  for (const [y, r] of [[3.02, 0.045], [2.9, 0.024]]) {
    b.tube('iron', [2.12, y, near], [2.12, y, end], r)
    for (let z = near - 0.9; z > end; z -= 2.2) b.box('iron', [2.17, y, z], [0.16, 0.03, 0.03])
  }
  for (const { side, z } of LAMPS) {
    b.box('iron', [side * 2.22, 2, z], [0.05, 0.34, 0.13], 0.012, 1.4)
    b.tube('iron', [side * 2.2, 1.95, z], [side * 1.93, 1.95, z], 0.013, 0.013, 8, 1.4)
    b.tube('iron', [side * 1.93, 1.93, z], [side * 1.93, 2.06, z], 0.022, 0.03, 8, 1.4)
  }
  // Plaster off the walls, and the paperwork nobody came back for.
  for (let i = 0; i < 110; i++) {
    const side = random() < 0.5 ? -1 : 1, size = 0.015 + 0.075 * random() ** 3
    const x = side * (2.12 - 0.95 * random() ** 2)
    b.place([x, size * 0.16, near - 0.3 - random() * 15], random() * 6.3,
      () => b.box('wall', [0, 0, 0], [size * 1.4, size * 0.45, size], size * 0.1, 0.8), (random() - 0.5) * 0.3)
  }
  for (let i = 0; i < 22; i++) {
    b.place([(random() - 0.5) * 3.7, 0.003 + i * 0.0003, near - 0.6 - random() * 15], random() * 6.3,
      () => b.box('paper', [0, 0, 0], [0.21, 0.002, 0.297], 0, 0.6 + 0.4 * random()))
  }
  return b.sheets
}
