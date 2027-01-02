// Old webs in the corners the brooms never reached: where they hang, and how
// the air moves them. Metres and seconds, Y up. No three import, so node can
// test it.
import { DOORS, HALL, LAMPS, RIBS, generator, type Vec } from './asylum.ts'

export const COBWEB = {
  /** Half width of a clean thread and of one furred with dust. */
  thin: 0.0006,
  furred: 0.0032,
  /** Steps along each thread. */
  steps: 8,
  /** Pull back to rest, and drag, per second. About one slow swing. */
  pull: 42,
  drag: 4.2,
  /** Metres per second a shot gives a web right at the muzzle, and the
   * distance at which that has halved. */
  blast: 2.4,
  reach: 1.6,
  /** Share of a passer-by's speed the web picks up each second. */
  wake: 3,
  wakeReach: 1.3,
  /** As far as a web can stretch before its anchors hold it. */
  most: 0.16,
  /** Metres the draught moves the loosest thread. */
  draught: 0.007,
} as const

/** Lower than this a head would go through it. */
export const HEADROOM = 2.05

type Random = () => number
/** A thread with one point more than it has steps. `loose` is how freely each
 * point moves: 0 where it is stuck to something. */
interface Thread { points: Vec[]; loose: number[]; dust: number }
export interface Web { centre: Vec; threads: Thread[] }

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const along = (a: Vec, b: Vec, t: number): Vec => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

/** Slung between two points. It hangs in a shallow curve, lowest halfway. */
function slung(a: Vec, b: Vec, sag: number, looseA: number, looseB: number, dust: number): Thread {
  const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const points: Vec[] = [], loose: number[] = []
  for (let i = 0; i <= COBWEB.steps; i++) {
    const t = i / COBWEB.steps, belly = 4 * t * (1 - t)
    const p = along(a, b, t)
    points.push([p[0], p[1] - sag * span * belly, p[2]])
    loose.push(mix(looseA, looseB, t) + Math.min(1, 1.3 * span) * belly * 0.7)
  }
  return { points, loose, dust }
}

/** Broken at one end, and curling where it has shrunk. */
function trailing(a: Vec, length: number, loose: number, random: Random): Thread {
  const turn = 6.3 * random(), curl = 0.05 * length * (0.4 + random())
  const points: Vec[] = [], give: number[] = []
  for (let i = 0; i <= COBWEB.steps; i++) {
    const t = i / COBWEB.steps, r = curl * t * t, angle = turn + 5 * t
    points.push([a[0] + r * Math.cos(angle), a[1] - length * t, a[2] + r * Math.sin(angle)])
    give.push(loose + 1.4 * t * Math.min(1, 2 * length))
  }
  return { points, loose: give, dust: 0.5 + 0.5 * random() }
}

/** A tangle across a corner. `from` and `to` each pick a spot on one of the
 * two surfaces it is stuck to, given 0 (deep in the corner) to 1. */
function corner(from: (u: number) => Vec, to: (u: number) => Vec, strands: number, random: Random): Web {
  const main: Thread[] = []
  for (let i = 0; i < strands; i++) {
    const u = (i + 0.4 + 0.6 * random()) / strands
    main.push(slung(from(u), to(Math.min(1, u * (0.75 + 0.4 * random()))), 0.05 + 0.1 * random(), 0, 0, 0.35 + 0.65 * random()))
  }
  // Shorter threads tie each strand to a neighbour, at no particular place.
  const threads = [...main]
  const pick = (t: Thread, at: number): [Vec, number] => [t.points[at], t.loose[at]]
  for (let i = 0; i < strands * 5; i++) {
    const k = Math.floor(random() * (strands - 1)), skip = random() < 0.25 && k + 2 < strands ? 2 : 1
    const at = 1 + Math.floor(random() * (COBWEB.steps - 1))
    const near = Math.min(COBWEB.steps - 1, Math.max(1, at + Math.round(2 * random() - 1)))
    const [a, la] = pick(main[k], at), [b, lb] = pick(main[k + skip], near)
    threads.push(slung(a, b, 0.04 + 0.12 * random(), la, lb, 0.6 * random()))
  }
  for (let i = 0; i < 3; i++) {
    const strand = main[Math.floor(strands * (0.4 + 0.6 * random()))] ?? main[strands - 1]
    const [a, la] = pick(strand, 2 + Math.floor(random() * (COBWEB.steps - 3)))
    threads.push(trailing(a, Math.min(a[1] - HEADROOM - 0.05, 0.08 + 0.22 * random()), la, random))
  }
  return { centre: main[Math.floor(strands / 2)].points[COBWEB.steps / 2], threads }
}

/** Every web in the part of the hall the player can reach. */
export function buildCobwebs(seed = 1931): Web[] {
  const random = generator(seed), webs: Web[] = []
  const jitter = (size: number) => size * (2 * random() - 1)
  const beam = 3.26, post = 2.05 // underside and inner face, from asylum.ts
  for (const z of RIBS.filter(z => z > HALL.far)) {
    for (const side of [-1, 1]) {
      const wide = 0.5 + 0.5 * random(), tall = 0.35 + 0.5 * random()
      // From the beam, out past the bracket, down to the post below it.
      webs.push(corner(
        u => [side * (1.86 - wide * u), beam, z + jitter(0.08)],
        u => [side * post, 3.1 - tall * u, z + jitter(0.08)], 8, random))
    }
    // Strands left hanging from the middle of the beam.
    const x = jitter(0.55), threads: Thread[] = []
    for (let i = 0; i < 6; i++) {
      threads.push(trailing([x + jitter(0.3), beam, z + jitter(0.09)], 0.12 + 0.5 * random() ** 2, 0, random))
    }
    webs.push({ centre: [x, beam - 0.2, z], threads })
  }
  for (const { side, z } of LAMPS) {
    // Off the top of the shade, back up to the plaster.
    webs.push(corner(
      u => [side * (1.93 - 0.08 * u), 2.232, z + jitter(0.03)],
      u => [side * HALL.wall, 2.36 + 0.42 * u, z + 0.3 * u + jitter(0.12)], 6, random))
  }
  // The head of the open double doors, both corners.
  for (const side of [-1, 1]) {
    const wide = side < 0 ? 0.5 : 0.32
    webs.push(corner(
      u => [side * (0.84 - wide * u), 2.765, HALL.far + 0.06 + jitter(0.03)],
      u => [side * 0.855, 2.74 - (wide + 0.12) * u, HALL.far + 0.06 + jitter(0.03)], 7, random))
  }
  // Side doors: a drape from the moulding to the plaster above it.
  for (const { side, at, width, height, boarded } of DOORS) {
    if (at < HALL.far || boarded) continue
    webs.push(corner(
      u => [side * (HALL.wall - 0.07), height + 0.145, at + width / 2 - 0.4 * u],
      u => [side * HALL.wall, height + 0.2 + 0.4 * u, at + width / 2 + 0.05 - 0.2 * u], 5, random))
  }
  return webs
}

export interface CobwebMesh {
  /** The middle of the thread. Both edges start there and the shader parts them. */
  position: Float32Array
  /** Which way the thread runs. Three calls it the normal. */
  normal: Float32Array
  /** Signed half width, how loose, which web. */
  thread: Float32Array
  index: number[]
}

export function cobwebMesh(webs: readonly Web[], seed = 77): CobwebMesh {
  const random = generator(seed)
  const position: number[] = [], normal: number[] = [], thread: number[] = [], index: number[] = []
  webs.forEach((web, id) => {
    for (const { points, loose, dust } of web.threads) {
      points.forEach((p, i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d) || 1
        // Dust gathers in clots, not evenly.
        const half = mix(COBWEB.thin, COBWEB.furred, dust * random())
        for (const edge of [-1, 1]) {
          position.push(...p)
          normal.push(d[0] / length, d[1] / length, d[2] / length)
          thread.push(edge * half, loose[i], id)
        }
        if (!i) return
        const v = position.length / 3
        index.push(v - 4, v - 3, v - 2, v - 2, v - 3, v - 1)
      })
    }
  })
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), thread: Float32Array.from(thread), index }
}

/** How far each web has been blown from where it hangs, as xyz triples. */
export class Drift {
  readonly at: Float32Array
  private readonly speed: Float32Array
  private readonly webs: readonly { centre: Vec }[]
  private spare = 0

  constructor(webs: readonly { centre: Vec }[]) {
    this.webs = webs
    this.at = new Float32Array(webs.length * 3)
    this.speed = new Float32Array(webs.length * 3)
  }

  /** The air off a shot: hardest near the muzzle, and mostly forwards. */
  blast(from: Vec, way: Vec) {
    this.webs.forEach(({ centre: c }, i) => {
      const d = [c[0] - from[0], c[1] - from[1], c[2] - from[2]]
      const distance = Math.hypot(...d) || 1e-6
      const ahead = (d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / distance
      const kick = COBWEB.blast * (0.6 + 0.4 * ahead) / (1 + (distance / COBWEB.reach) ** 2)
      for (let k = 0; k < 3; k++) this.speed[i * 3 + k] += kick * d[k] / distance
    })
  }

  /** Somebody going by underneath drags the air along with them. */
  wake(x: number, z: number, vx: number, vz: number, dt: number) {
    this.webs.forEach(({ centre: c }, i) => {
      const near = 1 - Math.hypot(c[0] - x, c[2] - z) / COBWEB.wakeReach
      if (near <= 0) return
      this.speed[i * 3] += COBWEB.wake * near * vx * dt
      this.speed[i * 3 + 2] += COBWEB.wake * near * vz * dt
    })
  }

  update(dt: number) {
    const { at, speed } = this, h = 1 / 120
    this.spare = Math.min(0.1, this.spare + dt)
    for (; this.spare >= h; this.spare -= h) {
      for (let i = 0; i < at.length; i++) {
        speed[i] = (speed[i] - COBWEB.pull * at[i] * h) * Math.exp(-COBWEB.drag * h)
        at[i] += speed[i] * h
      }
      for (let i = 0; i < at.length; i += 3) {
        const far = Math.hypot(at[i], at[i + 1], at[i + 2])
        if (far <= COBWEB.most) continue
        for (let k = i; k < i + 3; k++) {
          at[k] *= COBWEB.most / far
          speed[k] *= 0.5
        }
      }
    }
  }
}
