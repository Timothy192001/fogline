import { DOORS, HALL } from './asylum.ts'
import { PartnerRadio, sideWord, type Transmission } from './partnerRadio.ts'

interface Point { x: number; z: number }
export interface Player { position: Point; velocity: Point; yaw: number; down?: boolean }
type Door = typeof DOORS[number]
const openings = DOORS.filter(door => door.ajar && !door.boarded)
const checkTime = 2.1

/** While the player reloads, the partner's light is the only one that is up. */
export const COVER = {
  lead: 2.3, // metres ahead, where the back is in shot and clear of the sights
  room: 1.6, // gives ground to a zombie closer than this. Otherwise 2.4.
  reach: 5, // never sent further ahead than this
  after: 0.45, // seconds, until the pistol is back out
  quiet: 5, // the spotter calls the reload itself with a zombie inside this
} as const

/** A patrol chooses where to stop and look. Formation, avoidance and the
 * rig's turn limits still apply, including when a player crowds a stop. */
export class Patrol {
  mode: 'lead' | 'check' | 'wait' | 'engage' | 'cover' = 'lead'
  line?: Transmission
  lead = 1.6
  pitch = -0.1
  look = 0 // model yaw, +Z forward
  private radio = new PartnerRadio()
  private door?: Door
  private checked?: Door
  private since = 0
  private called = false
  /** Holding the front for a reload, with or without a target. */
  covering = false
  private coverUntil = -Infinity
  private loading = false

  update(dt: number, time: number, mate: Point, player: Player, threat: Point | undefined,
    acquired: boolean, rear: boolean, asylum: boolean, reloading = false, nearest = Infinity) {
    const { position: p, velocity, yaw } = player
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const dx = p.x - mate.x, dz = p.z - mate.z
    const ahead = dx * s + dz * c
    const distance = Math.hypot(dx, dz)
    const advance = -velocity.x * s - velocity.z * c
    this.line = undefined

    const began = reloading && !this.loading && !player.down
    this.loading = reloading
    if (reloading) this.coverUntil = time + COVER.after
    // A zombie at the player's back matters more than an empty hall.
    this.covering = time < this.coverUntil && !player.down && !rear
    // Already further up: stay there, even as the player backs away.
    const post = (least: number) => Math.min(COVER.reach, Math.max(least, ahead))

    if (threat) {
      this.mode = 'engage'
      // Hold the line, but never step up into something that is closing.
      this.lead = this.covering ? post(1.6) : 1.6
      if (acquired && !player.down) {
        const tx = threat.x - p.x, tz = threat.z - p.z
        if (rear) this.line = this.radio.say('behind', time)
        else if (Math.abs(tx * c - tz * s) > 0.6 * Math.hypot(tx, tz)) {
          this.line = this.radio.say('contact', time, sideWord(yaw, tx, tz))
        }
      }
      if (began && this.covering && !this.line && nearest > COVER.quiet) this.line = this.radio.say('cover', time)
      return
    }

    // Leave the doorway or the glance back and hold the light down the hall.
    if (this.covering) {
      this.mode = 'cover'
      this.lead = post(COVER.lead)
      this.look = yaw + Math.PI + 0.05 * Math.sin(time * 1.9)
      this.pitch = -0.03 + 0.012 * Math.sin(time * 2.3)
      if (began && nearest > COVER.quiet) this.line = this.radio.say('cover', time)
      return
    }

    // Take point once the player sets off. Keep the original short spacing
    // at spawn, while regrouping or when turning across the corridor.
    const stride = advance > 0.45 && Math.abs(c) > 0.75 ? 3 : 1.6
    this.lead += (stride - this.lead) * (1 - Math.exp(-3 * dt))
    this.look = yaw + Math.PI + 0.48 * Math.sin(time * 0.94) + 0.19 * Math.sin(time * 1.57)
    this.pitch = -0.105 + 0.07 * Math.sin(time * 1.2) + 0.018 * Math.sin(time * 2.3)

    if (this.checked && Math.abs(mate.z - this.checked.at) > 2.6) this.checked = undefined
    const elapsed = time - this.since
    const canHold = !player.down && ahead > 0.8 && distance < 5 && Math.abs(dx * c - dz * s) > 0.7
    if (this.mode === 'check' && this.door) {
      if (canHold && asylum && elapsed < checkTime) {
        // Sweep between the jambs in travel order, then settle just inside.
        const t = Math.min(1, elapsed / (checkTime * 0.8))
        const slice = 0.5 - t * t * (3 - 2 * t) + 0.16 * Math.max(0, elapsed / checkTime * 5 - 4)
        const at = this.door.at + this.door.width * slice * Math.sign(c)
        this.look = Math.atan2(this.door.side * HALL.wall - mate.x, at - mate.z)
        this.pitch = -0.07 + 0.05 * Math.sin(elapsed * 6 / checkTime)
        return
      }
      this.checked = this.door
      this.mode = 'lead'
    }

    if (this.mode === 'wait') {
      if (canHold && ahead > 1.75) {
        // Dip the returning beam toward the player's boots before turning.
        if (Math.sin(elapsed * 0.9) > 0.45) {
          this.look = Math.atan2(dx, dz)
          this.pitch = Math.atan2(-1.25, distance)
        }
        if (elapsed > 2.6 && !this.called) {
          this.line = this.radio.say('waiting', time)
          this.called = true
        }
        return
      }
      if (this.called && canHold) this.line = this.radio.say('moving', time)
      this.lead = 1.6
    }
    this.mode = 'lead'
    if (!canHold) return

    // Read the same openings as the wall builder. This avoids casting
    // against animated limbs, haze or the closed doors in the fallback hall.
    const door = asylum && openings.find(d => d !== this.checked && Math.abs(mate.z - d.at) < d.width / 2)
    if (door) {
      this.door = door
      this.since = time
      this.mode = 'check'
      this.line = this.radio.say('corner', time, sideWord(yaw, door.side * HALL.wall - p.x, door.at - p.z))
    } else if (ahead > 2.3 && advance < 0.25) {
      this.mode = 'wait'
      this.since = time
      this.called = false
    }
  }
}
