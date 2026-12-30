// The wiring that has come down out of the hall ceiling: where it hangs, how
// it swings and its mesh. Metres, seconds and radians, Y up. No three import,
// so node can test it.
import { Builder, HALL, generator, type Sheet, type Vec } from './asylum.ts'

/** Junction box the strands have pulled out of. Off to the right, so the way
 * ahead stays clear and the chest light throws them onto the far wall. */
export const BOX = { x: 0.72, z: -2.95, size: 0.17, deep: 0.075 } as const
const mouth = HALL.height - BOX.deep

interface Layout {
  from: Vec
  /** Where the other end is still held. A loose end has none. */
  to?: Vec
  length: number
  radius: number
  /** Linear reflectance of the insulation. */
  tint: Vec
}

const RUBBER: Vec = [0.035, 0.033, 0.03], BRAID: Vec = [0.105, 0.078, 0.05], LEAD: Vec = [0.12, 0.122, 0.118]
const COPPER: Vec = [0.42, 0.19, 0.09]

export const STRANDS: readonly Layout[] = [
  { from: [0.67, mouth, -2.92], length: 1.93, radius: 0.0095, tint: RUBBER },
  { from: [0.77, mouth, -3], length: 1.42, radius: 0.0075, tint: BRAID },
  { from: [0.74, mouth, -2.9], length: 1.7, radius: 0.0065, tint: LEAD },
  // Still clipped to the pipes on the right, and to the ceiling on the left.
  { from: [0.78, mouth, -2.93], to: [2.1, 2.95, -2.9], length: 1.86, radius: 0.011, tint: RUBBER },
  { from: [0.66, mouth, -2.97], to: [-1, HALL.height, -3.1], length: 2.15, radius: 0.0095, tint: BRAID },
  { from: [-1, HALL.height, -3.1], length: 0.62, radius: 0.0095, tint: BRAID },
]

export const WIRING = {
  step: 1 / 120,
  rounds: 12,
  drag: 0.75, // per second
  gravity: 9.81,
  draught: 0.16, // m/s², barely stirring
  blast: 1.5, // m/s from a shot, close by
  reach: 2.6, // metres before that has halved
  bullet: 3.2, // m/s where a round clips a strand
  graze: 0.035, // how near it has to pass
  most: 6, // m/s
  segment: 0.115,
  sides: 6,
  curl: 0.2, // of a loose end, sprung into a hook
  bare: 0.045, // copper showing at the tip
} as const

/** Whoever is standing there. A strand slides round them, up to `tall`. */
export interface Walker { x: number; z: number; radius: number; tall: number }

/** Rounded off over the last 0.4 m, so nothing comes to rest on their head. */
export function girth({ radius, tall }: Walker, y: number): number {
  return radius * Math.sqrt(Math.max(0, 1 - (Math.max(0, y - tall + 0.4) / 0.4) ** 2))
}

/** A chain of points held at the top, and at the far end if that is fixed. */
export class Strand {
  /** xyz of each point, from the top down. */
  readonly now: Float64Array
  readonly points: number
  readonly gap: number
  readonly layout: Layout
  private readonly last: Float64Array
  private readonly end: number
  private readonly phase: number
  private time = 0
  private spare = 0

  constructor(layout: Layout, index = 0) {
    this.layout = layout
    const { from, to, length } = layout
    this.points = Math.max(4, Math.round(length / WIRING.segment) + 1)
    this.gap = length / (this.points - 1)
    this.end = to ? this.points - 1 : this.points
    this.phase = 2.4 * index
    this.now = new Float64Array(3 * this.points)
    for (let i = 0; i < this.points; i++) {
      const t = i / (this.points - 1)
      for (let a = 0; a < 3; a++) {
        this.now[3 * i + a] = to ? from[a] + (to[a] - from[a]) * t : from[a] - (a === 1 ? length * t : 0)
      }
      // Start a held strand sagging, or slack along its length has nowhere to go.
      if (to) this.now[3 * i + 1] -= 1.2 * (length - Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])) * Math.sin(Math.PI * t)
    }
    this.last = this.now.slice()
    // Hang it before anyone sees it.
    if (to) for (let i = 0; i < 600; i++) this.tick([], 0, 6)
  }

  /** Adds a velocity to one point. */
  private push(i: number, x: number, y: number, z: number) {
    if (i === 0 || i >= this.end) return
    const { last } = this, h = WIRING.step
    last[3 * i] -= x * h
    last[3 * i + 1] -= y * h
    last[3 * i + 2] -= z * h
  }

  /** The air from a shot at `from`, and the round itself along the unit `way`. */
  shot(from: Vec, way: Vec) {
    const { now } = this
    for (let i = 1; i < this.end; i++) {
      const x = now[3 * i] - from[0], y = now[3 * i + 1] - from[1], z = now[3 * i + 2] - from[2]
      const distance = Math.hypot(x, y, z)
      if (distance < 1e-4) continue
      const force = WIRING.blast / (1 + (distance / WIRING.reach) ** 2) / distance
      this.push(i, x * force, y * force, z * force)
    }
    // The nearest point to the round takes the knock, if the strand is in its way.
    let nearest = -1, least: number = WIRING.graze
    for (let i = 1; i < this.points; i++) {
      for (const t of [0, 0.25, 0.5, 0.75]) {
        const d = [0, 1, 2].map(a => now[3 * i + a] + (now[3 * i - 3 + a] - now[3 * i + a]) * t - from[a])
        const along = d[0] * way[0] + d[1] * way[1] + d[2] * way[2]
        const off = Math.hypot(d[0] - along * way[0], d[1] - along * way[1], d[2] - along * way[2])
        if (along > 0 && off < least) {
          least = off
          nearest = t > 0.5 ? i - 1 : i
        }
      }
    }
    if (nearest < 0) return
    const v = WIRING.bullet
    this.push(nearest, way[0] * v, way[1] * v, way[2] * v)
  }

  /** Fixed steps, so a slow frame swings the same way as a fast one. */
  advance(dt: number, walkers: readonly Walker[] = [], draught: number = WIRING.draught) {
    this.spare += dt
    while (this.spare >= WIRING.step) {
      this.spare -= WIRING.step
      this.tick(walkers, draught, WIRING.drag)
    }
  }

  private tick(walkers: readonly Walker[], draught: number, drag: number) {
    const { now, last, end, gap, points } = this
    const h = WIRING.step, keep = Math.exp(-drag * h), most = WIRING.most * h
    this.time += h
    const t = this.time + this.phase
    const gustX = draught * (Math.sin(0.8 * t) + 0.6 * Math.sin(2.1 * t + 1)) * h * h
    const gustZ = draught * (Math.sin(1.1 * t + 2) + 0.6 * Math.sin(1.9 * t)) * h * h
    for (let i = 1; i < end; i++) {
      const at = 3 * i
      let x = (now[at] - last[at]) * keep, y = (now[at + 1] - last[at + 1]) * keep, z = (now[at + 2] - last[at + 2]) * keep
      const speed = Math.hypot(x, y, z)
      if (speed > most) {
        const k = most / speed
        x *= k
        y *= k
        z *= k
      }
      last[at] = now[at]
      last[at + 1] = now[at + 1]
      last[at + 2] = now[at + 2]
      now[at] += x + gustX
      now[at + 1] += y - WIRING.gravity * h * h
      now[at + 2] += z + gustZ
    }
    for (let round = 0; round < WIRING.rounds; round++) {
      for (let i = 1; i < points; i++) {
        const a = 3 * i - 3, b = 3 * i
        const x = now[b] - now[a], y = now[b + 1] - now[a + 1], z = now[b + 2] - now[a + 2]
        const length = Math.hypot(x, y, z) || 1e-6
        const heldA = i === 1, heldB = i >= end
        const k = (length - gap) / length / (heldA || heldB ? 1 : 2)
        if (!heldA) {
          now[a] += x * k
          now[a + 1] += y * k
          now[a + 2] += z * k
        }
        if (!heldB) {
          now[b] -= x * k
          now[b + 1] -= y * k
          now[b + 2] -= z * k
        }
      }
      for (const walker of walkers) {
        const { x, z } = walker
        for (let i = 1; i < end; i++) {
          const at = 3 * i
          if (now[at + 1] >= walker.tall) continue
          const radius = girth(walker, now[at + 1])
          const dx = now[at] - x, dz = now[at + 2] - z, d = Math.hypot(dx, dz)
          if (d >= radius) continue
          // Dead centre has no way out. Let it go to the right.
          const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0
          now[at] = x + nx * radius
          now[at + 2] = z + nz * radius
        }
      }
    }
  }
}

/** The tube drawn round a strand. Old cable keeps the kinks it was pulled into
 * and its loose end springs into a hook. Both ride on top of the swing. */
export class Sleeve {
  private readonly rings: { at: number; radius: number; offset: Vec }[] = []
  readonly vertices: number
  readonly colors: number[] = []
  private readonly strand: Strand

  constructor(strand: Strand, seed: number) {
    this.strand = strand
    const { layout: { length, radius, tint, to } } = strand
    const random = generator(seed), { curl, bare, sides } = WIRING
    const bends = Array.from({ length: 3 }, (_, i) => ({
      x: (random() - 0.5) * 0.03 / (i + 1), z: (random() - 0.5) * 0.03 / (i + 1), n: (i + 1) * (1.6 + random()), p: 6.3 * random(),
    }))
    const heading = 6.3 * random(), sprung = 1.5 + 0.9 * random()
    const ring = (at: number, thick: number, colour: Vec) => {
      // Nothing moves where the strand is held.
      const free = Math.min(1, at / 0.25, to ? (length - at) / 0.25 : 1)
      let x = 0, y = 0, z = 0
      for (const b of bends) {
        x += free * b.x * Math.sin(b.n * 2.2 * at + b.p)
        z += free * b.z * Math.cos(b.n * 2.2 * at + b.p)
      }
      const q = to ? 0 : Math.max(0, (at - (length - curl)) / curl)
      if (q) {
        const r = curl / sprung, a = q * sprung, out = r * (1 - Math.cos(a))
        x += out * Math.cos(heading)
        z += out * Math.sin(heading)
        y += q * curl - r * Math.sin(a)
      }
      this.rings.push({ at, radius: thick, offset: [x, y, z] })
      // Handled and dusty in places.
      const wear = 0.75 + 0.5 * random()
      for (let i = 0; i < sides; i++) this.colors.push(...colour.map(c => c * wear))
    }
    const sheathed = to ? length : length - bare, count = Math.ceil(sheathed / 0.05)
    for (let i = 0; i <= count; i++) ring(sheathed * i / count, radius, tint)
    if (!to) {
      ring(sheathed, radius * 0.42, COPPER)
      ring(length - 0.002, radius * 0.42, COPPER)
      ring(length, 0, COPPER)
    }
    this.vertices = this.rings.length * sides
  }

  index(first: number): number[] {
    const { sides } = WIRING, out: number[] = []
    for (let r = 0; r + 1 < this.rings.length; r++) {
      for (let i = 0; i < sides; i++) {
        const a = first + r * sides + i, b = first + r * sides + (i + 1) % sides
        out.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    return out
  }

  /** Writes this strand's vertices from vertex `first` on. */
  write(position: Float32Array, normal: Float32Array, first: number) {
    const { now, points, gap } = this.strand, { sides } = WIRING
    const centre = this.rings.map(({ at, offset }) => {
      const s = Math.min(points - 1 - 1e-6, at / gap), i = Math.floor(s), t = s - i
      const before = 3 * Math.max(0, i - 1), a = 3 * i, b = a + 3, after = 3 * Math.min(points - 1, i + 2)
      return offset.map((o, k) => {
        // Catmull-Rom, so the joints do not show.
        const p = now[before + k], q = now[a + k], r = now[b + k], v = now[after + k]
        return o + 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - v) * t * t + (3 * q - p - 3 * r + v) * t ** 3)
      })
    })
    // Carry one side vector down the strand, so the tube never twists.
    let u = [0, 0, 1], to = 3 * first
    this.rings.forEach(({ radius }, r) => {
      let t: number[] | undefined
      // Two rings share a place where the insulation stops. Look past them.
      for (let reach = 1; !t && reach < 4; reach++) {
        const a = centre[Math.max(0, r - reach)], b = centre[Math.min(centre.length - 1, r + reach)]
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d)
        if (length > 1e-6) t = d.map(v => v / length)
      }
      t ??= [0, -1, 0]
      const lean = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]
      let side = u.map((v, k) => v - lean * t[k]), size = Math.hypot(...side)
      if (size < 1e-3) {
        side = [t[1], -t[0], 0]
        size = Math.hypot(...side) || 1
      }
      u = side.map(v => v / size)
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]
      for (let i = 0; i < sides; i++, to += 3) {
        const a = 2 * Math.PI * i / sides, c = Math.cos(a), s = Math.sin(a)
        for (let k = 0; k < 3; k++) {
          const n = c * u[k] + s * w[k]
          normal[to + k] = n
          position[to + k] = centre[r][k] + radius * n
        }
      }
    })
  }
}

/** The box, hanging open, its conduit back to the wall, and the clips. */
export function boxSheet(): Sheet {
  const b = new Builder(() => 0.5)
  const { height } = HALL, { x, z, size, deep } = BOX, wall = 0.008
  b.box('iron', [x, height - wall / 2, z], [size, wall, size], 0, 0.4)
  for (const s of [-1, 1]) {
    b.box('iron', [x + s * (size - wall) / 2, height - deep / 2, z], [wall, deep, size], 0.002, 1.6)
    b.box('iron', [x, height - deep / 2, z + s * (size - wall) / 2], [size, deep, wall], 0.002, 1.6)
  }
  // The lid is still on by one screw.
  b.place([x - size / 2, height - deep, z], 0, () => b.box('iron', [0, -size / 2, 0], [wall, size, size], 0.002, 1.6), -0.22)
  b.tube('iron', [x + size / 2, height - 0.035, z], [HALL.wall, height - 0.035, z], 0.016, 0.016, 8, 1.4)
  b.box('iron', [2.1, 2.96, -2.9], [0.03, 0.05, 0.03], 0.004, 1.4)
  b.box('iron', [-1, height - 0.01, -3.1], [0.05, 0.02, 0.05], 0.004, 1.4)
  return b.sheets.get('iron')!
}
