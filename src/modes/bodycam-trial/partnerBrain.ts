import { DOORS, HALL } from './asylum.ts'
import { PartnerRadio, sideWord, type Transmission } from './partnerRadio.ts'

interface Point { x: number; z: number }
export interface Player { position: Point; velocity: Point; yaw: number; down?: boolean }
type Door = typeof DOORS[number]
const openings = DOORS.filter(door => door.ajar && !door.boarded)
const checkTime = 2.1

/** A patrol chooses where to stop and look. Formation, avoidance and the
 * rig's turn limits still apply, including when a player crowds a stop. */
export class Patrol {
  mode: 'lead' | 'check' | 'wait' | 'engage' = 'lead'
  line?: Transmission
  lead = 1.6
  pitch = -0.1
  look = 0 // model yaw, +Z forward
  /** Point on the wall for the hand torch during a doorway check. */
  doorAim?: Point
  private radio = new PartnerRadio()
  private door?: Door
  private checked?: Door
  private since = 0
  private called = false

  update(dt: number, time: number, mate: Point, player: Player, threat: Point | undefined,
    acquired: boolean, rear: boolean, asylum: boolean) {
    const { position: p, velocity, yaw } = player
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const dx = p.x - mate.x, dz = p.z - mate.z
    const ahead = dx * s + dz * c
    const distance = Math.hypot(dx, dz)
    const advance = -velocity.x * s - velocity.z * c
    this.line = undefined

    if (threat) {
      this.doorAim = undefined
      this.mode = 'engage'
      this.lead = 1.6
      if (acquired && !player.down) {
        const tx = threat.x - p.x, tz = threat.z - p.z
        if (rear) this.line = this.radio.say('behind', time)
        else if (Math.abs(tx * c - tz * s) > 0.6 * Math.hypot(tx, tz)) {
          this.line = this.radio.say('contact', time, sideWord(yaw, tx, tz))
        }
      }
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
        // Leave an eighth of the opening clear at each jamb for the
        // projecting trim and the time the wrist takes to follow the turn.
        this.doorAim ??= { x: this.door.side * HALL.wall, z: this.door.at }
        this.doorAim.z = this.door.at + 0.75 * this.door.width * slice * Math.sign(c)
        this.look = Math.atan2(this.doorAim.x - mate.x, this.doorAim.z - mate.z)
        this.pitch = -0.07 + 0.05 * Math.sin(elapsed * 6 / checkTime)
        return
      }
      this.doorAim = undefined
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
