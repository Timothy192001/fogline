import { GUNS } from '../../game/rules/guns.ts'
import { GrenadeBag } from '../../game/rules/grenades.ts'
import { RifleAction, type Pull } from './rifleAction.ts'
import { PITCH } from './assault.ts'

export const CARRIED = ['rifle', 'pistol', 'shotgun'] as const
export type Carried = typeof CARRIED[number]
export type Arm = Carried | 'mg'
/** The MG post on the first bay's fire step, in a section's own frame: past
 * the last of the squad's ladders and short of the traverse, so the men who
 * go over on the whistle never share the step with it. The pintle head (y)
 * stands just over the parapet, the gun faces the enemy (-X). */
export const MOUNT = { x: -1.12, y: 2.82, z: -7, yaw: Math.PI / 2 }
/** The section the wearer stands in, as the trench draws it: the home bay
 * at 0, or the enemy bay a pitch out once past halfway across. */
export const sectionOrigin = (x: number) => (x < -PITCH / 2 ? -PITCH : 0)
/** The pintle in world space for a wearer at `x`. */
export function mountAt(x: number, out: { x: number; y: number; z: number }) {
  out.x = MOUNT.x + sectionOrigin(x)
  out.y = MOUNT.y
  out.z = MOUNT.z
  return out
}
export const nearMount = (x: number, z: number) => Math.hypot(x - sectionOrigin(x) + 0.36, z - MOUNT.z) < 1.27
const CLIMB_TIME = 0.86
export const THROW = { release: 0.54, length: 0.94 }
export const smooth = (t: number, a: number, b: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

/** One clock for input gates, moving parts, sounds and case release. */
export class Loadout {
  readonly rifle = new RifleAction()
  readonly grenades = new GrenadeBag()
  private rounds = { pistol: GUNS.pistol.mag, shotgun: GUNS.shotgun.mag, mg: GUNS.mg.mag }
  private carried: Carried = 'rifle'
  private destination: Arm = 'rifle'
  private swapLength = 0
  private swapLeft = 0
  private refill = 0
  private fromEmpty = false
  private shells = 0
  private delay = 0
  active: Arm = 'rifle'
  shots = 0
  sinceShot = Infinity
  throwTime = Infinity
  reloadTime = 0
  readonly beats: string[] = []

  get mounted() { return this.active === 'mg' }
  get ammo() { return this.active === 'rifle' ? this.rifle.ammo : this.rounds[this.active] }
  get capacity() { return GUNS[this.active].mag }
  get swapping() { return this.swapLeft > 0 }
  /** Smooth approach to the gun, and the reverse when stepping down. */
  get climb() {
    if (this.swapping && this.swapLength === CLIMB_TIME) {
      const progress = smooth(1 - this.swapLeft / this.swapLength, 0.04, 0.96)
      return this.destination === 'mg' ? progress : 1 - progress
    }
    return this.mounted ? 1 : 0
  }
  get lowered() {
    return this.swapping ? Math.sin(Math.PI * this.swapLeft / this.swapLength) : 0
  }
  get throwing() { return this.throwTime < THROW.length }
  get cooldown() { return Math.max(this.delay, this.swapLeft, THROW.length - this.throwTime,
    this.active === 'rifle' ? Math.min(9, this.rifle.busy) : 0) }
  get reloadRemaining() {
    return this.active === 'rifle' ? this.rifle.reloadRemaining : Math.max(0, this.reloadTime - this.refill)
  }
  get progress() { return this.reloadTime ? this.refill / this.reloadTime : 0 }
  get shellTime() { return (this.refill - 0.23) / GUNS.shotgun.reload }
  get inserting() { return this.shellTime >= 0 && this.shellTime < this.shells }
  get pumping() {
    if (this.active !== 'shotgun') return Infinity
    if (this.reloadTime) return this.fromEmpty ? (this.shellTime - this.shells) * GUNS.shotgun.reload / 0.48 : Infinity
    return (this.sinceShot - 0.18) / (GUNS.shotgun.interval - 0.18)
  }
  private get free() {
    return !this.swapping && !this.throwing && !this.reloadRemaining && this.delay <= 0 &&
      (this.active !== 'rifle' || ['ready', 'spent', 'open'].includes(this.rifle.phase))
  }

  select(id: Carried) {
    if (this.mounted || id === this.active) return false
    return this.exchange(id)
  }
  next(direction = 1) {
    return this.select(CARRIED[(CARRIED.indexOf(this.carried) + direction + CARRIED.length) % CARRIED.length])
  }
  use(x: number, z: number) {
    return this.mounted ? this.exchange(this.carried) : nearMount(x, z) && this.exchange('mg')
  }
  private exchange(id: Arm) {
    if (!this.free) return false
    this.destination = id
    this.swapLeft = this.swapLength = id === 'mg' || this.mounted ? CLIMB_TIME : 0.48
    return true
  }
  /** Off the gun at once, back to the carried arm: the wearer was knocked
   * down at the post, or the host moved them. False if not at the post. */
  stand() {
    if (!this.mounted && !(this.swapping && this.swapLength === CLIMB_TIME)) return false
    this.active = this.destination = this.carried
    this.swapLeft = 0
    this.sinceShot = Infinity
    return true
  }
  grenade() {
    if (!this.free || this.mounted || !this.grenades.take()) return false
    this.throwTime = 0
    return true
  }
  cycle() {
    return this.active === 'rifle' && !this.swapping && !this.throwing && this.rifle.cycle()
  }
  pull(): Pull {
    if (this.swapping || this.throwing || this.delay > 0) return 'busy'
    if (this.active === 'rifle') {
      if (this.cycle()) return 'busy'
      const result = this.rifle.pull()
      if (result !== 'fired') return result
    } else {
      if (this.reloadTime) {
        // A live chamber permits interrupting a tube top-up.
        if (this.active !== 'shotgun' || this.fromEmpty) return 'busy'
        this.reloadTime = 0
      }
      if (!this.ammo) return 'empty'
      this.rounds[this.active]--
      this.delay = GUNS[this.active].interval
    }
    this.shots++
    this.sinceShot = 0
    return 'fired'
  }
  reload() {
    if (!this.free || this.ammo === this.capacity) return false
    if (this.active === 'rifle') {
      if (!this.rifle.reload()) return false
      this.reloadTime = this.rifle.reloadLength
    } else {
      this.fromEmpty = !this.ammo
      this.shells = this.capacity - this.ammo
      this.reloadTime = this.active === 'shotgun'
        ? 0.23 + this.shells * GUNS.shotgun.reload + (this.fromEmpty ? 0.48 : 0) + 0.23
        : GUNS[this.active].reload
    }
    this.refill = 0
    return true
  }

  /** Host limits dt below the shortest fire interval. Preserve overshoot
   * for held fire so low frame rates don't quantise the MG to half speed. */
  step(dt: number, held = false): boolean {
    const out = this.beats
    out.length = 0
    const prior = this.reloadTime ? this.refill : this.sinceShot
    const overdue = this.delay > 0 ? Math.max(0, dt - this.delay) : 0
    this.sinceShot += dt
    this.delay = Math.max(0, this.delay - dt)
    if (this.swapping) {
      this.swapLeft = Math.max(0, this.swapLeft - dt)
      if (this.swapLeft <= this.swapLength / 2 && this.active !== this.destination) {
        this.active = this.destination
        if (this.active !== 'mg') this.carried = this.active
        this.sinceShot = Infinity
        out.push('draw')
      }
      return false
    }
    if (this.throwing) {
      const was = this.throwTime
      this.throwTime += dt
      if (was < 0.24 && this.throwTime >= 0.24) out.push('pin')
      if (was < THROW.release && this.throwTime >= THROW.release) out.push('throw')
      return false
    }
    if (this.active === 'rifle') {
      out.push(...this.rifle.step(dt))
      if (this.rifle.phase !== 'reload') this.reloadTime = 0
      return false
    }
    if (this.reloadTime) this.refill += dt
    const elapsed = this.reloadTime ? this.refill : this.sinceShot
    const cross = (at: number) => prior < at && elapsed >= at
    const cue = (at: number, beat: string) => { if (cross(at)) out.push(beat) }
    if (this.active === 'shotgun') {
      const start = this.reloadTime ? 0.23 + this.shells * GUNS.shotgun.reload : 0.18
      const rack = this.reloadTime ? 0.48 : GUNS.shotgun.interval - start
      if (this.reloadTime) {
        for (let i = 0; i < this.shells; i++) {
          if (cross(0.23 + (i + 0.82) * GUNS.shotgun.reload)) {
            this.rounds.shotgun++
            out.push('shell_in')
          }
        }
      }
      if (!this.reloadTime || this.fromEmpty) {
        cue(start + rack * 0.06, 'pump_back')
        if (!this.reloadTime) cue(start + rack * 0.42, 'hull')
        cue(start + rack * 0.56, 'pump_fwd')
      }
    } else if (this.reloadTime) {
      const pistol = this.active === 'pistol'
      cue(0.19, pistol ? 'revolver_open' : 'pan_off')
      if (cross(pistol ? 0.62 : 0.87)) {
        this.rounds[this.active] = 0
        if (pistol) out.push('cases')
      }
      if (cross(this.reloadTime * 0.72)) {
        this.rounds[this.active] = this.capacity
        out.push(pistol ? 'loader' : 'pan_on')
      }
      cue(this.reloadTime * 0.87, pistol ? 'revolver_close' : 'bolt_fwd')
    }
    if (this.reloadTime && elapsed >= this.reloadTime) this.reloadTime = 0
    if (held && this.mounted && this.ammo && this.pull() === 'fired') {
      this.delay -= overdue
      return true
    }
    return false
  }
}
