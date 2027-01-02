// Where blood lands, and what it leaves there. Metres, seconds and radians.
// No three import, so node can test it.
import { HALL, type Vec } from './asylum.ts'
import type { Part } from './zombieBrain.ts'

type Random = () => number

/** Columns of the stain sheet, in order. */
export const SHAPES = ['splash', 'streak', 'mist', 'runs'] as const
export type Shape = typeof SHAPES[number]

/** How much leaves the wound: thrown drops, the widest stain, and drips below. */
export const WOUND: Record<Part, { drops: number; size: number; drips: number }> = {
  head: { drops: 15, size: 0.8, drips: 2 },
  torso: { drops: 10, size: 0.58, drips: 3 },
  limb: { drops: 4, size: 0.34, drips: 2 },
}

export function spatterBudget(quality: string) {
  return quality === 'low' ? { vertices: 9000, sheet: 128, share: 0.55 } : { vertices: 30000, sheet: 256, share: 1 }
}

/** The player's own Gore setting, as a multiple of the size and the number. */
export function goreAmount(gore: string): number {
  return gore === 'off' ? 0 : gore === 'reduced' ? 0.5 : 1
}

export interface Landing {
  at: Vec
  /** Out of the surface, and the stain's own right. Its up is normal x right. */
  normal: Vec
  right: Vec
  width: number
  height: number
  shape: Shape
  /** Seconds after the shot. */
  delay: number
}

const GRAVITY = 9.8
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => {
  const size = Math.hypot(...a) || 1
  return [a[0] / size, a[1] / size, a[2] / size]
}

/** Follow a drop to the first side of the hall it meets. Ribs, rails and doors
 * stand within a hand's breadth of these planes, and the stain is moulded onto
 * them afterwards. */
export function fall(from: Vec, v: Vec, floor = 0): { time: number; at: Vec; normal: Vec; way: Vec } {
  let time = Infinity, normal: Vec = [0, 1, 0]
  const meet = (t: number, n: Vec) => {
    if (t >= 0 && t < time) {
      time = t
      normal = n
    }
  }
  const down = Math.max(0, from[1] - floor)
  meet((v[1] + Math.sqrt(v[1] * v[1] + 2 * GRAVITY * down)) / GRAVITY, [0, 1, 0])
  const rise = v[1] * v[1] - 2 * GRAVITY * (floor + HALL.height - from[1])
  if (v[1] > 0 && rise > 0) meet((v[1] - Math.sqrt(rise)) / GRAVITY, [0, -1, 0])
  if (v[0]) meet((Math.sign(v[0]) * HALL.wall - from[0]) / v[0], [-Math.sign(v[0]), 0, 0])
  if (v[2]) meet(((v[2] > 0 ? HALL.near : HALL.far) - from[2]) / v[2], [0, 0, -Math.sign(v[2])])
  return {
    time, normal, way: unit([v[0], v[1] - GRAVITY * time, v[2]]),
    at: [from[0] + v[0] * time, from[1] + v[1] * time - GRAVITY * time * time / 2, from[2] + v[2] * time],
  }
}

/** A drop that strikes square leaves a round stain. One that skims in leaves a
 * long one, pointing the way it was going. */
function stain(from: Vec, v: Vec, size: number, floor: number, random: Random, fine = false): Landing {
  const { time, at, normal, way } = fall(from, v, floor)
  const into = Math.min(1, Math.abs(dot(way, normal)))
  const long = into < 0.8 && !fine
  let along: Vec = [way[0] - dot(way, normal) * normal[0], way[1] - dot(way, normal) * normal[1], way[2] - dot(way, normal) * normal[2]]
  if (!long) {
    // Any way round will do.
    const a = 6.283 * random(), u = unit(cross(Math.abs(normal[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0], normal)), w = cross(normal, u)
    along = [0, 1, 2].map(i => Math.cos(a) * u[i] + Math.sin(a) * w[i]) as unknown as Vec
  }
  const stretch = long ? Math.min(2.6, 1 / Math.max(0.2, into)) : 1
  return {
    at, normal, right: unit(along), width: size * stretch, height: size,
    shape: fine ? 'mist' : long ? 'streak' : 'splash', delay: time,
  }
}

/** Everything one hit throws, soonest to land first. `exit` is where the round
 * leaves the body and `way` its unit direction. */
export function bleed(exit: Vec, way: Vec, part: Part, random: Random, share = 1, floor = 0, gore = 1): Landing[] {
  if (gore <= 0) return []
  const { drops, drips } = WOUND[part], size = WOUND[part].size * gore
  const side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, way)
  const thrown = (speed: number, spread: number): Vec => {
    const a = 6.283 * random(), r = spread * Math.sqrt(random())
    return [0, 1, 2].map(i => speed * (way[i] + r * (Math.cos(a) * side[i] + Math.sin(a) * up[i]))) as unknown as Vec
  }
  const landings: Landing[] = []
  // One heavy part follows the round to the wall. Another falls short, onto
  // the floor behind the body. The rest fans out around them.
  const count = Math.max(3, Math.round(drops * share * gore))
  for (let i = 0; i < count; i++) {
    const main = i < 2
    const speed = i === 0 ? 8.5 : main ? 2.9 : 2 + 5.5 * random()
    const wide = main ? size : size * (0.3 + 0.42 * random() ** 2)
    const landing = stain(exit, thrown(speed, main ? 0.06 : 0.75), wide, floor, random, !main && i % 4 === 3)
    landings.push(landing)
    // Too much to stay put on a wall.
    if (landing.normal[1] === 0 && landing.shape !== 'mist' && (main || wide > size * 0.4)) {
      const reach = wide * (1.1 + 0.5 * random()), n = landing.normal
      landings.push({
        at: [landing.at[0], landing.at[1] - reach * 0.42, landing.at[2]], normal: n, right: cross([0, 1, 0], n),
        width: wide * 0.75, height: reach, shape: 'runs', delay: landing.delay,
      })
    }
  }
  for (let i = 0; i < drips; i++) {
    const v: Vec = [0.7 * (random() - 0.5), 0.5 * random(), 0.7 * (random() - 0.5)]
    const landing = stain(exit, v, 0.11 + 0.13 * random(), floor, random)
    landings.push({ ...landing, delay: landing.delay + 0.25 * i * random() })
  }
  return landings.sort((a, b) => a.delay - b.delay)
}

// ---- moulding a stain onto the set ----

/** Loose triangles, nine numbers each, with a box around every one. */
export interface Soup { corners: Float32Array; boxes: Float32Array }

export function makeSoup(corners: Float32Array): Soup {
  const boxes = new Float32Array(corners.length / 9 * 6)
  for (let t = 0; t < corners.length / 9; t++) {
    for (let k = 0; k < 3; k++) {
      const a = corners[t * 9 + k], b = corners[t * 9 + 3 + k], c = corners[t * 9 + 6 + k]
      boxes[t * 6 + k] = Math.min(a, b, c)
      boxes[t * 6 + 3 + k] = Math.max(a, b, c)
    }
  }
  return { corners, boxes }
}

/** How far a stain reaches out from its plane, over ribs and rails, and back
 * into door frames. A floor is flat, and must not climb onto the furniture. */
const REACH = { wall: [0.24, 0.12], floor: [0.03, 0.03] } as const

export interface Moulded { position: number[]; normal: number[]; uv: number[] }

/** Cut the set's own triangles to the stain's outline, so it bends over every
 * moulding and stops at every edge. Empty where there is nothing to land on. */
export function mould({ at, normal: n, right: r, width, height }: Landing, soup: Soup): Moulded {
  const u = cross(n, r), out: Moulded = { position: [], normal: [], uv: [] }
  const [front, back] = Math.abs(n[1]) > 0.5 ? REACH.floor : REACH.wall
  const low: number[] = [], high: number[] = []
  for (let k = 0; k < 3; k++) {
    const flat = Math.abs(r[k]) * width / 2 + Math.abs(u[k]) * height / 2
    low.push(at[k] - flat + Math.min(n[k] * front, -n[k] * back))
    high.push(at[k] + flat + Math.max(n[k] * front, -n[k] * back))
  }
  const { corners, boxes } = soup
  for (let t = 0, b = 0; b < boxes.length; t += 9, b += 6) {
    if (boxes[b] > high[0] || boxes[b + 3] < low[0] || boxes[b + 1] > high[1] || boxes[b + 4] < low[1]
      || boxes[b + 2] > high[2] || boxes[b + 5] < low[2]) continue
    const corner = (i: number): Vec => [corners[t + i], corners[t + i + 1], corners[t + i + 2]]
    const p = corner(0), q = corner(3), s = corner(6)
    const face = unit(cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [s[0] - p[0], s[1] - p[1], s[2] - p[2]]))
    if (dot(face, n) < 0.2) continue // edge on, or facing away
    // Into the stain's own box: x and y run -1..1, z is metres off its plane.
    let shape = [p, q, s].map((c): Vec => {
      const d: Vec = [c[0] - at[0], c[1] - at[1], c[2] - at[2]]
      return [2 * dot(d, r) / width, 2 * dot(d, u) / height, dot(d, n)]
    })
    for (const [axis, sign, limit] of [[0, 1, 1], [0, -1, 1], [1, 1, 1], [1, -1, 1], [2, 1, front], [2, -1, back]]) {
      const kept: Vec[] = []
      shape.forEach((a, i) => {
        const c = shape[(i + 1) % shape.length], da = limit - sign * a[axis], dc = limit - sign * c[axis]
        if (da >= 0) kept.push(a)
        if (da * dc < 0) {
          const m = da / (da - dc)
          kept.push([a[0] + (c[0] - a[0]) * m, a[1] + (c[1] - a[1]) * m, a[2] + (c[2] - a[2]) * m])
        }
      })
      shape = kept
    }
    for (let i = 1; i + 1 < shape.length; i++) {
      for (const [x, y, z] of [shape[0], shape[i], shape[i + 1]]) {
        const a = x * width / 2, c = y * height / 2, lift = z + 0.0008
        out.position.push(at[0] + r[0] * a + u[0] * c + n[0] * lift, at[1] + r[1] * a + u[1] * c + n[1] * lift, at[2] + r[2] * a + u[2] * c + n[2] * lift)
        out.normal.push(...face)
        out.uv.push(x / 2 + 0.5, y / 2 + 0.5)
      }
    }
  }
  return out
}

// ---- the stains themselves ----

/** Rows of the sheet. Each is a different take on every shape, because the
 * same stain twice in one hall gives it away as a picture. */
export const TAKES = 3

/** One square per shape, side by side, and one row per take. Red and green are
 * the slope of the surface, blue when that part is reached as a run creeps down
 * (0 at once, 1 last), alpha how thick it lies. */
export function stainSheet(side: number, random: Random) {
  const width = side * SHAPES.length, height = side * TAKES, pixels = new Uint8Array(width * height * 4)
  for (let cell = 0; cell < SHAPES.length * TAKES; cell++) {
    const column = cell % SHAPES.length, row = Math.floor(cell / SHAPES.length), shape = SHAPES[column]
    const depth = new Float32Array(side * side), late = new Float32Array(side * side)
    const smallest = 1.6 / side
    /** A bead of liquid with a ragged edge, long in its own x. */
    function bead(cx: number, cy: number, rx: number, ry: number, angle = 0, thick = 1, rough = 0.16, edge = 6) {
      rx = Math.max(rx, smallest)
      ry = Math.max(ry, smallest)
      const c = Math.cos(angle), s = Math.sin(angle)
      const waves = Array.from({ length: edge }, (_, i) => [i + 2, rough * random() / Math.sqrt(i + 1), 6.283 * random()])
      const swell = 1 + waves.reduce((sum, [, size]) => sum + size, 0), reach = Math.max(rx, ry) * Math.min(1.6, swell)
      const pixel = (v: number) => Math.min(side - 1, Math.max(0, Math.floor((v + 1) * side / 2)))
      for (let j = pixel(cy - reach); j <= pixel(cy + reach); j++) {
        for (let i = pixel(cx - reach); i <= pixel(cx + reach); i++) {
          const dx = (i + 0.5) * 2 / side - 1 - cx, dy = (j + 0.5) * 2 / side - 1 - cy
          const x = (dx * c + dy * s) / rx, y = (dy * c - dx * s) / ry, far = Math.sqrt(x * x + y * y)
          if (far >= swell) continue // most of the square, and well before the slow part
          const a = Math.atan2(y, x), d = far / (1 + waves.reduce((sum, [n, size, at]) => sum + size * Math.sin(n * a + at), 0))
          // Domed, with the pull of a wet edge.
          if (d < 1) depth[j * side + i] = Math.max(depth[j * side + i], thick * (1 - d * d) ** 0.6)
        }
      }
    }
    /** Mostly pinpricks, now and then a fat one. */
    const drop = (most: number) => 0.005 + most * random() ** 7

    if (shape === 'splash') {
      // A burst never opens evenly. It is thrown out along a few sides, dense
      // where it struck and breaking into separate drops as it spreads.
      const sides = Array.from({ length: 4 }, () => ({ a: 6.283 * random(), far: 0.45 + 0.45 * random() }))
      for (let i = 0; i < 9; i++) {
        const { a, far } = sides[i % 4], r = 0.3 * far * random(), size = 0.08 + 0.13 * random()
        bead(r * Math.cos(a), r * Math.sin(a), size, size * (0.6 + 0.4 * random()), 6.283 * random(), i < 4 ? 1 : 0.2 + 0.5 * random(), 0.4, 9)
      }
      for (let i = 0; i < 330; i++) {
        const { a: way, far } = sides[Math.floor(4 * random())], stray = random() < 0.35
        const a = stray ? 6.283 * random() : way + 0.9 * (random() + random() - 1)
        const r = 0.08 + (stray ? 0.75 : far) * random() ** 1.5, size = drop(0.045) * (1.15 - 0.6 * r)
        bead(r * Math.cos(a), r * Math.sin(a), size * (1 + 0.8 * random()), size, a, 0.35 + 0.6 * random(), 0.2, 4)
      }
    } else if (shape === 'streak') {
      // Thrown from the left. Heavy where it first lands, breaking up as it goes.
      for (let i = 0; i < 7; i++) {
        const x = -0.62 + 0.5 * random(), size = 0.06 + 0.09 * random()
        bead(x, 0.26 * (random() - 0.5), size * 1.7, size, 0.3 * (random() - 0.5), i < 3 ? 1 : 0.25 + 0.5 * random(), 0.4, 9)
      }
      for (let i = 0; i < 230; i++) {
        const far = random() ** 1.6, a = 0.8 * (random() + random() - 1), r = 0.15 + 1.5 * far
        const x = -0.85 + r * Math.cos(a), y = r * Math.sin(a) * 0.8, size = drop(0.042) * (1.2 - 0.6 * far)
        if (Math.abs(x) < 0.86 && Math.abs(y) < 0.9) bead(x, y, size * (1.5 + 2.5 * random()), size, a, 0.85 - 0.4 * far * random(), 0.12, 4)
      }
    } else if (shape === 'mist') {
      // Drifts, not an even dusting.
      const drifts = Array.from({ length: 3 }, () => ({ x: 0.7 * (random() - 0.5), y: 0.7 * (random() - 0.5) }))
      for (let i = 0; i < 210; i++) {
        const { x, y } = drifts[i % 3], a = 6.283 * random(), r = 0.58 * random(), size = drop(0.026)
        bead(x + r * Math.cos(a), y + r * Math.sin(a), size, size, a, 0.4 + 0.3 * random(), 0.1, 3)
      }
    } else {
      // Each finds its own way down, from its own height and at its own speed.
      // They start inside the heavy middle of the stain that feeds them.
      const paths = Array.from({ length: 6 }, () => ({ x: 0.6 * (random() + random() - 1), top: 0.94 - 0.35 * random() ** 2, slow: 0.6 + 0.4 * random() }))
      for (const { x, top } of paths) {
        const long = 0.25 + 1.45 * random() ** 1.7, wide = 0.012 + 0.026 * random() ** 2, tip = Math.max(-0.9, top - long)
        const phase = 6.283 * random(), sway = (y: number) => x + 0.016 * Math.sin(4 * y + phase) + 0.006 * Math.sin(17 * y + 2 * phase)
        for (let j = 0; j < side; j++) {
          const y = (j + 0.5) * 2 / side - 1
          if (y < tip || y > top) continue
          // It thins behind the bead at its head, and pools where it caught.
          const trail = 0.55 + 0.45 * (top - y) / (top - tip) + 0.2 * Math.sin(9 * y + phase)
          for (let k = 0; k < side; k++) {
            const off = Math.abs((k + 0.5) * 2 / side - 1 - sway(y)) / Math.max(wide * trail, smallest)
            if (off < 1) depth[j * side + k] = Math.max(depth[j * side + k], (0.3 + 0.5 * trail) * (1 - off * off) ** 0.6)
          }
        }
        bead(sway(tip), tip, wide * 1.35, wide * 2, 0, 1, 0.05, 2)
      }
      // Whole columns, so that filtering never mixes times within a run.
      for (let k = 0; k < side; k++) {
        const x = (k + 0.5) * 2 / side - 1
        const { slow } = paths.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)
        for (let j = 0; j < side; j++) {
          late[j * side + k] = Math.min(1, Math.max(0, slow * (0.92 - ((j + 0.5) * 2 / side - 1)) / 1.85))
        }
      }
    }
    const at = (i: number, j: number) => depth[Math.min(side - 1, Math.max(0, j)) * side + Math.min(side - 1, Math.max(0, i))]
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const k = ((row * side + j) * width + column * side + i) * 4, lean = side / 128 * 0.75
        const nx = (at(i - 1, j) - at(i + 1, j)) * lean, ny = (at(i, j - 1) - at(i, j + 1)) * lean, size = Math.hypot(nx, ny, 1)
        pixels[k] = Math.round(127.5 + 127.5 * nx / size)
        pixels[k + 1] = Math.round(127.5 + 127.5 * ny / size)
        pixels[k + 2] = Math.round(255 * late[j * side + i])
        // Clear at the border, so no stain is cut off square.
        const rim = Math.min(i, j, side - 1 - i, side - 1 - j)
        pixels[k + 3] = rim < 2 ? 0 : Math.round(255 * depth[j * side + i])
      }
    }
  }
  return { pixels, width, height }
}

/** A ring of vertices. New stains push out the oldest, always whole. */
export function makeRing(capacity: number) {
  let kept: { start: number; count: number }[] = [], next = 0
  return (count: number): { start: number; evicted: { start: number; count: number }[] } | null => {
    if (count <= 0 || count > capacity) return null
    if (next + count > capacity) next = 0
    const start = next
    next += count
    const evicted = kept.filter(s => s.start < next && s.start + s.count > start)
    kept = kept.filter(s => !evicted.includes(s))
    kept.push({ start, count })
    return { start, evicted }
  }
}
