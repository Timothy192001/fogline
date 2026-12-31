// What a stray round does to the flashlight partner. Their vest stops it, it
// folds them over, and they look round to see who fired. Metres, seconds and
// radians. No three import, so node can test it.
import { firstHit, type Capsule, type Part, type Vec } from './zombieBrain.ts'

export const VEST = {
  rate: 9, // per second. The fold peaks a ninth of a second after the hit
  fold: 0.62, // how far the trunk is thrown along the shot, over three joints
  spin: 0.42, // and round, for a round that lands out on one shoulder
  torch: 0.5, // the beam drops this far with it
  glance: 0.95, // the furthest the head turns to find the shooter
  stare: 1.25, // how long it stays there
} as const

/** What stops a round. The arms are left out: the torch arm reaches across the
 * hall, and would soak up shots that are clear of the partner's body. */
export const TRUNK: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.12, 'head'], ['pelvis', 'spine_03', 0.18, 'torso'],
  ['thigh_l', 'calf_l', 0.09, 'limb'], ['thigh_r', 'calf_r', 0.09, 'limb'],
]

/** How far off the round meets the partner, or null if it misses, or if a
 * zombie nearer the muzzle takes it first. */
export function vestStops(from: Vec, way: Vec, partner: readonly Capsule[], zombies: () => readonly Capsule[]): number | null {
  const mate = firstHit(from, way, partner)
  if (!mate) return null
  const zombie = firstHit(from, way, zombies())
  return zombie && zombie.distance < mate.distance ? null : mate.distance
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export class VestHit {
  /** 1 at the bottom of the fold after a single round. */
  jolt = 0
  /** How far the head has turned from the way the body faces. */
  glance = 0
  /** Horizontal axis that throws the trunk along the shot. */
  x = 0
  z = 0
  /** -1 to 1. Positive turns the shoulders to the left, as positive yaw does. */
  spin = 0
  private speed = 0
  private since = Infinity

  /** (dx, dz) is the round's way along the floor, and `off` how far to the
   * right of the spine it struck, as the shooter sees it. */
  hit(dx: number, dz: number, off: number) {
    const flat = Math.hypot(dx, dz) || 1
    this.x = dz / flat
    this.z = -dx / flat
    this.spin = clamp(off / 0.16, -1, 1)
    // Less for each round that finds them already doubled over.
    this.speed = Math.max(this.speed, VEST.rate * Math.E * Math.max(0, 1 - this.jolt))
    this.since = 0
  }

  /** `shooter` is where the wearer stands from the way the partner's body faces. */
  update(dt: number, shooter: number) {
    if (dt <= 0) return
    // Exact critically damped return, so the fold is the same at any frame rate.
    const { rate } = VEST, decay = Math.exp(-rate * dt)
    const b = this.speed + rate * this.jolt
    this.jolt = (this.jolt + b * dt) * decay
    this.speed = (this.speed - rate * b * dt) * decay
    this.since += dt
    const looking = this.since > 0.16 && this.since < VEST.stare
    // Someone right behind is as near either way. Keep to the shoulder chosen.
    let angle = wrap(shooter)
    if (Math.abs(angle) > 2.2 && Math.abs(this.glance) > 0.02) angle = Math.abs(angle) * Math.sign(this.glance)
    const want = looking ? clamp(angle, -VEST.glance, VEST.glance) : 0
    this.glance += (want - this.glance) * (1 - Math.exp(-(looking ? 11 : 5) * dt))
  }
}
