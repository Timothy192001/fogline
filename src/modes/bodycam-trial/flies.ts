// The flies that follow the zombies. Metres, seconds and Hz, Y up. No three or
// Web Audio import, so node can test it.
import { seeded } from './foley.ts'

export const FLIES = {
  count: 9, // round each zombie
  low: 5, // on Low quality
  length: 0.014, // a bluebottle, wings and all
  pixels: 3.2, // never drawn shorter than this, or a small screen loses them
  cruise: 1.15,
  startled: 2.9,
  chase: 6, // flat out, after a zombie that has run off
  turn: 11, // how hard they steer, 1/s
  leg: [0.1, 0.46], // seconds flown toward one spot before darting at another
  roam: 0.46, // how far those spots are from the chest
  scatter: 1.05, // and just after a fright
  calm: 1.5, // seconds for a fright to wear off
  earshot: 9, // a pistol shot from further away than this leaves them be
  jump: 2, // a zombie that moved this far in one frame has been put somewhere else
} as const

export interface Point { x: number; y: number; z: number }
export interface Fly extends Point {
  vx: number; vy: number; vz: number
  /** The spot it is making for, from the zombie's chest. */
  tx: number; ty: number; tz: number
  /** Seconds until it picks another. */
  left: number
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export class Swarm {
  readonly flies: Fly[]
  /** How frightened they are, 0 to 1. */
  fright = 0
  private readonly random: () => number
  private readonly gentle: boolean
  private last: Point | undefined

  constructor(seed: number, count: number, gentle = false) {
    this.gentle = gentle
    this.random = seeded(seed)
    this.flies = Array.from({ length: count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0, left: 0 }))
  }

  private aim(fly: Fly) {
    // Evenly through a ball, squashed a little: they keep to the head and chest.
    const reach = (FLIES.roam + (FLIES.scatter - FLIES.roam) * this.fright) * Math.cbrt(this.random())
    const up = 2 * this.random() - 1, around = 2 * Math.PI * this.random(), flat = Math.sqrt(1 - up * up)
    fly.tx = reach * flat * Math.cos(around)
    fly.ty = 0.8 * reach * up + 0.08
    fly.tz = reach * flat * Math.sin(around)
    fly.left = FLIES.leg[0] + (FLIES.leg[1] - FLIES.leg[0]) * this.random()
  }

  /** Already there when the zombie comes into view. */
  private gather(host: Point, floor: number) {
    this.fright = 0
    for (const fly of this.flies) {
      this.aim(fly)
      fly.x = host.x + fly.tx
      fly.y = Math.max(floor + 0.03, host.y + fly.ty)
      fly.z = host.z + fly.tz
      fly.vx = fly.vy = fly.vz = 0
      fly.left *= this.random()
    }
  }

  /** Off in every direction at once. `amount` is 0 to 1. */
  startle(amount: number) {
    if (this.gentle || !(amount > this.fright) || !this.last) return
    this.fright = Math.min(1, amount)
    for (const fly of this.flies) {
      const { x, y, z } = this.last
      const dx = fly.x - x, dy = fly.y - y + 0.1, dz = fly.z - z, away = Math.hypot(dx, dy, dz) || 1
      const push = FLIES.startled * this.fright * (0.5 + 0.5 * this.random())
      fly.vx += dx / away * push
      fly.vy += dy / away * push
      fly.vz += dz / away * push
      this.aim(fly)
    }
  }

  /** `host` is the zombie's chest, standing or fallen. */
  advance(dt: number, host: Point, floor: number) {
    const { last } = this
    if (!last || Math.hypot(host.x - last.x, host.y - last.y, host.z - last.z) > FLIES.jump) this.gather(host, floor)
    this.last = { x: host.x, y: host.y, z: host.z }
    if (dt <= 0) return
    // Small steps, or a slow frame would carry them past every turn.
    const steps = Math.ceil(dt * 120), h = dt / steps, steer = 1 - Math.exp(-FLIES.turn * h)
    for (let i = 0; i < steps; i++) {
      this.fright *= Math.exp(-h / (FLIES.calm / 3))
      const pace = (this.gentle ? 0.55 : 1) * (FLIES.cruise + (FLIES.startled - FLIES.cruise) * this.fright)
      for (const fly of this.flies) {
        fly.left -= h
        if (fly.left <= 0) this.aim(fly)
        const dx = host.x + fly.tx - fly.x, dz = host.z + fly.tz - fly.z
        // Over a body on the floor there is only air above it.
        const dy = Math.max(floor + 0.04, host.y + fly.ty) - fly.y
        const far = Math.hypot(dx, dy, dz)
        // Left behind by a charge, they string out after it.
        const speed = Math.min(FLIES.chase, pace + 3 * Math.max(0, far - 1.2), 9 * far)
        const k = far > 1e-5 ? speed / far : 0
        fly.vx += (dx * k - fly.vx) * steer
        fly.vy += (dy * k - fly.vy) * steer
        fly.vz += (dz * k - fly.vz) * steer
        fly.x += fly.vx * h
        fly.y += fly.vy * h
        fly.z += fly.vz * h
        if (fly.y < floor + 0.02) {
          fly.y = floor + 0.02
          fly.vy = Math.abs(fly.vy)
        }
      }
    }
  }
}

/** How hard a shot frightens a swarm this far from the muzzle. */
export const fright = (distance: number) => clamp(1.25 * (1 - distance / FLIES.earshot), 0, 1)

/** A fly crosses several of its own lengths while the shutter is open. It is
 * drawn that much longer, and thinner so it does not gain weight. */
export function streak(speed: number, shutter: number) {
  const long = Math.min(2.4, 1 + 0.6 * speed * shutter / FLIES.length)
  return { long, thin: 1 / Math.sqrt(long) }
}

/** Length to draw a fly at, in metres. `pixel` is the height of one pixel a
 * metre away. Far off they hold a few pixels, up to a limit. One crossing the
 * lens would fill it, so there they shrink away instead. */
export function drawnLength(distance: number, pixel: number) {
  const t = clamp((distance - 0.16) / 0.26, 0, 1)
  return t * t * (3 - 2 * t) * clamp(FLIES.pixels * pixel * distance, FLIES.length, 2.2 * FLIES.length)
}

export const BUZZ = {
  loop: 3,
  wings: [168, 193, 226], // beats a second
  // Kept under the footsteps: any louder and the vest mic turns the hall down.
  calm: 0.045,
  startled: 0.13,
  shrill: 0.2, // how much faster frightened wings beat
} as const

/** Three flies coming and going. Every part fits the loop a whole number of
 * times, so it has no seam. */
export function wingbeats(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.round(sr * BUZZ.loop))
  const loop = 2 * Math.PI / d.length
  for (const wings of BUZZ.wings) {
    const cycles = Math.round(wings * BUZZ.loop)
    const [a, b, c, e] = [random, random, random, random].map(r => 2 * Math.PI * r())
    const passes = 2 + Math.floor(3 * random())
    for (let i = 0; i < d.length; i++) {
      const t = loop * i
      // The pitch bends with each turn, which is most of what makes it a fly.
      const beat = cycles * t + 9 * Math.sin(2 * t + a) + 3.4 * Math.sin(5 * t + b) + 1.1 * Math.sin(13 * t + c)
      const near = 0.5 + 0.5 * Math.sin(passes * t + e + 0.8 * Math.sin(3 * t + a))
      d[i] += (0.12 + 0.88 * near * near) * Math.sin(beat + 1.7 * Math.sin(beat) + 0.5 * Math.sin(2 * beat + b))
    }
  }
  // Not foley.ts's level(): it fades the last few samples out, and this has no end.
  let most = 0
  for (const v of d) most = Math.max(most, Math.abs(v))
  for (let i = 0; i < d.length; i++) d[i] *= 0.8 / most
  return d
}
