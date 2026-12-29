import {
  flashCurve, glowCurve, pose, Recoil, rng, slideCycle, Spring, triggerPull, WEAPON,
} from '../../weaponAnim.ts'

export const profiles = {
  pistol:   { kick: 1,    flame: 0.15, gas: 1,    radius: 0.005,  length: 0.019, action: 'auto' },
  shotgun:  { kick: 1.45, flame: 0.29, gas: 1.45, radius: 0.010,  length: 0.062, action: 'pump' },
  revolver: { kick: 1.24, flame: 0.21, gas: 1.15, radius: 0.0055, length: 0.033, action: 'cylinder' },
  carbine:  { kick: 0.76, flame: 0.19, gas: 0.85, radius: 0.005,  length: 0.045, action: 'auto' },
} as const
export type Gun = keyof typeof profiles
export const CASES = 12, PUFFS = 16

/** A host shot and its arsenal notification can arrive in either order.
 * Consume once per simulation tick. A cylinder retains its brass across switches. */
export class FireEvents {
  active: Gun = 'pistol'
  private host = false
  private shot?: Gun
  private opened = false
  private spent = 0
  private hull = false
  fired = false
  count = 0
  fromHost = false
  hostFire() { this.host = true }

  notify(id: unknown, event: unknown) {
    if (id !== 'pistol' && id !== 'revolver' && id !== 'carbine' && id !== 'shotgun') return
    if (event === 'switch') {
      this.active = id
      this.opened = false
    } else if (event === 'shot') {
      this.shot = id
      this.active = id
    } else if (event === 'eject' && id === this.active) this.opened = true
  }

  consume() {
    this.fromHost = this.host
    this.fired = this.host || !!this.shot
    this.count = 0
    const action = profiles[this.shot ?? this.active].action
    if (action === 'cylinder') {
      if (this.fired) this.spent = Math.min(6, this.spent + 1)
      if (this.opened) { this.count = this.spent; this.spent = 0 }
    } else if (action === 'pump') {
      if (this.fired) this.hull = true
      if (this.opened && this.hull) { this.count = 1; this.hull = false }
    } else if (this.fired) this.count = 1 // automatic extraction, even without an eject notification
    this.host = this.opened = false
    this.shot = undefined
  }
}

/** Residual motion at the wrists. The stock rig already integrates Recoil,
 * so only add the fast part of the impulse and the slower shoulder return.
 * The camera owns all lens rotation and shake. */
export class FireMotion {
  private wrist = new Recoil()
  private shoulder = new Spring(18, 0.58)
  private random = rng(381)
  private frames = 0
  private duration = 0
  private strength = 0
  private native = false
  private stock = new Recoil()
  private stockOffset = pose()
  private stockRandom = rng(1)
  private current: Gun = 'pistol'
  readonly offset = pose()
  age = -1
  slide = 0
  trigger = 0
  glow = 0
  flash = 0
  seed = 0

  constructor() {
    for (const axis of [this.wrist.pitch, this.wrist.roll, this.wrist.yaw, this.wrist.y, this.wrist.z]) {
      axis.omega *= 1.55
      axis.zeta = 0.47
    }
  }

  update(dt: number, id: Gun, fired: boolean, locked: boolean, reduced: boolean, existingKick: boolean, fallback = false) {
    if (this.current !== id) {
      this.current = id
      this.age = -1
      for (const axis of [this.wrist.pitch, this.wrist.yaw, this.wrist.roll, this.wrist.y, this.wrist.z, this.shoulder]) axis.reset()
    }
    if (fired) {
      this.native = existingKick
      // The preferred rig always integrates its stock impulse, even with
      // reduced motion. Match the animator seed to attenuate its roll too.
      if (existingKick && !fallback && reduced) this.stock.fire(this.stockRandom, 0.9)
      this.age = this.frames = 0
      this.seed = this.random()
      this.duration = 0.014 + 0.012 * this.random()
      this.strength = profiles[id].kick
      this.wrist.fire(this.random)
      this.shoulder.kick(0.29)
    } else if (this.age >= 0) this.age += dt
    const t = this.age
    // Sample into the first stroke even at 15 Hz. Dwell at the stop, then
    // stretch only the forward run so the barrel clears the nose for a beat.
    const stroke = t < 0 ? -1 : t < 0.026
      ? WEAPON.slideBack * Math.min(1, 0.77 + t * 20)
      : WEAPON.slideBack + (t - 0.026) * 0.67
    this.slide = profiles[id].action === 'auto' ? slideCycle(stroke, locked) : 0
    this.trigger = triggerPull(t * 0.88)
    this.glow = glowCurve(t)
    this.flash = t >= 0 && this.frames++ < 2 && t < this.duration
      ? flashCurve(t * 0.046 / this.duration) * (reduced ? 0.45 : 1) : 0

    const h = fired ? Math.min(0.023, Math.max(dt, 0.009)) : dt
    const k = this.wrist.step(h, this.offset)
    const tail = this.shoulder.step(h)
    // The host impulse is about 1.5x the amplitude of the faster spring.
    const gain = reduced ? (fallback && this.native ? 0.08 : 0.35) * this.strength
      : 2.02 * this.strength - (this.native ? 1.5 : 0)
    const settle = tail * (reduced ? 0.18 : 1) * this.strength
    k.pitch = k.pitch * gain - settle * 1.4
    k.yaw *= gain * 0.4
    k.roll *= gain
    k.z = k.z * gain + settle
    k.y = k.y * gain + settle * 0.23
    if (reduced && !fallback) {
      const stock = this.stock.step(dt, this.stockOffset)
      k.pitch -= stock.pitch
      k.yaw -= stock.yaw
      k.roll -= stock.roll
      k.z -= stock.z
      k.y -= stock.y
    }
  }
}
