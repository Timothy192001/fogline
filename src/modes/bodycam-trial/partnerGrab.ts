// A zombie that goes for the flashlight partner instead of the player.
// Metres, seconds and radians on the floor plane. No three import, so node can test it.
import type { Zombie } from './zombieBrain.ts'

export const GRAB = {
  notice: 3.6, // a zombie this close to the partner makes up its mind once
  favour: 0.2, // and only if the partner is nearer than the player by this
  chance: 0.75,
  chase: 5, // seconds it will run after them before it gives up
  reach: 1.05, // clawing from this near has them pinned
  holds: 4.5, // seconds before the partner fights it off without help
  rest: 13, // before anything tries again
  shove: 3.4, // speed it is thrown off at. It slides about half a metre.
  reel: 0.75,
} as const

interface Point { x: number; z: number }
export interface Holder { root: { visible: boolean; position: Point & { y: number } }; alive: boolean }

/** What the zombies and the partner need to know about each other. */
export interface Mate extends Point {
  /** Whatever has its hands on them. */
  held: Holder | null
  /** A swipe just landed: the arm it came from, 1 for the zombie's right. */
  struck: 1 | -1 | 0
}

interface Hunter { mind: Zombie; entry: Holder }

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

/** Picks at most one zombie at a time to go after the partner. */
export class Hunt {
  /** The one after the partner, from the moment it turns on them. */
  hunter: Hunter | null = null
  private since = 0
  private rest = 0
  private readonly decided = new Set<Zombie>()
  private readonly random: () => number

  constructor(random: () => number) {
    this.random = random
  }

  /** Call before the zombies move. */
  update(dt: number, hunters: readonly Hunter[], player: Point & { down: boolean }, mate: Mate | undefined) {
    if (!mate) return void (this.hunter = null)
    this.rest = Math.max(0, this.rest - dt)
    // Once the wearer is on the floor they are all that matters.
    if (player.down) return this.release(mate)

    if (this.hunter) {
      const { mind, entry } = this.hunter
      const range = gap(mind, mate)
      // Shot dead, or knocked off its grip.
      if (mind.mode === 'dead' || mind.mode === 'waiting' || mind.mode === 'stagger') return this.release(mate)
      this.since += dt
      if (!mate.held) {
        if (mind.mode === 'claw' && range < GRAB.reach) {
          mate.held = entry
          this.since = 0
        } else if (this.since > GRAB.chase || gap(mind, player) < Math.min(range, GRAB.reach)) this.release(mate)
        return
      }
      if (range > GRAB.reach + 0.4) return this.release(mate) // lost its grip
      if (this.since < GRAB.holds) return
      const away = range || 1
      mind.kx += (mind.x - mate.x) / away * GRAB.shove
      mind.kz += (mind.z - mate.z) / away * GRAB.shove
      mind.mode = 'stagger'
      mind.timer = GRAB.reel
      return this.release(mate)
    }

    for (const hunter of hunters) {
      const { mind } = hunter
      const range = gap(mind, mate)
      // Off somewhere else, or back from the dead: it may think again.
      if (mind.mode === 'dead' || mind.mode === 'waiting' || range > GRAB.notice + 1.5) this.decided.delete(mind)
      const loose = mind.mode === 'shamble' || mind.mode === 'sprint'
      if (this.rest || !loose || range > GRAB.notice || this.decided.has(mind)) continue
      if (range + GRAB.favour > gap(mind, player)) continue
      this.decided.add(mind)
      if (this.random() >= GRAB.chance) continue
      this.hunter = hunter
      this.since = 0
      return
    }
  }

  private release(mate: Mate) {
    if (mate.held) this.rest = GRAB.rest
    mate.held = null
    this.hunter = null
  }
}

/** The partner's side of it: how hard they are fighting, 0 to 1, and the jolt
 * of each blow. Eased in and out so letting go never pops the pose. */
export class Struggle {
  weight = 0
  private time = 0
  private jolt = 0
  private side = 1

  update(dt: number, mate: Pick<Mate, 'held' | 'struck'>) {
    if (dt <= 0) return
    this.time += dt
    this.weight += ((mate.held ? 1 : 0) - this.weight) * (1 - Math.exp(-(mate.held ? 13 : 5) * dt))
    if (!mate.held && this.weight < 0.004) this.weight = 0
    this.jolt *= Math.exp(-6.5 * dt)
    if (mate.struck) {
      this.jolt = 1
      this.side = mate.struck
    }
  }

  /** `lean` is back off the zombie, `turn` the shoulders, `roll` over the feet.
   * `lampYaw` and `lampPitch` are how far the flashlight is wrenched off it. */
  pose() {
    const { weight: k, time: t, jolt, side } = this
    const heave = 0.6 * Math.sin(8.3 * t) + 0.4 * Math.sin(13.1 * t + 1)
    // The two rates never line up, so the beam does not trace a loop.
    const sway = 0.65 * Math.sin(5.1 * t) + 0.35 * Math.sin(11.7 * t + 2)
    return {
      lean: k * (0.24 + 0.07 * heave) + 0.16 * jolt * k,
      turn: k * (0.16 * sway + 0.3 * side * jolt),
      roll: k * 0.08 * Math.sin(5.1 * t + 0.8),
      lampYaw: k * (0.34 * sway + 0.5 * side * jolt),
      lampPitch: k * (0.2 + 0.22 * heave + 0.35 * jolt),
    }
  }
}
