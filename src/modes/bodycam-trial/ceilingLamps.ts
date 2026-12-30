// The dead lights over the hall, and how they swing. Metres, seconds and
// radians. No three import, so node can test it.
import { Builder, type Sheet } from './asylum.ts'

/** `drop` is the length of flex, `lean` how far the shade has slipped on it.
 * The middle one has pulled its flex down and to one side, where the chest
 * light throws its shadow onto the plaster beside the double doors. */
export const CEILING_LAMPS = [
  { x: 0, z: -0.3, drop: 0.45, lean: 0 },
  { x: 0.75, z: -4.9, drop: 1.15, lean: 0.5 },
  { x: 0, z: -12, drop: 0.62, lean: 0.12 },
] as const

export const SWING = {
  drag: 0.32, // a hard knock takes about 15 seconds to die away
  draught: 0.045, // never quite still
  blast: 1.7, // push from a shot, close by
  reach: 3, // metres before that push has halved
  bullet: 2.1,
  most: 0.6,
  shade: 0.18, // radius a bullet has to pass within
} as const

/** A slip at the fixed hook, in hall coordinates. */
export interface LampCreak { x: number; y: number; z: number; drop: number; strength: number }

/** Flex and shade, with the hook in the ceiling at the origin. The shade is old
 * white enamel, tinted up from the hall's dark iron so the beam picks it out. */
export function lampSheet(drop: number, lean: number): Sheet {
  const b = new Builder(() => 0.5)
  const x = Math.sin(lean) * 0.1
  b.tube('iron', [0, 0, 0], [x, -drop, 0], 0.006, 0.006, 5)
  b.place([x, -drop, 0], 0.4, () => {
    b.tube('iron', [0, 0.02, 0], [0, -0.07, 0], 0.03, 0.045)
    b.tube('iron', [0, -0.05, 0], [0, -0.17, 0], 0.05, 0.19, 18, 4.5)
    b.tube('iron', [0, -0.168, 0], [0, -0.052, 0], 0.187, 0.047, 18, 6) // inside
  }, lean)
  return b.sheets.get('iron')!
}

/** A lamp on its flex. `x` and `z` are how far it leans along each axis. */
export class Pendulum {
  x = 0
  z = 0
  private vx = 0
  private vz = 0
  private time: number
  private spare = 0
  private lastCreak = -Infinity
  private friction = 0
  private readonly pull: number

  constructor(drop: number, phase = 0) {
    this.pull = 9.81 / (drop + 0.1)
    this.time = phase
  }

  push(x: number, z: number) {
    this.vx += x
    this.vz += z
    this.friction = 1
  }

  /** The air from a shot, spreading from (x, y, z) relative to the lamp. */
  blast(x: number, y: number, z: number) {
    const distance = Math.hypot(x, y, z)
    if (distance < 1e-4) return
    const force = SWING.blast / (1 + (distance / SWING.reach) ** 2) / distance
    this.push(-x * force, -z * force)
  }

  /** Return the strength of a creak at the turning point, or zero. */
  advance(dt: number) {
    const step = 1 / 240
    let creak = 0
    this.spare += dt
    while (this.spare >= step) {
      this.spare -= step
      this.time += step
      const t = this.time
      const outward = this.x * this.vx + this.z * this.vz > 0
      const gust = SWING.draught * (Math.sin(0.9 * t) + Math.sin(2.3 * t + 1))
      // The hook binds a little one way, so a straight swing opens into an oval.
      this.vx += (0.6 * gust - 1.06 * this.pull * Math.sin(this.x) - SWING.drag * this.vx) * step
      this.vz += (gust - this.pull * Math.sin(this.z) - SWING.drag * this.vz) * step
      this.x += this.vx * step
      this.z += this.vz * step
      const lean = Math.hypot(this.x, this.z)
      // Listen for the whole swing reversing, not each axis of an oval.
      // The draught can't strain the hook. A hard stop can rattle against
      // the limit for several substeps but should only sound once.
      if (outward && lean > 0.1 && t - this.lastCreak > 0.55 &&
          (lean > SWING.most || this.x * this.vx + this.z * this.vz <= 0)) {
        // Once the hook breaks free, successive swings slip more easily.
        creak = this.friction * Math.min(1, (lean - 0.1) / 0.26)
        this.friction *= 0.6
        this.lastCreak = t
      }
      if (lean > SWING.most) {
        // Out at the end of the flex. Lose the outward speed, keep the rest.
        const nx = this.x / lean, nz = this.z / lean, out = this.vx * nx + this.vz * nz
        this.x = nx * SWING.most
        this.z = nz * SWING.most
        if (out > 0) {
          this.vx -= out * nx
          this.vz -= out * nz
        }
      }
    }
    return creak > 0.04 ? creak : 0
  }
}

type Vec = readonly [number, number, number]
/** Whether a unit ray passes through a shade centred on `at`. */
export function strikes(from: Vec, way: Vec, at: Vec): boolean {
  const d = [at[0] - from[0], at[1] - from[1], at[2] - from[2]]
  const along = d[0] * way[0] + d[1] * way[1] + d[2] * way[2]
  return along > 0 && Math.hypot(...d.map((v, i) => v - along * way[i])) < SWING.shade
}
