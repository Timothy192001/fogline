// The partner's high-cut ballistic helmet, built in the head bone's own frame:
// metres, X across, Y up, +Z out of the face. The eyes are near Y 0.11 and the
// crown at 0.205. No three import, so node can test it.
export const HELMET = {
  centre: [0, 0.115, -0.001], // of the dome, on the fullest line of the skull
  half: [0.099, 0.108, 0.124], // out to the shell's outside
  square: 2.25, // 2 is an ellipsoid. A little more fills out the shoulders
  thick: 0.009,
  /** How far the edge sits above or below the centre. */
  edge: { brow: 0.027, ear: 0.013, nape: -0.052 },
  paint: [0.046, 0.049, 0.056], // the uniform's charcoal navy, a shade up so the dome reads in the beam
  worn: [0.095, 0.097, 0.1], // paint rubbed thin on the crown and corners
  rubber: [0.012, 0.012, 0.013],
  webbing: [0.02, 0.02, 0.021],
} as const

type Vec = [number, number, number]
type Rgb = readonly [number, number, number]

const { centre, half, square, thick, edge } = HELMET
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Height of the edge above the centre. A bearing of 0 is the face, and
 * a quarter turn is the wearer's left ear. It climbs steeply behind the ear. */
export function rim(bearing: number): number {
  const c = Math.cos(bearing)
  return edge.ear + (edge.brow - edge.ear) * ease(c, 0.45, 0.85) + (edge.nape - edge.ear) * ease(-c, 0.28, 0.66)
}

/** Where the shell passes a height, `out` metres off its outside. Below the
 * centre the sides drop straight, so it clears the back of the skull. */
export function shell(bearing: number, height: number, out = 0): Vec {
  const round = height <= 0 ? 1 : Math.max(0, 1 - (height / (half[1] + out)) ** square) ** (1 / square)
  return [
    centre[0] + (half[0] + out) * round * Math.sin(bearing),
    centre[1] + height,
    centre[2] + (half[2] + out) * round * Math.cos(bearing),
  ]
}

/** Evenly spread down the curve from the crown (0) to the rim (1). */
function meridian(bearing: number, t: number, out: number): Vec {
  const low = rim(bearing), top = half[1] + out, power = 2 / square
  const end = low > 0 ? Math.acos((low / top) ** (1 / power)) : Math.PI / 2 - low / top
  const angle = t * end
  const height = angle < Math.PI / 2 ? top * Math.max(0, Math.cos(angle)) ** power : -(angle - Math.PI / 2) * top
  return shell(bearing, height, out)
}

/** A repeatable 0 to 1 blotch, a couple of centimetres across. */
function blotch([x, y, z]: Vec) {
  const wave = Math.sin(210 * x + 3 * Math.sin(170 * z)) + Math.sin(260 * y + 2 * Math.sin(190 * x)) + Math.sin(230 * z + 1.7)
  return clamp(0.5 + wave / 4)
}

export interface Solid { positions: number[]; colors: number[]; indices: number[] }

function sheet(to: Solid, rows: number, columns: number, at: (u: number, v: number) => Vec, colour: (p: Vec, v: number) => Rgb) {
  const first = to.positions.length / 3
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const p = at(i / columns, j / rows)
      to.positions.push(...p)
      to.colors.push(...colour(p, j / rows))
      if (i === columns || j === rows) continue
      const a = first + j * (columns + 1) + i, b = a + columns + 1
      to.indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Something bolted flat against the shell, between two bearings and heights. */
function plate(to: Solid, from: number, till: number, low: number, high: number, out: number, colour: Rgb) {
  const columns = Math.max(4, Math.ceil(Math.abs(till - from) * 9))
  const spot = (u: number, v: number, lift: number) => shell(from + (till - from) * u, high + (low - high) * v, lift)
  const flat = () => colour
  sheet(to, 2, columns, (u, v) => spot(u, v, out), flat)
  // Its four sides, back to the paint. Their own corners keep the edges crisp.
  sheet(to, 1, columns, (u, v) => spot(u, 0, out * v), flat)
  sheet(to, 1, columns, (u, v) => spot(u, 1, out * (1 - v)), flat)
  sheet(to, 1, 1, (u, v) => spot(0, v, out * u), flat)
  sheet(to, 1, 1, (u, v) => spot(1, v, out * (1 - u)), flat)
}

// Along the wearer's left cheek, a few millimetres off the skin.
const JAW: Vec[] = [
  [0.0925, 0.134, 0.047], [0.082, 0.102, 0.041], [0.0755, 0.06, 0.033], [0.0675, 0.022, 0.03],
  [0.0535, -0.001, 0.048], [0.03, -0.0155, 0.078], [0, -0.0185, 0.096],
]
const NAPE: Vec[] = [[0.083, 0.082, -0.066], [0.0725, 0.052, -0.043], [0.0675, 0.034, -0.012], [0.0685, 0.022, 0.026]]
const other = ([x, y, z]: Vec): Vec => [-x, y, z]

/** Catmull-Rom through the points, ends held. */
function along(points: readonly Vec[], t: number): Vec {
  const at = Math.min(points.length - 1.000001, Math.max(0, t * (points.length - 1)))
  const i = Math.floor(at), f = at - i
  const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
  return b.map((_, k) => b[k] + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]
    + f * (3 * (b[k] - c[k]) + d[k] - a[k])))) as Vec
}

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Webbing lying flat on the face. `width` is given the distance along it. */
function strap(to: Solid, points: readonly Vec[], steps: number, width: (t: number) => number) {
  const heart: Vec = [0, 0.05, 0.025], deep = 0.0012
  sheet(to, steps, 4, (u, v) => {
    const p = along(points, v)
    const way = unit(minus(along(points, Math.min(1, v + 0.01)), along(points, Math.max(0, v - 0.01))))
    const side = unit(cross(way, unit(minus(p, heart))))
    const out = cross(side, way)
    // Once round a flat rectangle.
    const [s, o] = [[1, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]][Math.round(u * 4)]
    return p.map((x, k) => x + side[k] * s * width(v) / 2 + out[k] * o * deep) as Vec
  }, () => HELMET.webbing)
}

/** One closed solid for the lot, so it costs a single draw. */
export function helmetSolid(columns = 48, rows = 12): Solid {
  const to: Solid = { positions: [], colors: [], indices: [] }
  const turn = (u: number) => u * 2 * Math.PI
  sheet(to, rows, columns, (u, v) => meridian(turn(u), v, 0), (p, v) =>
    mix(HELMET.paint, HELMET.worn, 0.75 * ease(blotch(p), 0.62, 0.95) * Math.max(1 - v * 2, ease(v, 0.7, 1))))
  // Padding inside, facing the skull.
  sheet(to, 6, columns, (u, v) => meridian(-turn(u), v, -thick), () => HELMET.rubber)
  // A rolled rubber edge hides the join.
  sheet(to, 8, columns * 2, (u, v) => {
    const [x, y, z] = shell(turn(u), rim(turn(u)), -thick / 2), round = v * 2 * Math.PI
    const r = thick / 2 + 0.0012
    return [x + r * Math.cos(round) * Math.sin(turn(u)), y - r * Math.sin(round), z + r * Math.cos(round) * Math.cos(turn(u))]
  }, () => HELMET.rubber)

  for (const s of [1, -1]) {
    const ends = (a: number, b: number): [number, number] => s > 0 ? [a, b] : [-b, -a]
    plate(to, ...ends(1.02, 2.0), 0.021, 0.041, 0.0055, HELMET.rubber) // accessory rail over the ear
    plate(to, ...ends(1.12, 1.9), 0.027, 0.035, 0.0085, HELMET.rubber)
  }
  plate(to, -0.2, 0.2, 0.04, 0.077, 0.0045, HELMET.rubber) // lamp mount on the forehead
  plate(to, -0.1, 0.1, 0.045, 0.071, 0.009, HELMET.rubber)
  plate(to, Math.PI - 0.3, Math.PI + 0.3, -0.026, 0.02, 0.017, HELMET.webbing) // battery pouch behind

  strap(to, [...JAW, ...JAW.slice(0, -1).reverse().map(other)], 48, t => 0.013 + 0.009 * ease(0.09 - Math.abs(t - 0.5), 0, 0.05))
  strap(to, NAPE, 12, () => 0.012)
  strap(to, NAPE.map(other), 12, () => 0.012)
  return to
}

/** The uniform's body, whose head this was measured on. The bone sits this far up its neck. */
export const fits = (neckToHead: number) => Math.abs(neckToHead - 0.0685) < 0.002
