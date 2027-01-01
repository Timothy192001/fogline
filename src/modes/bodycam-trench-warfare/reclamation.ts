import { BAYS, SHELTERS } from './line.ts'
import { CAPTURE, MUSTER, POSTS, ranks } from './front.ts'
import { START } from './layout.ts'
import { strike, ZOMBIE, type Zombie, type Part } from '../bodycam-trial/zombieBrain.ts'

export const strength = (bay: number) => 4 + bay
export const LAST_WAVE = strength(BAYS.length - 1)
export const TOTAL = BAYS.reduce((n, _, i) => n + strength(i), 0)

/** Place a whole garrison before rounding its traverse, never drip-feed
 * enemies into view. A dugout can conceal a flanking soldier. */
export function deployment(bay: number, i: number) {
  const centre = BAYS[bay]
  const shelter = SHELTERS.find(z => z < centre && z > centre - 6)
  if (shelter !== undefined && i === 2) return { x: 2.4, z: shelter, heading: -Math.PI / 2 }
  const front = bay === 0 ? -1.9 : 0.2
  const z = centre + front - (front + 6.85) * i / (strength(bay) - 1)
  const x = i % 2 ? 0.59 : Math.abs(z - centre) < 1.2 ? 0.24 : 0.03
  return { x, z, heading: i % 3 === 2 ? 2.6 : -0.18 }
}

// Use the trench weapon's per-part damage and the trial's flinch, shove and
// fatal transitions. One rifle torso hit or a close cluster of pellets kills.
export function wound(o: Zombie, part: Part, damage: number, dx: number, dz: number) {
  if (o.mode === 'waiting' || o.mode === 'dead' || damage <= 0) return false
  return strike(o, part, dx, dz, damage * ZOMBIE.health / 100)
}

export class Reclamation {
  secured = 0
  health = 100
  post: number
  remaining: number
  vaultTime = 0
  takeoffZ = 0

  constructor(field = false) {
    this.post = field ? 0 : POSTS.length + 1
    this.remaining = this.size
  }

  get outside() { return this.post <= POSTS.length }
  get crossing() { return this.post === POSTS.length }
  get size() { return this.crossing ? 0 : this.outside ? ranks(this.post) : strength(this.secured) }

  land() {
    this.post = POSTS.length + 1
    this.vaultTime = 0
    this.remaining = this.size
    this.phase = 'ready'
  }

  phase: 'loading' | 'ready' | 'fighting' | 'down' | 'won' = 'loading'
  private recover = 0
  private sinceHit = Infinity

  get objective() { return BAYS[Math.min(this.secured, BAYS.length - 1)] - 4 }
  // If a player slipped past a defender, regroup at the sign before
  // deploying the next garrison. Never spawn a rank on top of the player.
  pastBay(z: number) { return z < this.objective - 4 }
  get checkpoint() {
    if (this.outside) return this.post ? POSTS[this.post - 1] : MUSTER
    return this.secured ? { x: 0.3, z: BAYS[this.secured - 1] - 4 } : START
  }

  engage() {
    if (this.phase === 'ready') this.phase = 'fighting'
  }
  // Let the player clear the blind turn before the front rank charges.
  // A shot that connects can still alert the bay from the passage.
  entered(x: number, z: number) {
    return this.phase === 'fighting' &&
      (this.secured === 0 || (x <= 0.95 && z < BAYS[this.secured] + 4))
  }
  hurt(damage: number) {
    // Several arms can reach the chest on the same frame.
    if (this.crossing || this.phase !== 'fighting' || this.sinceHit < 0.72 || damage <= 0) return false
    this.sinceHit = 0
    this.health = Math.max(0, this.health - damage)
    if (!this.health) {
      this.phase = 'down'
      this.recover = 3.8
    }
    return true
  }
  kill() {
    if (this.phase === 'fighting' && this.remaining) this.remaining--
  }
  update(dt: number, z: number, x = 0): 'post' | 'retry' | 'captured' | 'won' | undefined {
    this.sinceHit += dt
    if (this.phase === 'down') {
      this.recover -= dt
      if (this.recover > 0) return
      this.health = 100
      this.remaining = this.size
      this.phase = 'ready'
      return 'retry'
    }
    if (this.phase !== 'fighting') return
    if (this.sinceHit > 6) this.health = Math.min(100, this.health + 5 * dt)
    if (this.outside) {
      if (this.remaining || this.crossing) return
      const post = POSTS[this.post]
      if (Math.hypot(x - post.x, z - post.z) > CAPTURE) return
      this.post++
      this.remaining = this.size
      this.health = 100
      return 'post'
    }
    if (this.remaining || z > this.objective || this.pastBay(z)) return
    if (++this.secured === BAYS.length) {
      this.phase = 'won'
      return 'won'
    }
    this.remaining = this.size
    this.health = 100
    return 'captured'
  }
}
