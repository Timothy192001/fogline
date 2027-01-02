// What a pistol round does to the building. Metres, seconds and radians.
// No three import, so node can test it.
import { generator } from './asylum.ts'
import { BODYCAM_POSTFX } from './postfx.ts'

export type Kind = 'plaster' | 'tile' | 'wood' | 'iron'
export type Vec = readonly [number, number, number]
type Random = () => number

/** Columns of the scar sheet, in order. */
export const KINDS: readonly Kind[] = ['plaster', 'tile', 'wood', 'iron']

interface Damage {
  /** Width of the scar, with its cracks. */
  scar: number
  puffs: number
  chips: number
  /** Linear reflectance of the dust, and of the broken pieces. */
  dust: Vec
  chip: Vec
  /** How thick the dust is, and the longest side of the largest piece. */
  haze: number
  piece: number
}

export const DAMAGE: Record<Kind, Damage> = {
  plaster: { scar: 0.28, puffs: 12, chips: 16, dust: [0.4, 0.37, 0.31], chip: [0.42, 0.38, 0.3], haze: 0.6, piece: 0.04 },
  tile: { scar: 0.27, puffs: 9, chips: 14, dust: [0.3, 0.28, 0.245], chip: [0.24, 0.22, 0.18], haze: 0.45, piece: 0.034 },
  wood: { scar: 0.18, puffs: 6, chips: 12, dust: [0.23, 0.18, 0.125], chip: [0.2, 0.125, 0.065], haze: 0.34, piece: 0.05 },
  iron: { scar: 0.07, puffs: 3, chips: 3, dust: [0.2, 0.2, 0.2], chip: [0.3, 0.3, 0.3], haze: 0.2, piece: 0.008 },
}

/** The set's meshes are named after their surface. Anything else is plaster. */
export function kindOf(mesh: string): Kind {
  const name = mesh.toLowerCase()
  if (/floor|tile|glass|paper$/.test(name)) return 'tile'
  if (/wood|oak|timber|parquet/.test(name)) return 'wood'
  return /iron|brass|metal/.test(name) ? 'iron' : 'plaster'
}

export function impactBudget(quality: string) {
  return quality === 'low' ? { scars: 24, puffs: 32, chips: 48, share: 0.5 } : { scars: 64, puffs: 84, chips: 160, share: 1 }
}

/** Colour, opacity and depth of one scar, for x and y in -1..1. */
function scarring(kind: Kind, random: Random) {
  // Broken edges: a few harmonics around the hole, never quite round.
  const waves = Array.from({ length: 7 }, (_, i) => ({ n: i + 2, size: random() / (i + 2), at: 6.3 * random() }))
  const ragged = (a: number) => waves.reduce((sum, w) => sum + w.size * Math.sin(w.n * a + w.at), 0)
  const count = kind === 'tile' ? 9 : 5
  const fibres = Array.from({ length: 48 }, random)
  const cracks = Array.from({ length: count }, (_, i) =>
    ({ at: (i + 0.7 * random()) * 2 * Math.PI / count, reach: 0.5 + 0.45 * random(), bend: random() - 0.5 }))
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const edge = kind === 'plaster' ? 0.4 : kind === 'tile' ? 0.26 : kind === 'wood' ? 0.36 : 0.3
  const hole = kind === 'iron' ? 0.22 : kind === 'wood' ? 0.21 : 0.13
  // sRGB. Pale where it has just broken, darker further in.
  const [fresh, inside]: [Vec, Vec] = kind === 'plaster' ? [[196, 187, 170], [84, 70, 55]]
    : kind === 'tile' ? [[172, 165, 150], [74, 68, 58]] : kind === 'wood' ? [[158, 120, 82], [30, 18, 11]] : [[190, 190, 194], [70, 70, 72]]

  return (x: number, y: number) => {
    // Timber splits along the grain, which runs across the scar.
    // Each fibre tears off at its own length.
    const fibre = kind === 'wood' ? fibres[Math.min(47, Math.floor(24 * (y + 1)))] : 0
    const r = kind === 'wood' ? Math.hypot(x * (0.36 + 0.4 * fibre), y * 1.2) : Math.hypot(x, y)
    const a = Math.atan2(y, x), rough = ragged(a)
    const lip = edge * (1 + (kind === 'wood' ? 0.75 : 0.5) * rough)
    const broken = 1 - smooth(lip * 0.86, lip, r)
    const core = 1 - smooth(hole * 0.8, hole * (1.15 + 0.2 * rough), r)
    let crack = 0
    if (kind === 'tile' || kind === 'plaster') {
      for (const c of cracks) {
        const off = a - c.at - c.bend * r
        const across = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * r
        const width = 0.021 * (1 - r / c.reach)
        if (r < c.reach) crack = Math.max(crack, 1 - smooth(width * 0.5, width + 0.012, across))
      }
    }
    // Powder blown back over the paint, thinning outwards.
    const powder = kind === 'wood' ? 0 : 0.4 * (1 - smooth(lip * 0.7, 0.93, r)) ** 2
    const deep = broken * (0.45 + 0.55 * (1 - Math.min(1, r / lip)))
    const rim = smooth(0.55, 0.85, r / Math.max(lip, 1e-3)) * (1 - 0.55 * fibre)
    const shade = (1 - 0.96 * core) * (1 - 0.88 * crack * (1 - broken))
    return {
      color: fresh.map((v, i) => shade * (inside[i] + (v - inside[i]) * rim)) as unknown as Vec,
      alpha: Math.max(broken, core, 0.85 * crack, powder) * (1 - smooth(0.9, 1, Math.hypot(x, y))),
      depth: deep + 0.9 * core + 0.12 * crack,
    }
  }
}

/** One square per kind, side by side: sRGB colour with opacity, and a tangent
 * space normal map from the same depths. */
export function scarSheet(side = 128, seed = 451) {
  const width = side * KINDS.length
  const color = new Uint8Array(width * side * 4), normal = new Uint8Array(width * side * 4)
  const random = generator(seed)
  KINDS.forEach((kind, column) => {
    const at = scarring(kind, random), step = 2 / side
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const x = (i + 0.5) * step - 1, y = (j + 0.5) * step - 1
        const here = at(x, y), k = (j * width + column * side + i) * 4
        const grit = 0.84 + 0.32 * random()
        here.color.forEach((v, c) => { color[k + c] = Math.min(255, Math.round(v * grit)) })
        color[k + 3] = Math.round(255 * here.alpha)
        // Depth goes into the wall, so its slope is already the way a normal leans.
        const nx = (at(x + step, y).depth - here.depth) / step * 0.2, ny = (at(x, y + step).depth - here.depth) / step * 0.2
        const size = Math.hypot(nx, ny, 1)
        normal[k] = Math.round(127.5 + 127.5 * nx / size)
        normal[k + 1] = Math.round(127.5 + 127.5 * ny / size)
        normal[k + 2] = Math.round(127.5 + 127.5 / size)
        normal[k + 3] = 255
      }
    }
  })
  return { color, normal, width, height: side }
}

/** A round that skims a surface ploughs a longer scar. `facing` is the cosine
 * of the angle between its path and straight in. */
export const plough = (facing: number) => Math.min(2.1, 1 / Math.max(0.05, Math.abs(facing)) ** 0.6)

export interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; spin: number; haze: number }
export interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; angle: number; spin: number; resting: boolean }

/** Out from the wall, spread over a cone and thrown on a little by the shot. */
function thrown(n: Vec, way: Vec, spread: number, random: Random): [number, number, number] {
  const into = n[0] * way[0] + n[1] * way[1] + n[2] * way[2]
  const v = n.map((k, i) => k + 0.45 * (way[i] - 2 * into * k) + spread * (2 * random() - 1))
  const out = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]
  const lift = Math.max(0, 0.25 - out) // nothing is thrown into the wall
  const size = Math.hypot(...v.map((k, i) => k + lift * n[i])) || 1
  return v.map((k, i) => (k + lift * n[i]) / size) as [number, number, number]
}

/** Tiny fragments knocked off iron cool before the heavier chips settle.
 * Sample both ends of one shutter interval, independent of the render rate. */
export function throwSpark(at: Vec, n: Vec, way: Vec, floor: number, random: Random) {
  const [x, y, z] = thrown(n, way, 1.25, random)
  const speed = 2.4 + 5.6 * random()
  return {
    x: at[0] + n[0] * 0.005, y: at[1] + n[1] * 0.005, z: at[2] + n[2] * 0.005,
    vx: x * speed, vy: y * speed, vz: z * speed, floor, age: 0, life: 0.11 + random() * 0.13,
  }
}

type Spark = ReturnType<typeof throwSpark>

function sparkPoint(s: Spark, t: number, positions: Float32Array, i: number) {
  // Linear drag and gravity, sampled from the launch point.
  const drag = 7, travel = -Math.expm1(-drag * t) / drag
  positions[i] = s.x + s.vx * travel
  positions[i + 1] = s.y + s.vy * travel - 9.81 * (t - travel) / drag
  positions[i + 2] = s.z + s.vz * travel
}

/** A dim tail trailing a hot tip. Stop at the tiles, even on a long frame. */
export function writeSpark(s: Spark, dt: number, positions: Float32Array, colors: Float32Array, i: number) {
  s.age += dt
  if (s.age >= s.life) return false
  sparkPoint(s, s.age, positions, i)
  if (positions[i + 1] <= s.floor) return false
  sparkPoint(s, Math.max(0, s.age - BODYCAM_POSTFX.smear.shutter), positions, i + 3)
  const heat = 1 - s.age / s.life
  colors[i] = 2.8 * heat
  colors[i + 1] = 1.05 * heat ** 2
  colors[i + 2] = 0.32 * heat ** 3
  for (let k = 0; k < 3; k++) colors[i + 3 + k] = colors[i + k] * 0.08
  return true
}

export function throwPuff(at: Vec, n: Vec, way: Vec, kind: Kind, random: Random): Puff {
  const [vx, vy, vz] = thrown(n, way, 0.55, random)
  const speed = 0.5 + 3.4 * random() ** 2, out = 0.025
  return {
    x: at[0] + n[0] * out, y: at[1] + n[1] * out, z: at[2] + n[2] * out, vx: vx * speed, vy: vy * speed, vz: vz * speed,
    age: 0, life: 1.2 + 1.9 * random(), size: 0.17 + 0.24 * random(), spin: 6.3 * random(), haze: DAMAGE[kind].haze * (0.6 + 0.4 * random()),
  }
}

export function throwChip(at: Vec, n: Vec, way: Vec, kind: Kind, random: Random): Chip {
  const [vx, vy, vz] = thrown(n, way, 0.9, random)
  const speed = 0.9 + 2.6 * random(), out = 0.02
  return {
    x: at[0] + n[0] * out, y: at[1] + n[1] * out, z: at[2] + n[2] * out, vx: vx * speed, vy: vy * speed + 0.4, vz: vz * speed,
    size: DAMAGE[kind].piece * (0.25 + 0.75 * random() ** 2), angle: 6.3 * random(), spin: 26 * (random() - 0.5), resting: false,
  }
}

/** Air stops dust within a hand's breadth or two, then it hangs and sinks.
 * Exact for any frame rate. Returns false once it has thinned to nothing. */
export function driftPuff(p: Puff, dt: number): boolean {
  p.age += dt
  const drag = 5.5, slow = Math.exp(-drag * dt), carry = (1 - slow) / drag
  p.x += p.vx * carry
  p.y += p.vy * carry - 0.045 * dt
  p.z += p.vz * carry
  p.vx *= slow
  p.vy *= slow
  p.vz *= slow
  return p.age < p.life
}

/** Width and opacity now. It bursts out, spreads and thins. */
export function puffLook(p: Puff) {
  const t = Math.min(1, p.age / p.life)
  return { size: p.size * (0.3 + 1.7 * (1 - Math.exp(-3.2 * t))), alpha: p.haze * Math.min(1, p.age / 0.03 + 0.35) * (1 - t) ** 1.6 }
}

/** Falls, skips once or twice and stays where it stops. */
export function dropChip(c: Chip, dt: number, floor: number) {
  if (c.resting || dt <= 0) return
  c.x += c.vx * dt
  c.y += c.vy * dt - 4.9 * dt * dt
  c.z += c.vz * dt
  c.vy -= 9.8 * dt
  c.angle += c.spin * dt
  const low = floor + c.size * 0.2
  if (c.y > low || c.vy > 0) return
  c.y = low
  c.vy *= -0.28
  c.vx *= 0.45
  c.vz *= 0.45
  c.spin *= 0.4
  if (c.vy < 0.35) {
    c.resting = true
    c.vx = c.vy = c.vz = c.spin = 0
  }
}
