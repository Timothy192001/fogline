// The bolt-action service rifle's working parts as a pure state machine: what
// the trigger, bolt and chargers are doing, when, and the beats the sound and
// the hands follow. No three, no clock of its own, so node can test it.
//
// Numbers come from the trench game's own rifle (src/game/rules/guns.ts): ten
// rounds, a shot about every second including working the bolt, and an empty
// rifle refilled with two five-round chargers in a little under three seconds.
import { GUNS } from '../../game/rules/guns.ts'

const RIFLE = GUNS.rifle

export const ACTION = {
  capacity: RIFLE.mag,
  /** Rounds on one charger (stripper clip). */
  charger: 5,
  /** Recoil settles and the hand leaves the wrist of the stock. */
  settle: 0.22,
  /** Working the bolt: up, back, forward, down, hand home. The shot-to-shot
   * interval is settle + cycle, the trench rifle's own. */
  cycle: RIFLE.interval - 0.22,
  /** Beats within the cycle, as fractions of it. */
  beats: { up: [0, 0.16], back: [0.16, 0.4], eject: 0.34, forward: [0.46, 0.7], down: [0.7, 0.84] },
  /** Reload: open a closed bolt, each charger, and closing. An empty rifle
   * already has its bolt held open, so it takes two chargers and the close:
   * the trench rifle's reload time. */
  open: 0.34,
  close: 0.5,
  chargerTime: (RIFLE.reload - 0.5) / 2,
  /** Within one charger: seated in the guides, rounds pressed down, charger away. */
  chargerBeats: { seat: 0.4, strip: 0.85, away: 0.92 },
  /** Index finger back on the trigger after a shot. */
  trigger: 0.07,
} as const

export type Phase = 'ready' | 'spent' | 'settle' | 'cycle' | 'open' | 'reload'
export type ActionEvent = 'bolt_up' | 'bolt_back' | 'eject' | 'eject_live' | 'bolt_fwd' | 'bolt_down' | 'clip' | 'strip' | 'chamber'
export type Pull = 'fired' | 'empty' | 'busy'

/** What the model and the hands should show this frame. */
export interface ActionFrame {
  /** Bolt handle turned up, 0 down .. 1 up. */
  lift: number
  /** Bolt drawn back, 0 home .. 1 fully back. */
  travel: number
  /** Right hand: share of the way from the stock's wrist to the bolt knob. */
  toBolt: number
  /** Left hand: share of the way from the fore-end to the charger (the
   * right hand holds the bolt open meanwhile, as in the trench game). */
  toCharger: number
  /** Charger: 0 at the pouch .. 1 seated in the guides, `strip` the rounds pressed down. */
  charger: number
  strip: number
  chargerVisible: boolean
  trigger: number
  /** How much the whole rifle should turn for the work (stance weights). */
  working: number
  reloading: number
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const span = (u: number, [a, b]: readonly [number, number] | readonly number[]) => clamp01((u - a) / (b - a))
const ease = (t: number) => t * t * (3 - 2 * t)
const crossed = (from: number, to: number, at: number) => from < at && to >= at

export class RifleAction {
  ammo: number = ACTION.capacity
  chambered = true
  shots = 0
  phase: Phase = 'ready'
  /** Seconds into the current phase. */
  time = 0
  sinceShot = Infinity
  private requested = false
  private plan = { open: 0, chargers: 0 }

  get capacity() { return ACTION.capacity }

  /** Seconds left before the rifle can fire again (0 when ready). */
  get busy(): number {
    switch (this.phase) {
      case 'settle': return ACTION.settle - this.time + ACTION.cycle
      case 'cycle': return ACTION.cycle - this.time
      case 'reload': return this.reloadLength - this.time
      case 'spent':
      case 'open': return Infinity
      default: return 0
    }
  }

  get reloadLength(): number {
    return this.plan.open + this.plan.chargers * ACTION.chargerTime + ACTION.close
  }

  /** Seconds of reload left (0 when not reloading). */
  get reloadRemaining(): number {
    return this.phase === 'reload' ? Math.max(0, this.reloadLength - this.time) : 0
  }

  /** Press the trigger. */
  pull(): Pull {
    if (this.phase === 'open' || (this.phase === 'ready' && !this.chambered)) return 'empty'
    if (this.phase !== 'ready') return 'busy'
    this.ammo--
    this.shots++
    this.chambered = false
    this.sinceShot = 0
    this.enter('settle')
    return 'fired'
  }

  /** A second press can arrive while the stock is still kicking back. */
  cycle(): boolean {
    if (this.phase === 'settle' && !this.requested) {
      this.requested = true
      return true
    }
    if (this.phase !== 'spent') return false
    this.enter('cycle')
    return true
  }

  /** Start refilling the magazine. False if busy or already full. */
  reload(): boolean {
    if (this.phase !== 'ready' && this.phase !== 'spent' && this.phase !== 'open') return false
    if (this.ammo >= ACTION.capacity) return false
    const open = this.phase === 'open'
    // Opening a loaded rifle throws the chambered round out: count it gone.
    const after = this.ammo - (!open && this.chambered ? 1 : 0)
    this.plan = {
      open: open ? 0 : ACTION.open,
      chargers: Math.min(2, Math.ceil((ACTION.capacity - after) / ACTION.charger)),
    }
    this.enter('reload')
    return true
  }

  /** Advance by dt seconds. Returns the beats crossed, in order. */
  step(dt: number): ActionEvent[] {
    const events: ActionEvent[] = []
    let left = Math.max(0, dt)
    this.sinceShot += left
    // Carry leftover time across phase changes so a long frame loses no beat.
    for (let guard = 0; guard < 8 && left > 0; guard++) {
      const from = this.time
      const to = from + left
      const length = this.phaseLength()
      const end = Math.min(to, length)
      this.beats(from, end, events)
      this.time = end
      left = to - end
      if (end < length) break
      this.finish()
    }
    return events
  }

  frame(): ActionFrame {
    const f: ActionFrame = {
      lift: 0, travel: 0, toBolt: 0, toCharger: 0, charger: 0, strip: 0, chargerVisible: false,
      trigger: this.sinceShot < ACTION.trigger ? 1 - this.sinceShot / ACTION.trigger : 0,
      working: 0, reloading: 0,
    }
    const t = this.time
    if (this.phase === 'cycle') {
      const u = t / ACTION.cycle, b = ACTION.beats
      f.lift = ease(span(u, b.up)) * (1 - ease(span(u, b.down)))
      f.travel = ease(span(u, b.back)) * (1 - ease(span(u, b.forward)))
      f.toBolt = ease(span(u, [0, 0.13])) * (1 - ease(span(u, [b.down[1], 1])))
      f.working = f.toBolt
    } else if (this.phase === 'open') {
      f.lift = f.travel = 1
      f.toBolt = 1 - ease(clamp01(t / 0.22))
      f.working = f.toBolt
    } else if (this.phase === 'reload') {
      const { open, chargers } = this.plan
      const length = this.reloadLength
      f.reloading = ease(clamp01(t / 0.25)) * (1 - ease(clamp01((t - (length - 0.3)) / 0.3)))
      if (t < open) {
        const u = t / open
        f.toBolt = ease(clamp01(u / 0.3))
        f.lift = ease(span(u, [0.3, 0.6]))
        f.travel = ease(span(u, [0.6, 1]))
      } else if (t < open + chargers * ACTION.chargerTime) {
        f.lift = f.travel = f.toBolt = 1
        const q = ((t - open) % ACTION.chargerTime) / ACTION.chargerTime
        const c = ACTION.chargerBeats
        f.toCharger = ease(clamp01(q / 0.12)) * (1 - ease(span(q, [c.away, 1])))
        f.charger = ease(span(q, [0.05, c.seat]))
        f.strip = ease(span(q, [c.seat + 0.05, c.strip]))
        f.chargerVisible = q < c.away
      } else {
        const u = (t - open - chargers * ACTION.chargerTime) / ACTION.close
        f.toBolt = 1 - ease(span(u, [0.84, 1]))
        f.travel = 1 - ease(span(u, [0.05, 0.6]))
        f.lift = 1 - ease(span(u, [0.6, 0.84]))
      }
    }
    return f
  }

  private enter(phase: Phase) {
    this.phase = phase
    this.time = 0
  }

  private phaseLength(): number {
    switch (this.phase) {
      case 'settle': return ACTION.settle
      case 'cycle': return this.ammo > 0 ? ACTION.cycle : ACTION.cycle * ACTION.beats.back[1]
      case 'reload': return this.reloadLength
      default: return Infinity
    }
  }

  private beats(from: number, to: number, events: ActionEvent[]) {
    if (this.phase === 'cycle') {
      const c = ACTION.cycle, b = ACTION.beats
      if (crossed(from, to, b.up[0] * c + 1e-6)) events.push('bolt_up')
      if (crossed(from, to, b.back[0] * c)) events.push('bolt_back')
      if (crossed(from, to, b.eject * c)) events.push('eject')
      if (this.ammo > 0) {
        if (crossed(from, to, b.forward[0] * c)) events.push('bolt_fwd')
        if (crossed(from, to, b.forward[1] * c)) { this.chambered = true; events.push('chamber') }
        if (crossed(from, to, b.down[0] * c)) events.push('bolt_down')
      }
    } else if (this.phase === 'reload') {
      const { open, chargers } = this.plan
      if (open > 0) {
        if (crossed(from, to, open * 0.3)) events.push('bolt_up')
        if (crossed(from, to, open * 0.6)) events.push('bolt_back')
        if (crossed(from, to, open * 0.9)) {
          events.push(this.chambered ? 'eject_live' : 'eject')
          if (this.chambered) this.ammo--
          this.chambered = false
        }
      }
      for (let i = 0; i < chargers; i++) {
        const at = open + i * ACTION.chargerTime
        if (crossed(from, to, at + ACTION.chargerBeats.seat * ACTION.chargerTime)) events.push('clip')
        if (crossed(from, to, at + ACTION.chargerBeats.strip * ACTION.chargerTime)) {
          this.ammo = Math.min(ACTION.capacity, this.ammo + ACTION.charger)
          events.push('strip')
        }
      }
      const closing = open + chargers * ACTION.chargerTime
      if (crossed(from, to, closing + 0.05 * ACTION.close)) events.push('bolt_fwd')
      if (crossed(from, to, closing + 0.6 * ACTION.close)) {
        if (this.ammo > 0) { this.chambered = true; events.push('chamber') }
        events.push('bolt_down')
      }
    }
  }

  private finish() {
    switch (this.phase) {
      case 'settle':
        this.enter(this.requested ? 'cycle' : 'spent')
        this.requested = false
        break
      case 'cycle': this.enter(this.ammo > 0 ? 'ready' : 'open'); break
      case 'reload': this.enter(this.chambered ? 'ready' : 'open'); break
      default: break
    }
  }
}
