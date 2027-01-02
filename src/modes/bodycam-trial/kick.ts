// Boots catching what the pistol leaves on the floor. Metres, seconds and
// radians, Y up. No three import, so node can test it.
import type { Case } from './discharge.ts'
import { FOLEY } from './foley.ts'
import type { Spent } from './magazineDrop.ts'

export const KICK = {
  toe: 0.055, // half the width of a toecap
  /** The ball of a planted foot is 1 to 2 cm up, and a swinging one 10 cm or
   * more. Below this the toe is low enough to catch a magazine. */
  low: 0.09,
  least: 0.9, // slower than this and the boot only stands on it
  most: 5.2, // it glances off a sprinting boot, not all of the speed goes in
  jump: 14, // faster than any foot: the body was moved, not walked
  pass: 0.8, // share of the boot's speed handed over by a square hit
  glance: 0.8, // how far off line the edge of a toecap sends it
  spin: 4.5,
  again: 0.35, // before anything can be kicked twice
} as const

interface Spot { x: number; z: number }

/** A toe, where it was a frame ago, and the height of the ball of the foot. */
export interface Boot { from: Spot; to: Spot; height: number }

/** Velocity and turn rate for whatever was kicked, and the boot's own speed. */
export interface Push { x: number; y: number; z: number; spin: number; speed: number }

/** What this boot does to something of the given radius lying at `at`. The whole
 * path since the last frame counts, so a slow frame cannot step over it. */
export function kick(at: Spot, radius: number, { from, to, height }: Boot, dt: number): Push | undefined {
  if (dt <= 0 || height > KICK.low) return
  const dx = to.x - from.x, dz = to.z - from.z, travel = Math.hypot(dx, dz)
  const speed = travel / dt
  if (speed < KICK.least || speed > KICK.jump) return
  const ax = dx / travel, az = dz / travel
  const reach = KICK.toe + radius
  const x = at.x - from.x, z = at.z - from.z
  const along = x * ax + z * az
  const aside = z * ax - x * az // positive is to the right of the boot's path
  const over = along < 0 ? along : Math.max(0, along - travel)
  if (Math.hypot(over, aside) >= reach) return
  if (along < 0) return // the toe is already past it
  const s = aside / reach
  const out = Math.min(speed, KICK.most) * KICK.pass * (1 - 0.45 * s * s)
  const c = Math.cos(KICK.glance * s), n = Math.sin(KICK.glance * s)
  return {
    x: out * (ax * c - az * n), y: 0.16 * out, z: out * (az * c + ax * n),
    // Caught on its left, it goes round to the right.
    spin: -KICK.spin * out * s, speed,
  }
}

type Shove = Omit<Push, 'speed'>

/** A magazine hops, skids and spins off. */
export function shoveMagazine(o: Spent, push: Shove) {
  o.velocity = [push.x, push.y, push.z]
  o.spin = [0, push.spin, 0]
  o.resting = false
  o.owed = 0
}

/** A case skitters. */
export function shoveCase(c: Case, push: Shove) {
  c.velocity = [push.x, push.y, push.z]
  c.turn = push.spin
  c.resting = false
  c.spare = 0
}

/** The first boot to catch each thing on the floor, once per kick. */
export class Kicks<T extends object> {
  private time = 0
  private readonly last = new WeakMap<T, number>()

  step(items: readonly T[], where: (item: T) => Spot, radius: number, boots: readonly Boot[], dt: number,
    hit: (item: T, push: Push) => void) {
    this.time += dt
    for (const item of items) {
      if (this.time - (this.last.get(item) ?? -Infinity) < KICK.again) continue
      for (const boot of boots) {
        const push = kick(where(item), radius, boot, dt)
        if (!push) continue
        this.last.set(item, this.time)
        hit(item, push)
        break
      }
    }
  }
}

/** The wearer has no legs to look at, so their boots come from the stride the
 * footsteps are heard on: 0 is the right one. Metres ahead of the hips and to
 * the right, for a foot that stands still for half the cycle and swings
 * through in the other half. */
export function wearerFoot(stride: number, foot: 0 | 1): { ahead: number; right: number } {
  const step = FOLEY.strideLength / 2
  const cycle = (stride / step - 0.75 - foot) / 2, u = cycle - Math.floor(cycle)
  const ahead = u < 0.5 ? step * (0.5 - 2 * u) : step * (2 * u - 1.5)
  return { ahead: ahead + 0.12, right: foot ? -0.1 : 0.1 }
}
