// The flashlight partner's side of a collision. Zombies run for the player and
// go through whoever stands in the way. Metres, seconds and radians on the
// floor plane. No three import, so node can test it.
import { ZOMBIE } from './zombieBrain.ts'

export const JOSTLE = {
  /** Centre to centre with a body at arm's length off, as between zombies. */
  space: ZOMBIE.space,
  /** Contact is felt this far outside it, before the zombie is slowed. */
  touch: 0.07,
  /** Closing slower than this only leans on the partner. */
  bump: 1.1,
  /** Speed taken from a zombie arriving at `full`, and how fast it wears off. */
  knock: 1.9,
  full: 3.7,
  slide: 6.5,
  /** Most they step out of the way of a body leaning on them. */
  yield: 1.6,
  /** Seconds before another barge counts. */
  again: 0.7,
  /** The stagger: how long, how far the lamp is thrown, and the trunk with it. */
  lasts: 0.85,
  swing: 0.8,
  dip: 0.3,
  lean: 0.34,
} as const

interface Point { x: number; z: number }
interface Contact { root: { visible: boolean; position: Point }; alive: boolean }

/** Thrown out quickly, back past the middle, and settled. 0 at both ends, about 1 at most. */
export function stagger(age: number): number {
  if (!(age > 0) || age >= JOSTLE.lasts) return 0
  const t = age / JOSTLE.lasts
  return 1.42 * Math.sin(Math.PI * 1.65 * t ** 0.7) * (1 - t) ** 2
}

/** One barge: a unit vector along the floor, and how hard, 0 to 1. */
export interface Barge extends Point { force: number }

export class Jostle {
  /** Set only on the step a zombie barges in. */
  barged: Barge | undefined
  private last: Barge = { x: 0, z: 0, force: 0 }
  private age = Infinity
  private vx = 0
  private vz = 0
  private readonly seen = new Map<Contact, Point>()

  /** Where the partner is pushed this step, from where they meant to stand. */
  update(dt: number, mate: Point, contacts: readonly Contact[]): Point {
    this.barged = undefined
    if (dt <= 0) return { x: 0, z: 0 }
    this.age += dt
    let px = 0, pz = 0
    for (const contact of contacts) {
      const { x, z } = contact.root.position
      const before = this.seen.get(contact)
      if (!contact.alive || !contact.root.visible) {
        this.seen.delete(contact)
        continue
      }
      this.seen.set(contact, { x, z })
      const dx = mate.x - x, dz = mate.z - z, gap = Math.hypot(dx, dz)
      if (gap >= JOSTLE.space + JOSTLE.touch) continue
      const nx = gap > 1e-4 ? dx / gap : 1, nz = gap > 1e-4 ? dz / gap : 0
      const deep = Math.max(0, JOSTLE.space - gap)
      px += nx * deep
      pz += nz * deep
      if (!before || this.age < JOSTLE.again) continue
      const vx = (x - before.x) / dt, vz = (z - before.z) / dt
      const closing = vx * nx + vz * nz
      const speed = Math.hypot(vx, vz)
      // A body that has just been put somewhere else has not run there.
      if (closing < JOSTLE.bump || speed > 2 * JOSTLE.full) continue
      const force = Math.min(1, closing / JOSTLE.full)
      // Off the shoulder more than straight back, or they would be run
      // down the hall in front of it.
      const side = nx * -vz + nz * vx < 0 ? -1 : 1
      const wx = nx - side * vz / speed, wz = nz + side * vx / speed
      const length = Math.hypot(wx, wz) || 1
      this.last = this.barged = { x: wx / length, z: wz / length, force }
      this.vx = JOSTLE.knock * force * wx / length
      this.vz = JOSTLE.knock * force * wz / length
      this.age = 0
    }
    // Lean out of a body, rather than jump out of it.
    const most = JOSTLE.yield * dt, by = Math.hypot(px, pz), k = by > most ? most / by : 1
    const x = px * k + this.vx * dt, z = pz * k + this.vz * dt
    const slow = Math.exp(-JOSTLE.slide * dt)
    this.vx *= slow
    this.vz *= slow
    return { x, z }
  }

  /** Still finding their feet, so they do not turn to face the way they went. */
  get reeling(): boolean { return this.age < 0.35 }

  /** The stagger as seen by someone facing `heading` (0 is +Z). `yaw` turns
   * the lamp the way they were thrown, and `lean` tips the trunk along `x, z`. */
  pose(heading: number) {
    const { x, z, force } = this.last
    const k = force * stagger(this.age)
    // Positive when thrown toward increasing yaw.
    const across = x * Math.cos(heading) - z * Math.sin(heading)
    return { yaw: JOSTLE.swing * k * (across < 0 ? -1 : 1) * (0.5 + 0.5 * Math.abs(across)), pitch: -JOSTLE.dip * k, lean: JOSTLE.lean * k, x, z }
  }
}
