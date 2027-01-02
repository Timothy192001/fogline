import { generator } from './asylum.ts'

// The camera's cover glass, broken by the fall when zombies bring the wearer
// down. Lengths are fractions of the picture's shorter side. No three import,
// so node can test it.
export const CRACK = {
  /** Where the glass met the tiles, from the bottom left of the picture. The
   * camera lands on its left side (FLOOR.roll in down.ts). */
  at: [0.13, 0.4],
  /** Half the side of the square the crack can spread over. */
  reach: 0.95,
  /** How far each fall lets it run, as a share of its full length. */
  spread: [0.5, 0.76, 1],
  /** Half width of a fracture, and how far the picture bends beside it. */
  width: 0.0022,
  bend: 0.034,
  shift: 0.013, // the bend at its strongest
  /** The glass stays whole round the point of aim: none inside the first
   * distance from the middle of the picture, all of it past the second. */
  clear: [0.09, 0.2],
} as const

export const WORST = CRACK.spread.length

export interface Point { x: number; y: number }
/** `depth` 0 runs from the impact, 1 forks from one that does. `side` is the
 * face of the break that catches the light. */
export interface Crack { points: Point[]; depth: number; side: 1 | -1 }

/** A path that wanders off its heading, as glass does under uneven stress. */
function run(from: Point, heading: number, length: number, random: () => number): Point[] {
  const points = [from]
  let { x, y } = from, bearing = heading
  for (let gone = 0; gone < length;) {
    const step = Math.min(length - gone, 0.04 + 0.11 * random())
    // It strays from its own line, but the stress keeps pulling it back.
    bearing = heading + 0.3 * (bearing - heading) + 0.55 * (random() - 0.5)
    x += Math.cos(bearing) * step
    y += Math.sin(bearing) * step
    gone += step
    points.push({ x, y })
  }
  return points
}

/** The first `share` of a path, by length. */
export function trim(points: readonly Point[], share: number): Point[] {
  const legs = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
  let left = share * legs.reduce((sum, leg) => sum + leg, 0)
  const kept = [points[0]]
  for (const [i, leg] of legs.entries()) {
    if (left <= 0) break
    const t = Math.min(1, left / leg), a = points[i], b = points[i + 1]
    kept.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    left -= leg
  }
  return kept
}

/** Every fracture after `falls` falls, with the impact at 0, 0. Each fall
 * lengthens the cracks already there, and never moves them. */
export function cracks(falls: number): Crack[] {
  if (falls <= 0) return []
  const share = CRACK.spread[Math.min(falls, WORST) - 1]
  const random = generator(0x61a5)
  const found: Crack[] = []
  // Bearing and length. Uneven, and the longest pass above and below the aim.
  const arms: [bearing: number, length: number][] = [
    [0.5, 0.86], [-0.27, 0.8], [1.12, 0.52], [-0.85, 0.42], [1.9, 0.3], [-1.75, 0.27], [2.9, 0.16],
  ]
  for (const [bearing, length] of arms) {
    const points = run({ x: 0, y: 0 }, bearing, length, random)
    const side = random() < 0.5 ? 1 : -1
    found.push({ points: trim(points, share), depth: 0, side })
    // The long ones fork once. A fork waits for its parent to get there.
    const at = 0.42 + 0.2 * random(), swing = (random() < 0.5 ? 1 : -1) * (0.45 + 0.35 * random())
    const branch = run(trim(points, at).at(-1)!, bearing + swing, 0.42 * length, random)
    if (length > 0.4 && share > at) found.push({ points: trim(branch, (share - at) / (1 - at)), depth: 1, side: side > 0 ? -1 : 1 })
  }
  // A few short chords tie neighbouring arms together close to the blow. One
  // between every pair would look like a cobweb. They stay inside the shortest arm's first run.
  const order = found.filter(c => c.depth === 0).sort((a, b) => bearingOf(a) - bearingOf(b))
  for (const [i, arm] of order.entries()) {
    const next = order[(i + 1) % order.length]
    const ring = 0.025 + 0.035 * random()
    if (random() < 0.6) continue
    found.push({ points: [along(arm.points, ring), along(next.points, ring * (0.8 + 0.4 * random()))], depth: 1, side: 1 })
  }
  return found
}

const bearingOf = ({ points: [a, b] }: Crack) => Math.atan2(b.y - a.y, b.x - a.x)

function along(points: readonly Point[], distance: number): Point {
  const total = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
  return trim(points, Math.min(1, distance / total)).at(-1)!
}

/** The broken glass as a square RGBA map, CRACK.reach either side of the
 * impact. Red and green bend the picture, 128 for none. Blue is light lost in
 * the break and alpha light caught by its face. */
export function crackMap(falls: number, side = 512): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(side * side * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = pixels[i + 1] = 128
  const nearest = new Float32Array(side * side).fill(Infinity)
  const texel = 2 * CRACK.reach / side
  const pixel = (n: number) => (n + CRACK.reach) / texel - 0.5
  const { width, bend } = CRACK
  const edge = Math.max(width, 0.6 * texel) // never thinner than the map can hold

  for (const { points, depth, side: face } of cracks(falls)) {
    const legs = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
    const total = legs.reduce((sum, leg) => sum + leg, 0)
    let gone = 0
    for (const [n, leg] of legs.entries()) {
      const a = points[n], b = points[n + 1]
      const ux = (b.x - a.x) / leg, uy = (b.y - a.y) / leg
      const low = (p: number, q: number) => Math.max(0, Math.floor(pixel(Math.min(p, q) - bend)))
      const high = (p: number, q: number) => Math.min(side - 1, Math.ceil(pixel(Math.max(p, q) + bend)))
      for (let j = low(a.y, b.y); j <= high(a.y, b.y); j++) {
        for (let i = low(a.x, b.x); i <= high(a.x, b.x); i++) {
          const dx = (i + 0.5) * texel - CRACK.reach - a.x, dy = (j + 0.5) * texel - CRACK.reach - a.y
          const t = Math.min(leg, Math.max(0, dx * ux + dy * uy))
          const d = Math.hypot(dx - t * ux, dy - t * uy), at = j * side + i
          if (d >= bend || d >= nearest[at]) continue
          nearest[at] = d
          // A crack is widest at the blow and closes to nothing at its tip.
          const open = (1 - ((gone + t) / total) ** 2) * (depth ? 0.7 : 1)
          const across = dx * -uy + dy * ux >= 0 ? 1 : -1
          const push = across * open * (1 - d / bend) ** 2
          pixels[at * 4] = Math.round(128 + 127 * push * -uy)
          pixels[at * 4 + 1] = Math.round(128 + 127 * push * ux)
          pixels[at * 4 + 2] = Math.round(255 * open * Math.exp(-((d / edge) ** 2)))
          // The lit face sits just to one side of the dark line.
          const lit = (d * across * face - 1.5 * edge) / (1.1 * edge)
          pixels[at * 4 + 3] = Math.round(255 * open * Math.exp(-lit * lit))
        }
      }
      gone += leg
    }
  }
  return pixels
}

/** The map's square on a picture of this size, in clip space, and what one
 * unit of the shorter side measures across it. */
export function cover(width: number, height: number) {
  const unit = Math.min(width, height)
  return {
    centre: [2 * CRACK.at[0] - 1, 2 * CRACK.at[1] - 1] as const,
    half: [2 * CRACK.reach * unit / width, 2 * CRACK.reach * unit / height] as const,
    unit: [unit / width, unit / height] as const,
  }
}
