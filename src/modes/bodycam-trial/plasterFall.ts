// The plaster missing from the walls and ceiling, lying where it came down.
// Metres and radians, Y up. No three import, so node can test it.
import { DOORS, HALL, RIBS, generator, type Vec } from './asylum.ts'

export const PLASTER_FALL = {
  /** Bare wall outside the player's lane. Heaps stay behind this line. */
  lane: 1.72,
  /** Nothing in the lane stands higher than this: feet pass over it. */
  underfoot: 0.045,
  heap: 0.21,
  near: 4.88,
  far: -7.78,
  /** Inner face of the skirting board. */
  skirting: HALL.wall - 0.06,
} as const
const F = PLASTER_FALL

/** Pieces dropped along the walls, off the ceiling, and split laths. */
export function fallBudget(quality: string) {
  return quality === 'low' ? { heaps: 7, wall: 150, ceiling: 60, laths: 10 } : { heaps: 9, wall: 460, ceiling: 150, laths: 26 }
}

/** Floor already taken, by wall: radiators and their pipes, the generator,
 * the stone figure, the ribs, and a way through every door. `x` is how far out from the centre line it starts. */
const TAKEN = [
  { side: 1, x: 1.98, from: -1.72, to: -0.7 },
  { side: -1, x: 1.98, from: 0.58, to: 1.6 },
  { side: -1, x: 1.68, from: -1.84, to: -0.98 },
  { side: 1, x: 1.6, from: -5.35, to: -3.6 },
  ...DOORS.map(d => ({ side: d.side, x: 1.6, from: d.at - d.width / 2 - 0.12, to: d.at + d.width / 2 + 0.12 })),
  ...[-1, 1].flatMap(side => RIBS.map(z => ({ side, x: 1.98, from: z - 0.15, to: z + 0.15 }))),
]

export function clearFloor(x: number, z: number) {
  const out = Math.abs(x)
  return out <= F.skirting && z <= F.near && z >= F.far &&
    !TAKEN.some(t => x * t.side >= t.x && z >= t.from && z <= t.to)
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The peeling written in asylumMaterials.ts, read back from the same noise:
 * true where the shader draws bare plaster. `pixels` is decayNoise(). */
export function makePeel(pixels: Uint8Array) {
  const side = Math.sqrt(pixels.length / 4)
  function sample(u: number, v: number, channel: number) {
    const x = u * side - 0.5, y = v * side - 0.5
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
    const at = (a: number, b: number) =>
      pixels[4 * ((((b % side) + side) % side) * side + ((a % side) + side) % side) + channel] / 255
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
  }
  const field = (u: number, v: number) =>
    0.62 * sample(u * 0.21, v * 0.21, 0) + 0.38 * sample(u * 0.83 + 0.37, v * 0.83 + 0.37, 1)
  return {
    ceiling: (x: number, z: number) =>
      field(x, z) > 0.6 - 0.2 * smooth(0.45, 0.8, sample(x * 0.11 + 0.6, z * 0.11 + 0.6, 2)),
    wall: (z: number, y: number) =>
      field(z, y) > 0.62 - 0.13 * Math.max(smooth(2.3, 3.5, y), 1 - smooth(1.1, 1.75, y)),
  }
}

export interface Rubble { position: number[]; normal: number[]; color: number[]; uv: number[]; index: number[] }
/** Powder trodden into the tiles around a fall. */
export interface Powder { x: number; z: number; radius: number; turn: number }
interface Piece {
  outline: [x: number, z: number][]
  thick: number
  top: Vec
  edge: Vec
  /** How far it may rock off the surface it lands on. */
  rock: number
}

/** What has landed so far, as the height of the pile over a grid. */
function makePile() {
  const cell = 0.02, wide = Math.ceil(2 * HALL.wall / cell), long = Math.ceil((HALL.near - HALL.far) / cell)
  const height = new Float32Array(wide * long)
  const column = (x: number) => Math.min(wide - 1, Math.max(0, Math.floor((x + HALL.wall) / cell)))
  const row = (z: number) => Math.min(long - 1, Math.max(0, Math.floor((z - HALL.far) / cell)))
  return {
    at: (x: number, z: number) => height[row(z) * wide + column(x)],
    /** Raise the pile to the top of a piece, inside its outline. */
    cover(points: readonly (readonly [number, number])[], top: (x: number, z: number) => number) {
      const xs = points.map(p => p[0]), zs = points.map(p => p[1])
      for (let j = row(Math.min(...zs)); j <= row(Math.max(...zs)); j++) {
        for (let i = column(Math.min(...xs)); i <= column(Math.max(...xs)); i++) {
          const x = (i + 0.5) * cell - HALL.wall, z = (j + 0.5) * cell + HALL.far
          let inside = false
          for (let a = 0, b = points.length - 1; a < points.length; b = a++) {
            const [ax, az] = points[a], [bx, bz] = points[b]
            if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
          }
          if (inside) height[j * wide + i] = Math.max(height[j * wide + i], top(x, z))
        }
      }
    },
  }
}

// Linear reflectance. The painted face, the grey back, and the fresh break.
const PAINT: Vec = [0.215, 0.195, 0.14], BACK: Vec = [0.15, 0.13, 0.105], BREAK: Vec = [0.33, 0.3, 0.245]
const LATH: Vec = [0.1, 0.062, 0.034], SPLIT: Vec = [0.17, 0.115, 0.066]

/** The same seed always drops the same rubble. */
export function dropPlaster(pixels: Uint8Array, quality: string, seed = 611) {
  const random = generator(seed), budget = fallBudget(quality)
  const peel = makePeel(pixels), pile = makePile()
  const out: Rubble = { position: [], normal: [], color: [], uv: [], index: [] }
  const spread = () => random() + random() - 1 // -1 to 1, mostly near 0
  const powder: Powder[] = []
  let pieces = 0

  function shard(size: number): Piece {
    const n = 4 + Math.floor(4 * random()), turn = 6.3 * random(), squash = 0.6 + 0.4 * random()
    const outline: Piece['outline'] = []
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * (i + 0.75 * random()) / n, r = size * (0.6 + 0.4 * random())
      const x = r * Math.cos(a), z = r * Math.sin(a) * squash
      outline.push([x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)])
    }
    return {
      outline, thick: Math.min(0.026, 0.45 * size) * (0.75 + 0.25 * random()),
      top: random() < 0.55 ? PAINT : BACK, edge: BREAK, rock: 0.09,
    }
  }

  function lath(): Piece {
    const a = 6.3 * random(), long = 0.12 + 0.17 * random(), c = Math.cos(a), s = Math.sin(a)
    // Snapped, not sawn: each end runs off to a point.
    const ends: Piece['outline'] = [[long, 0.014], [-long + 0.03, 0.014], [-long, -0.004], [-long + 0.01, -0.014], [long - 0.04, -0.014]]
    return { outline: ends.map(([x, z]) => [x * c - z * s, x * s + z * c]), thick: 0.007, top: LATH, edge: SPLIT, rock: 0.05 }
  }

  /** Lower a piece until it touches, leaning with the slope beneath it. */
  function drop({ outline, thick, top, edge, rock }: Piece, x: number, z: number): boolean {
    const points = outline.map(([dx, dz]) => [x + dx, z + dz] as const)
    if (!points.every(p => clearFloor(...p))) return false
    const reach = Math.max(...outline.map(p => Math.hypot(...p)))
    const lean = (dx: number, dz: number) => Math.min(0.62, Math.max(-0.62,
      (pile.at(x + dx, z + dz) - pile.at(x - dx, z - dz)) / (2 * reach))) + rock * spread()
    const slopeX = lean(reach, 0), slopeZ = lean(0, reach)
    const plane = (px: number, pz: number) => slopeX * (px - x) + slopeZ * (pz - z)
    const base = Math.max(pile.at(x, z), ...points.map(p => pile.at(...p) - plane(...p)))
    const tops = points.map(p => base + plane(...p) + thick)
    const inLane = points.some(p => Math.abs(p[0]) < F.lane)
    if (Math.max(...tops) > (inLane ? F.underfoot : F.heap)) return false
    pile.cover(points, (px, pz) => base + plane(px, pz) + thick)

    const flat = Math.hypot(slopeX, 1, slopeZ), up: Vec = [-slopeX / flat, 1 / flat, -slopeZ / flat]
    const down: Vec = [-up[0], -up[1], -up[2]]
    const shade = 0.62 + 0.5 * random(), u = 5 * random(), v = 5 * random()
    const vertex = (px: number, y: number, pz: number, n: Vec, tint: Vec, light: number) => {
      out.position.push(px, y, pz)
      out.normal.push(...n)
      out.color.push(tint[0] * light, tint[1] * light, tint[2] * light)
      out.uv.push(u + px - x + 0.6 * y, v + pz - z + 0.8 * y)
      return out.position.length / 3 - 1
    }
    const n = points.length
    for (const [side, lift, tint, light] of [[up, thick, top, shade], [down, 0, BACK, 0.4 * shade]] as const) {
      const middle = vertex(x, base + lift, z, side, tint, light)
      const ring = points.map(p => vertex(p[0], base + plane(...p) + lift, p[1], side, tint, light))
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n]
        out.index.push(middle, ...(side === up ? [b, a] : [a, b]))
      }
    }
    for (let i = 0; i < n; i++) {
      const p = points[i], q = points[(i + 1) % n]
      const ex = q[0] - p[0], ez = q[1] - p[1], length = Math.hypot(ex, ez) || 1
      const face: Vec = [ez / length, 0, -ex / length]
      const y0 = base + plane(...p), y1 = base + plane(...q)
      // The foot of the break sits in its own shade.
      const a = vertex(p[0], y0, p[1], face, edge, 0.45 * shade), b = vertex(q[0], y1, q[1], face, edge, 0.45 * shade)
      const c = vertex(p[0], y0 + thick, p[1], face, edge, shade), d = vertex(q[0], y1 + thick, q[1], face, edge, shade)
      out.index.push(a, c, b, b, c, d)
    }
    pieces++
    return true
  }

  // Heaps gather under the stretches of wall and cornice that lost the most.
  const stretches: { side: number; z: number; lost: number }[] = []
  for (const side of [-1, 1]) {
    for (let z = F.far + 0.3; z < F.near - 0.2; z += 0.25) {
      if (!clearFloor(side * 2.05, z)) continue
      let lost = 0
      for (let dz = -0.2; dz <= 0.2; dz += 0.1) {
        for (let y = HALL.dado + 0.1; y < HALL.height; y += 0.15) if (peel.wall(z + dz, y)) lost++
        for (let x = 1.5; x < HALL.wall; x += 0.15) if (peel.ceiling(side * x, z + dz)) lost++
      }
      stretches.push({ side, z, lost })
    }
  }
  stretches.sort((a, b) => b.lost - a.lost)
  const heaps: typeof stretches = []
  for (const s of stretches) {
    if (heaps.length < budget.heaps && heaps.every(h => h.side !== s.side || Math.abs(h.z - s.z) > 1.1)) heaps.push(s)
  }
  for (const { side, z } of heaps) powder.push({ x: side * 1.86, z, radius: 0.95, turn: 6.3 * random() })
  const size = () => 0.02 + 0.175 * random() ** 2.2
  for (let i = 0; i < budget.wall && heaps.length; i++) {
    // The worst stretches shed most. A few pieces roll out of every heap.
    const heap = heaps[Math.floor(heaps.length * random() ** 1.4)], stray = random() < 0.22 ? 2.4 : 1
    const piece = random() < 0.05 ? lath() : shard(size())
    for (let tries = 0; tries < 4; tries++) {
      const x = heap.side * (F.skirting - 0.03 - 0.34 * stray * random() ** 1.6)
      if (drop(piece, x, heap.z + 0.42 * stray * spread())) break
    }
  }

  // Straight down from each hole in the ceiling: one slab, then what broke off it.
  function overhead(piece: Piece, crumbs: number, dust = 0) {
    for (let tries = 0; tries < 60; tries++) {
      const x = (random() * 2 - 1) * 1.95, z = F.far + (F.near - F.far) * random()
      if (!peel.ceiling(x, z) || !drop(piece, x, z)) continue
      for (let i = 0; i < crumbs; i++) drop(shard(0.012 + 0.025 * random()), x + 0.24 * spread(), z + 0.24 * spread())
      if (dust) powder.push({ x, z, radius: dust, turn: 6.3 * random() })
      return
    }
  }
  for (let i = 0; i < budget.ceiling; i += 4) overhead(shard(0.07 + 0.12 * random()), 3, 0.4 + 0.25 * random())
  for (let i = 0; i < budget.laths; i++) overhead(lath(), 0)
  return { ...out, pieces, heaps, powder }
}
