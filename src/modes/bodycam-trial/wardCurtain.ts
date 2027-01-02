// What is left of a ward curtain: the cloth itself, how it hangs and what
// moves it. Metres and seconds, Y up. No three import, so node can test it.
import { Builder, HALL, decayNoise, type Sheet } from './asylum.ts'

/** Drawn half across the left side of the hall, between the open side door and
 * the lamp beyond it, so the lamp glows through and the beam throws its shadow
 * down the wall. */
export const CURTAIN = {
  z: -4.95,
  from: -2.1, // against the wall
  to: -1, // where the rail ends
  rail: 2.42,
  hem: 0.24, // clear of the floor
  width: 1.6, // of cloth, gathered onto the shorter rail
  columns: 25,
  rows: 17,
  /** Hooks that have torn out. Every other column has one. */
  lost: [18, 20] as readonly number[],
} as const

export const DRAPE = {
  step: 1 / 60,
  rounds: 6,
  drag: 1.5, // per second
  draught: 0.55, // m/s², barely stirring
  body: 0.27, // radius of whoever walks into it
  tall: 1.78,
  /** Pushed this far from where it hangs, cloth starts to slide past the body,
   * and beyond the second distance it is free. */
  slip: [0.32, 0.62] as const,
  blast: 2.6, // m/s from a shot, close by
  reach: 2.6, // metres before that has halved
  bullet: 3.4, // m/s where the bullet goes through
  most: 7, // m/s
} as const

export interface Walker { x: number; z: number }

/** A sheet of points held together by threads. */
export class Drape {
  /** xyz of each point, row by row from the rail down. */
  readonly now: Float32Array
  private readonly last: Float32Array
  private readonly rest: Float32Array
  private readonly pinned: Uint8Array
  /** Pairs of points as offsets into `now`, how far apart the thread holds
   * them, and what share of the correction each end takes. */
  private readonly ends: Uint16Array
  private readonly lengths: Float32Array
  private readonly shares: Float32Array
  private spare = 0
  private time = 0

  constructor() {
    const { columns, rows, from, to, rail, hem, width, z, lost } = CURTAIN
    const count = columns * rows
    this.now = new Float32Array(count * 3)
    this.pinned = new Uint8Array(count)
    const across = width / (columns - 1), down = (rail - hem) / (rows - 1)
    const along = (to - from) / (columns - 1), fold = Math.sqrt(across ** 2 - along ** 2)
    const threads: { a: number; b: number; length: number }[] = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const i = r * columns + c
        // Hooks on the rail's line, a pleat bulging one way then the other between.
        this.now.set([from + c * along, rail - r * down, z + fold * [0, 1, 0, -1][c % 4]], i * 3)
        if (!r && c % 2 === 0 && !lost.includes(c)) this.pinned[i] = 1
        if (c) threads.push({ a: i - 1, b: i, length: across })
        if (r) threads.push({ a: i - columns, b: i, length: down })
        // Keeps the pleats open, and the sheet from shearing into a string.
        if (c > 1) threads.push({ a: i - 2, b: i, length: 2 * along })
        if (r > 1) threads.push({ a: i - 2 * columns, b: i, length: 2 * down })
      }
    }
    this.ends = Uint16Array.from(threads.flatMap(({ a, b }) => [a * 3, b * 3]))
    this.lengths = Float32Array.from(threads, t => t.length)
    this.shares = Float32Array.from(threads.flatMap(({ a, b }) => {
      const held = this.pinned[a] + this.pinned[b]
      return [a, b].map(end => this.pinned[end] || held === 2 ? 0 : held ? 1 : 0.5)
    }))
    this.last = this.now.slice()
    this.rest = this.now.slice()
    // Let the loose corner drop before anyone sees it, and call that hanging still.
    for (let i = 0; i < 240; i++) this.tick([], 0)
    this.last.set(this.now)
    this.rest.set(this.now)
  }

  private kick(i: number, x: number, y: number, z: number) {
    if (this.pinned[i]) return
    this.last[i * 3] -= x * DRAPE.step
    this.last[i * 3 + 1] -= y * DRAPE.step
    this.last[i * 3 + 2] -= z * DRAPE.step
  }

  /** A shot from (x, y, z) along a unit direction. The blast billows the whole
   * sheet and the bullet, if it goes through, snatches at one spot. */
  shot(from: readonly number[], way: readonly number[]) {
    const { now } = this
    for (let i = 0; i < this.pinned.length; i++) {
      const dx = now[i * 3] - from[0], dy = now[i * 3 + 1] - from[1], dz = now[i * 3 + 2] - from[2]
      const distance = Math.max(0.2, Math.hypot(dx, dy, dz))
      const push = DRAPE.blast / (1 + (distance / DRAPE.reach) ** 2) / distance
      const along = dx * way[0] + dy * way[1] + dz * way[2]
      const miss2 = Math.max(0, dx * dx + dy * dy + dz * dz - along * along)
      const pull = along > 0 ? DRAPE.bullet * Math.exp(-miss2 / 0.016) : 0
      this.kick(i, dx * push + way[0] * pull, dy * push + way[1] * pull, dz * push + way[2] * pull)
    }
  }

  /** Fixed steps, so a slow frame moves the cloth the same way as a fast one. */
  advance(dt: number, bodies: readonly Walker[], draught: number = DRAPE.draught) {
    this.spare += dt
    while (this.spare >= DRAPE.step) {
      this.spare -= DRAPE.step
      this.tick(bodies, draught)
    }
  }

  /** Carry one coordinate on at the speed it had, plus a push. */
  private drift(j: number, push: number, keep: number, most: number) {
    const { now, last } = this
    const v = Math.max(-most, Math.min(most, (now[j] - last[j]) * keep))
    last[j] = now[j]
    now[j] += v + push
  }

  private tick(bodies: readonly Walker[], draught: number) {
    const { now, rest, pinned, ends, lengths, shares } = this
    const h = DRAPE.step, keep = Math.exp(-DRAPE.drag * h), most = DRAPE.most * h
    this.time += h
    const t = this.time
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue
      const j = i * 3, x = now[j], y = now[j + 1]
      // Comes through the open doorway in slow breaths, a ripple across the folds.
      const gust = draught * (0.7 * Math.sin(0.8 * t) + 0.5 * Math.sin(1.7 * t + 3 * x + y))
      this.drift(j, 0.25 * gust * h * h, keep, most)
      this.drift(j + 1, -9.81 * h * h, keep, most)
      this.drift(j + 2, gust * h * h, keep, most)
    }
    for (let round = 0; round < DRAPE.rounds; round++) {
      for (let n = 0; n < lengths.length; n++) {
        const p = ends[2 * n], q = ends[2 * n + 1]
        const dx = now[q] - now[p], dy = now[q + 1] - now[p + 1], dz = now[q + 2] - now[p + 2]
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
        const pull = (d - lengths[n]) / d, f = pull * shares[2 * n], g = pull * shares[2 * n + 1]
        now[p] += dx * f
        now[p + 1] += dy * f
        now[p + 2] += dz * f
        now[q] -= dx * g
        now[q + 1] -= dy * g
        now[q + 2] -= dz * g
      }
    }
    for (const body of bodies) {
      if (Math.abs(body.z - CURTAIN.z) > 1.2 || body.x > CURTAIN.to + 1) continue
      for (let i = 0; i < pinned.length; i++) {
        const j = i * 3
        if (pinned[i] || now[j + 1] > DRAPE.tall) continue
        const dx = now[j] - body.x, dz = now[j + 2] - body.z, d = Math.hypot(dx, dz)
        if (d >= DRAPE.body) continue
        const strayed = Math.hypot(now[j] - rest[j], now[j + 2] - rest[j + 2])
        const [start, free] = DRAPE.slip
        const hold = 1 - Math.max(0, Math.min(1, (strayed - start) / (free - start)))
        const out = (DRAPE.body - d) * hold / Math.max(d, 1e-4)
        now[j] += dx * out
        now[j + 2] += dz * out
      }
    }
    // Nothing goes into the plaster behind it, or through the tiles.
    for (let i = 0; i < pinned.length; i++) {
      now[i * 3] = Math.max(-2.14, now[i * 3])
      now[i * 3 + 1] = Math.max(0.02, now[i * 3 + 1])
    }
  }
}

/** The rail, its flange on the wall and the rod up to the ceiling. In hall
 * coordinates, like the rest of the joinery, so the lamp halos can see it. */
export function railSheet(): Sheet {
  const { from, to, rail, z } = CURTAIN, y = rail + 0.03
  const b = new Builder(() => 0.5)
  b.tube('iron', [-HALL.wall, y, z], [to + 0.03, y, z], 0.013, 0.013, 8, 1.4)
  b.tube('iron', [to, y, z], [to, HALL.height, z], 0.008, 0.008, 6, 1.4)
  b.box('iron', [-HALL.wall + 0.012, y, z], [0.02, 0.1, 0.08], 0.005, 1.4)
  const { columns, lost } = CURTAIN
  for (let c = 0; c < columns; c += 2) {
    if (lost.includes(c)) continue
    const x = from + (to - from) * c / (columns - 1)
    b.box('iron', [x, rail + 0.012, z], [0.005, 0.05, 0.034], 0, 1.4)
  }
  return b.sheets.get('iron')!
}

/** Texture coordinates, u along the rail and v up from the hem. */
export function drapeUv(): Float32Array {
  const { columns, rows } = CURTAIN
  return Float32Array.from({ length: columns * rows * 2 }, (_, i) => {
    const point = i >> 1
    return i & 1 ? 1 - Math.floor(point / columns) / (rows - 1) : (point % columns) / (columns - 1)
  })
}

export function drapeIndex(): number[] {
  const { columns, rows } = CURTAIN
  const index: number[] = []
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const i = r * columns + c
      index.push(i, i + columns, i + 1, i + 1, i + columns, i + columns + 1)
    }
  }
  return index
}

const ease = (x: number, from: number, to: number) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Yellowed cotton as sRGB, with the holes in alpha. Row 0 is the hem. */
export function curtainCloth(width = 128, height = 256): Uint8Array<ArrayBuffer> {
  const side = 128, noise = decayNoise(side)
  const texel = (channel: number, x: number, y: number) =>
    noise[4 * ((((y % side) + side) % side) * side + (((x % side) + side) % side)) + channel] / 255
  const field = (channel: number, u: number, v: number) => {
    const x = Math.floor(u * side), y = Math.floor(v * side), fx = u * side - x, fy = v * side - y
    const low = texel(channel, x, y) * (1 - fx) + texel(channel, x + 1, y) * fx
    const high = texel(channel, x, y + 1) * (1 - fx) + texel(channel, x + 1, y + 1) * fx
    return low * (1 - fy) + high * fy
  }
  const pixels = new Uint8Array(width * height * 4)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width, v = (j + 0.5) / height
      const cloud = field(0, u, v), fine = field(1, 2 * u, 3 * v), blot = field(2, 0.7 * u + 0.2, v)
      let light = 0.62 + 0.09 * (fine - 0.5) - 0.13 * ease(cloud, 0.45, 0.9)
      // Damp drawn up from the floor, with a dark tide line where it stopped.
      const tide = 0.2 + 0.24 * field(0, u, 0.31)
      const wet = 1 - ease(v, tide - 0.05, tide)
      const line = Math.exp(-(((v - tide) / 0.014) ** 2))
      light *= 1 - 0.28 * wet - 0.3 * line
      let r = light, g = light * (0.965 - 0.05 * wet), b = light * (0.83 - 0.16 * wet - 0.1 * line)
      // Rust running down from the hooks.
      const hook = Math.abs(((u * 12 + 0.5) % 1) - 0.5) / 12
      const rust = 0.7 * ease(v, 0.99 - 0.3 * field(1, Math.round(u * 12) * 0.137, 0.5), 1) * (1 - ease(hook, 0.004, 0.016))
      // Someone caught hold of it and slid down: four fingers, long since dry.
      const drag = (0.6 - v) / 0.26, finger = (u - 0.6 - 0.05 * drag) / 0.034
      const grip = drag > 0 && drag < 1 && finger > 0 && finger < 4
        ? ease(Math.sin(Math.PI * (finger % 1)), 0.2, 0.7) * (1 - drag) ** 0.6 * ease(drag, 0, 0.04) : 0
      const blood = Math.max(0.9 * grip * ease(fine, 0.1, 0.5), 0.8 * ease(blot + 0.1 * (fine - 0.5), 0.74, 0.84) * ease(0.75 - v, 0, 0.2))
      const mix = (amount: number, to: readonly number[]) => {
        r += (to[0] - r) * amount
        g += (to[1] - g) * amount
        b += (to[2] - b) * amount
      }
      mix(rust, [0.36, 0.22, 0.12])
      mix(blood, [0.24, 0.1, 0.07])
      // Rotten at the hem, ripped up from it once, and moth holes.
      const ragged = 0.015 + 0.1 * field(1, 1.7 * u, 0.13) ** 2
      const rip = 0.36 + 0.035 * (field(1, 0.4, 2 * v) - 0.5) - u
      const gape = 0.028 * (1 - ease(v, 0.05, 0.42))
      const gone = v < ragged || (v < 0.42 && Math.abs(rip) < gape) || (fine > 0.86 && cloud > 0.52)
      pixels.set([r, g, b, gone ? 0 : 1].map(c => Math.round(255 * Math.max(0, Math.min(1, c)))), 4 * (j * width + i))
    }
  }
  return pixels
}
