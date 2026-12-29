// A pistol round through a wall lamp. Metres, seconds and radians, in the
// lamp's own space unless it says otherwise. No three import, so node can test it.
import { generator, type Sheet } from './asylum.ts'
import { band, level, seeded } from './foley.ts'
import { dropChip, throwChip, type Chip, type Vec } from './impacts.ts'

export const LAMP = {
  /** What a round has to touch: a little more than the cloth, from hem to hem. */
  radius: 0.135, reach: 0.055,
  /** The filament burns up for this long, then its glow dies away. */
  flare: 0.05, ember: 0.11,
  bright: 1.7,
  /** Pieces of the bulb. */
  shards: 14,
} as const

/** Brightness this long after the hit, as a share of the lamp's own. It rises
 * once and only falls from there, so no lamp can ever strobe. */
export function dying(age: number, calm = false): number {
  if (calm) return Math.max(0, 1 - age / 0.3)
  if (age < LAMP.flare) return LAMP.bright
  const left = 0.45 * Math.exp(-(age - LAMP.flare) / LAMP.ember)
  return left < 0.004 ? 0 : left
}

const HEIGHT = 0.1, TOP = 0.085, BOTTOM = 0.13, ROUND = 72, ROWS = 16
const rim = (y: number) => TOP + (BOTTOM - TOP) * (HEIGHT - y) / (2 * HEIGHT)

/** The dead shade: dusty pleats, no light of their own, with a small hole where
 * the round went in and a torn one where it came out. `way` is the shot's. */
export function brokenShade(way: Vec, seed: number): Sheet {
  const random = generator(seed)
  const sheet: Sheet = { position: [], normal: [], uv: [], color: [], index: [] }
  const out = Math.atan2(way[0], way[2])
  const holes = [
    { at: out + Math.PI, y: 0.02 * random(), wide: 0.017 },
    { at: out, y: -0.01 - 0.02 * random(), wide: 0.046 },
  ].map(h => ({ ...h, waves: [2, 3, 5].map(n => ({ n, size: 0.3 * random(), at: 6.3 * random() })) }))
  /** Cloth inside a hole is drawn back to its ragged edge. Null if it wasn't. */
  function tear(a: number, y: number): [a: number, y: number] | null {
    for (const h of holes) {
      const off = a - h.at, x = Math.atan2(Math.sin(off), Math.cos(off)) * rim(y), dy = (y - h.y) * 0.75
      const turn = Math.atan2(dy, x), from = Math.max(1e-6, Math.hypot(x, dy))
      const edge = h.wide * h.waves.reduce((r, w) => r + w.size * Math.sin(w.n * turn + w.at), 1)
      if (from < edge) {
        const to = h.y + dy * edge / from / 0.75
        return [a + x * (edge / from - 1) / rim(y), Math.min(HEIGHT, Math.max(-HEIGHT, to))]
      }
    }
    return null
  }
  const lean = Math.atan2(BOTTOM - TOP, 2 * HEIGHT)

  // Two skins, so the lining shows from below and through the tear.
  for (const skin of [1, -1]) {
    const start = sheet.position.length / 3
    const gone: boolean[] = [], flat: (readonly [a: number, y: number])[] = []
    for (let row = 0; row <= ROWS; row++) {
      for (let i = 0; i <= ROUND; i++) {
        const whole = [i * 2 * Math.PI / ROUND, -HEIGHT + 2 * HEIGHT * row / ROWS] as const
        const torn = tear(...whole), [a, y] = torn ?? whole, fold = torn ? 0.5 : i % 2
        gone.push(!!torn)
        flat.push([a, y])
        const r = rim(y) - 0.003 * fold - (skin < 0 ? 0.0015 : 0)
        sheet.position.push(r * Math.sin(a), y, r * Math.cos(a))
        sheet.normal.push(skin * Math.cos(lean) * Math.sin(a), skin * Math.sin(lean), skin * Math.cos(lean) * Math.cos(a))
        sheet.uv.push(a * BOTTOM, y)
        const hem = row === 0 || row === ROWS ? 0.35 : 1
        const shade = hem * (1 - 0.28 * fold) * (0.86 + 0.14 * Math.cos(3 * a + 9 * y)) * (skin < 0 ? 0.7 : 1)
        sheet.color.push(shade, 0.86 * shade, 0.68 * shade)
      }
    }
    for (let row = 0; row < ROWS; row++) {
      for (let i = 0; i < ROUND; i++) {
        const k = row * (ROUND + 1) + i
        if ([k, k + 1, k + ROUND + 1, k + ROUND + 2].every(n => gone[n])) continue
        for (const [p, q, r] of [[k, k + 1, k + ROUND + 2], [k, k + ROUND + 2, k + ROUND + 1]]) {
          // Drawing back the edge can fold a sliver over on itself. Drop it.
          const [a, b, c] = [flat[p], flat[q], flat[r]]
          if ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 1e-4) continue
          sheet.index.push(start + p, start + (skin > 0 ? q : r), start + (skin > 0 ? r : q))
        }
      }
    }
  }
  return sheet
}

/** Bulb glass, some thrown on by the round and some straight back. World space. */
export function burst(at: Vec, way: Vec, count: number, random: () => number): Chip[] {
  const back = way.map(k => -k) as unknown as Vec
  return Array.from({ length: count }, (_, i) => throwChip(at, i % 3 ? back : way, way, 'tile', random))
}

/** As any other chip, but the lamp hangs a hand's breadth from a wall. */
export function dropShard(c: Chip, dt: number, floor: number, wall: number) {
  dropChip(c, dt, floor)
  if (Math.abs(c.x) <= wall) return
  c.x = Math.sign(c.x) * wall
  c.vx *= -0.2
}

/** Seconds for glass to drop from the lamp to the tiles. */
export const FALL = 0.62

/** The bulb goes, its glass rings, and then the pieces reach the floor. */
export function bulbPop(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 1.4))
  const crack = band(random, sr, 1400, 9000)
  for (let i = 0; i < sr * 0.12; i++) {
    const t = i / sr
    d[i] = 2.4 * crack() * Math.exp(-t / 0.006) + 0.8 * Math.sin(2 * Math.PI * 210 * t) * Math.exp(-t / 0.014)
  }
  function ring(at: number, volume: number) {
    const pitch = 2600 + 4800 * random(), decay = 0.012 + 0.04 * random(), start = Math.floor(at * sr)
    for (let i = 0; i < sr * decay * 6 && start + i < d.length; i++) {
      const t = i / sr
      d[start + i] += volume * (Math.sin(2 * Math.PI * pitch * t) + 0.5 * Math.sin(2 * Math.PI * pitch * 1.53 * t)) * Math.exp(-t / decay)
    }
  }
  for (let n = 0; n < 9; n++) ring(0.004 + 0.09 * random(), 0.35 * (0.4 + 0.6 * random()))
  for (let n = 0; n < 16; n++) ring(FALL + 0.4 * random() ** 1.6, 0.3 * (0.3 + 0.7 * random()))
  return level(d, 0.85)
}
