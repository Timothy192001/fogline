// When the flashlight partner shoots. Metres, seconds and radians on the floor
// plane. No three import, so node can test it.
export const COVER = {
  close: 3.2, // near enough to either of you to shoot on sight
  charge: 1.7, // faster towards the player than any shamble
  joined: 6, // seconds the partner keeps firing freely after your last shot
  react: 0.35, // on target this long before the first round
  aligned: 0.07, // barrel to chest
  lane: 0.5, // never this near the player's body
  spread: 0.022,
  split: 0.3, // between the two rounds of a pair
  pause: 2.4, // after a pair, and up to as long again
} as const

/** Dispatched on window for each round, for the damage and the sound. These
 * only ever count as body hits: they buy time, and the kills are the player's. */
export const COVER_SHOT = 'bodycam:cover-shot'
export type Vec3 = [number, number, number]
export interface CoverShot { from: Vec3; /** Unit vector. */ way: Vec3 }

interface Point { x: number; z: number }
interface Target { root: { position: Point } }

/** True if the player is standing in, or right beside, the way to the target. */
export function blocked(muzzle: Point, target: Point, player: Point): boolean {
  const dx = target.x - muzzle.x, dz = target.z - muzzle.z
  const t = ((player.x - muzzle.x) * dx + (player.z - muzzle.z) * dz) / (dx * dx + dz * dz || 1)
  const s = Math.min(1, Math.max(0, t))
  return Math.hypot(muzzle.x + s * dx - player.x, muzzle.z + s * dz - player.z) < COVER.lane
}

/** Holds fire on anything quiet, so the first shot is the player's to take
 * unless something charges or gets close. Then fires in deliberate pairs. */
export class CoverFire {
  private target: Target | null = null
  private x = 0
  private z = 0
  private rush = 0
  private free = false
  private steady = 0
  private wait = 0
  private pair = 0
  private shots = 0
  private joined = 0
  private readonly random: () => number

  constructor(random: () => number = Math.random) { this.random = random }

  /** `off` is the angle between the barrel and the target's chest, `shots` the
   * player's running total. True on the frame a round leaves. */
  update(dt: number, muzzle: Point, off: number, target: Target | null, player: Point, shots: number): boolean {
    if (dt <= 0) return false
    this.wait -= dt
    this.joined -= dt
    if (shots !== this.shots) this.joined = COVER.joined
    this.shots = shots
    if (!target) {
      this.target = null
      return false
    }
    const { x, z } = target.root.position
    const range = Math.hypot(player.x - x, player.z - z)
    const moved = Math.hypot(x - this.x, z - this.z)
    if (target !== this.target || moved > 1) { // a new one, or stood up again elsewhere
      this.target = target
      this.free = false
      this.rush = this.steady = this.pair = 0
      this.wait = Math.min(this.wait, COVER.split) // the last one's pause is over
    } else {
      // Its own movement only. The player running at it is not a charge.
      const closing = ((x - this.x) * (player.x - x) + (z - this.z) * (player.z - z)) / (range || 1) / dt
      this.rush += (closing - this.rush) * (1 - Math.exp(-9 * dt))
    }
    this.x = x
    this.z = z

    this.free ||= this.joined > 0 || this.rush > COVER.charge
      || Math.min(range, Math.hypot(muzzle.x - x, muzzle.z - z)) < COVER.close
    if (!this.free || off > COVER.aligned || blocked(muzzle, target.root.position, player)) {
      // Recoil spoils the aim for a moment without breaking off the pair.
      this.steady = Math.max(0, this.steady - dt)
      return false
    }
    this.steady += dt
    if (this.wait > 0 || (this.pair === 0 && this.steady < COVER.react)) return false
    this.pair = (this.pair + 1) % 2
    this.wait = this.pair ? COVER.split : COVER.pause * (1 + this.random())
    return true
  }
}
