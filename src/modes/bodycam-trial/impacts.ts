// What a pistol round does to the building. Metres, seconds and radians.
// No three import, so node can test it.
import { generator } from './asylum.ts'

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

/** Different scars drawn for each kind, one above the other on the sheet. */
export const SCARS = 4

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Value noise, 0..1, on a lattice of its own. */
function crumble(random: Random) {
  const side = 32, lattice = Float32Array.from({ length: side * side }, random)
  const at = (i: number, j: number) => lattice[(j & (side - 1)) * side + (i & (side - 1))]
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j)
    const low = at(i, j) + (at(i + 1, j) - at(i, j)) * u, high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
    return low + (high - low) * v
  }
}

interface Look {
  /** Radii of the hole and of what broke away round it, against the scar's half width. */
  hole: number
  edge: number
  /** How much further the paint or glaze lifts, on its weakest side. */
  flake: number
  cracks: number
  /** Thickest the powder gets over the surface. An even ring of it glows. */
  powder: number
  /** sRGB: a fresh break, the depth of the crater, and powder or bare undercoat. */
  fresh: Vec
  inside: Vec
  dust: Vec
}

const LOOK: Record<Kind, Look> = {
  plaster: { hole: 0.12, edge: 0.33, flake: 0.55, cracks: 5, powder: 0.2, fresh: [172, 161, 141], inside: [84, 70, 55], dust: [138, 128, 111] },
  tile: { hole: 0.12, edge: 0.23, flake: 0.45, cracks: 7, powder: 0.12, fresh: [150, 142, 126], inside: [74, 68, 58], dust: [112, 106, 95] },
  wood: { hole: 0.21, edge: 0.36, flake: 0, cracks: 0, powder: 0, fresh: [158, 120, 82], inside: [30, 18, 11], dust: [0, 0, 0] },
  iron: { hole: 0.22, edge: 0.3, flake: 0.6, cracks: 0, powder: 0.1, fresh: [172, 172, 177], inside: [70, 70, 72], dust: [92, 84, 77] },
}

/** Colour, opacity and depth of one scar, for x and y in -1..1. */
function scarring(kind: Kind, random: Random) {
  const { hole, edge, flake, cracks: count, powder: thick, fresh, inside, dust } = LOOK[kind]
  // Broken edges: a few harmonics around the hole, never quite round.
  const waves = Array.from({ length: 7 }, (_, i) => ({ n: i + 2, size: random() / (i + 2), at: 6.3 * random() }))
  const ragged = (a: number) => waves.reduce((sum, w) => sum + w.size * Math.sin(w.n * a + w.at), 0)
  const fibres = Array.from({ length: 48 }, random)
  const noise = crumble(random), weak = 6.3 * random(), spray = 6.3 * random()
  const cracks = Array.from({ length: count }, (_, i) => ({
    at: (i + 0.8 * random()) * 2 * Math.PI / count, reach: 0.38 + 0.55 * random() ** 1.4, row: 40 * random(),
  }))

  const wood = kind === 'wood'
  const blank = { color: dust, alpha: 0, depth: 0 }
  return (x: number, y: number) => {
    const out = Math.hypot(x, y)
    if (out >= 0.97) return blank // clear of the next cell on the sheet
    // Timber splits along the grain, which runs across the scar.
    // Each fibre tears off at its own length.
    const fibre = wood ? fibres[Math.min(47, Math.floor(24 * (y + 1)))] : 0
    const r = wood ? Math.hypot(x * (0.36 + 0.4 * fibre), y * 1.2) : out
    const a = Math.atan2(y, x), rough = ragged(a)
    const coarse = wood ? 0 : noise(6 * x + 9, 6 * y + 9), fine = wood ? 0 : noise(17 * x + 21, 17 * y + 21)
    // It comes away in crumbs, so the edge is bitten rather than drawn.
    const crumbs = wood ? 0 : 0.2 * (coarse - 0.5) + 0.13 * (fine - 0.5)
    const lip = edge * (1 + (wood ? 0.75 : 0.42) * rough), reach = r + crumbs * (0.35 + edge)
    const broken = 1 - smooth(lip * 0.86, lip, reach)
    const core = 1 - smooth(hole * 0.8, hole * (1.15 + 0.2 * rough), r)
    // The skin over it lifts further, mostly to one side, and only skin deep.
    let bare = 0
    if (flake && reach < 2.7 * lip) {
      const lifted = lip * (1 + flake * (0.5 + 0.5 * Math.cos(a - weak)) * (0.35 + 1.3 * noise(4 * x + 3, 4 * y + 27)))
      bare = 1 - smooth(lifted * 0.95, lifted, reach)
    }

    let crack = 0
    for (const c of cracks) {
      if (r >= c.reach) continue
      const off = a - c.at
      const straight = (off - 2 * Math.PI * Math.round(off / (2 * Math.PI))) * r
      if (Math.abs(straight) > 0.17) continue
      // Short runs that change their mind, not a drawn curve.
      const wander = 0.2 * (noise(7 * r, c.row) - 0.5) + 0.07 * (noise(23 * r, c.row + 5) - 0.5)
      const across = Math.abs(straight + wander * smooth(0, 0.3, r))
      const width = 0.014 * (1 - r / c.reach)
      crack = Math.max(crack, (1 - smooth(width * 0.5, width + 0.011, across)) * (0.55 + 0.45 * (1 - r / c.reach)))
    }

    // Powder blown back over the paint: a thin, patchy fan of it.
    const fan = 0.45 + 0.55 * Math.cos(a - spray)
    const powder = thick && thick * (1 - smooth(lip * 0.7, 0.93, r)) ** 2 * Math.max(0.12, fan) * smooth(0.2, 0.75, 0.6 * coarse + 0.4 * fine) * 1.5
    const deep = broken * (0.45 + 0.55 * (1 - Math.min(1, r / lip)))
    // Only some of the break is clean. The rest is as grimy as the wall.
    const clean = wood ? 1 - 0.55 * fibre : broken && 0.12 + 0.88 * smooth(0.42, 0.78, noise(5 * x + 14, 5 * y + 2))
    const rim = smooth(0.55, 0.85, (wood ? r : reach) / Math.max(lip, 1e-3)) * clean
    const shade = (1 - 0.96 * core) * (1 - 0.88 * crack * (1 - broken))
    const grain = wood ? 1 : 0.82 + 0.36 * fine
    return {
      color: fresh.map((v, i) => {
        const crater = inside[i] + (v - inside[i]) * rim
        return shade * grain * (wood ? crater : dust[i] + (crater - dust[i]) * broken)
      }) as unknown as Vec,
      alpha: Math.max(broken, core, 0.8 * bare, 0.8 * crack, powder) * (1 - smooth(0.86, 0.97, out)),
      depth: deep + 0.9 * core + 0.14 * bare + 0.12 * crack,
    }
  }
}

/** One square per kind, side by side, and a row for each variant: sRGB colour
 * with opacity, and a tangent space normal map from the same depths. */
export function scarSheet(side = 128, seed = 451) {
  const width = side * KINDS.length, height = side * SCARS
  const color = new Uint8Array(width * height * 4), normal = new Uint8Array(width * height * 4)
  const random = generator(seed), step = 2 / side
  // One extra sample along the far edges, for the slope there.
  const depth = new Float32Array((side + 1) ** 2)
  for (let cell = 0; cell < KINDS.length * SCARS; cell++) {
    const column = cell % KINDS.length, row = Math.floor(cell / KINDS.length)
    const at = scarring(KINDS[column], random)
    const pixel = (i: number, j: number) => ((row * side + j) * width + column * side + i) * 4
    for (let j = 0; j <= side; j++) {
      for (let i = 0; i <= side; i++) {
        const here = at((i + 0.5) * step - 1, (j + 0.5) * step - 1)
        depth[j * (side + 1) + i] = here.depth
        if (i === side || j === side) continue
        const k = pixel(i, j), grit = 0.84 + 0.32 * random()
        here.color.forEach((v, c) => { color[k + c] = Math.min(255, Math.round(v * grit)) })
        color[k + 3] = Math.round(255 * here.alpha)
      }
    }
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const n = j * (side + 1) + i, k = pixel(i, j)
        // Depth goes into the wall, so its slope is already the way a normal leans.
        const nx = (depth[n + 1] - depth[n]) / step * 0.2, ny = (depth[n + side + 1] - depth[n]) / step * 0.2
        const size = Math.hypot(nx, ny, 1)
        normal[k] = Math.round(127.5 + 127.5 * nx / size)
        normal[k + 1] = Math.round(127.5 + 127.5 * ny / size)
        normal[k + 2] = Math.round(127.5 + 127.5 / size)
        normal[k + 3] = 255
      }
    }
  }
  return { color, normal, width, height }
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
