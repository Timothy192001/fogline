import {
  addPose, approach, breathSway, clamp01, framedDepth, LookLag, pose, smooth, walkSway,
} from '../../weaponAnim.ts'

export const spec = {
  capacity: 6, interval: 0.45, reloadTime: 2.2, damage: 3, pellets: 1, spread: 0,
  falloffStart: 8, falloffEnd: 24, minDamageScale: 0.55,
} as const
export const step = Math.PI / 3
export const swingAngle = 2.03
export const release = 0.335
export const seat = 0.69

export function mechanics() {
  return {
    open: 0, rod: 0, fall: -1, loader: 0, insert: 0, withdraw: 0, turn: 0, grip: 0,
    index: 0, hammer: 0, trigger: 0, kick: 0, roll: 0, smoke: 1,
  }
}

export type Cycle = ReturnType<typeof mechanics>

/** Independent of frame rate. The extractor and all six rims travel together
 * until the cases clear the ratchet. The loader releases only at full depth. */
export function cycle(out: Cycle, shots: number, age: number, u: number, reduced: boolean) {
  const cock = smooth(0, 0.032, age)
  const strike = smooth(0.032, 0.057, age)
  const t = Math.max(0, age - 0.043)
  out.index = (shots - 1 + cock) * step
  out.hammer = cock - strike
  out.trigger = smooth(0, 0.05, age) - smooth(0.1, 0.26, age)
  const recoil = (reduced ? 0.32 : 1) * (1 - smooth(0.32, 0.4, t))
  out.kick = recoil * (1 - Math.exp(-85 * t)) * Math.exp(-13 * t) * Math.cos(13 * t)
  out.roll = recoil * Math.sin(22 * t) * Math.exp(-11 * t)
  out.smoke = clamp01(t / 0.38)

  out.open = smooth(0.105, 0.218, u) - smooth(0.825, 0.906, u)
  out.rod = smooth(0.275, release, u) - smooth(release, 0.406, u)
  out.fall = u >= release && u < 0.50 ? (u - release) * spec.reloadTime : -1
  out.loader = smooth(0.50, 0.602, u)
  out.insert = smooth(0.602, seat, u)
  out.turn = smooth(seat, 0.736, u)
  out.withdraw = smooth(0.736, 0.82, u)
  out.grip = smooth(0.022, 0.17, u) - smooth(0.84, 0.99, u)
  return out
}

export interface ViewState {
  player: { yaw: number; pitch: number; speed: number; stride: number }
  weapon: { ammo?: number; shots: number; reloadRemaining: number; reloadTime: number }
  camera: { fov: number; aspect: number }
}

/** Events and direct calls can describe the same accepted shot. Host shot IDs
 * are global across weapons, so only increment our ratchet on a local shot. */
export class RevolverMotion {
  readonly parts = mechanics()
  readonly gun = pose()
  private scratch = pose()
  private lag = new LookLag()
  private count = 0
  private last = -1
  private age = 1
  private clock = 0
  private movement = 0
  private hostReload = false
  progress = 0

  shot(id: number) {
    if (this.last === id) return
    this.last = id
    this.count++
    this.age = 0
  }

  reload() {
    if (!this.progress) this.progress = Number.EPSILON
  }

  update(dt: number, state: ViewState, reduced: boolean) {
    const { player, camera, weapon } = state
    this.clock += dt
    // Preserve the draw and the recoil peak on slow frames. Resume the
    // host clock immediately after each so smoke clears before the next shot.
    const previousAge = this.age
    this.age += dt
    let sampleAge = this.age
    if (previousAge === 0) sampleAge = Math.min(this.age, 0.032)
    else if (previousAge <= 0.075 && this.age > 0.09) sampleAge = 0.075
    if (weapon.reloadRemaining > 0) {
      this.hostReload = true
      this.progress = clamp01(1 - weapon.reloadRemaining / (weapon.reloadTime || spec.reloadTime))
    } else if (this.hostReload) {
      this.hostReload = false
      this.progress = 0
    } else if (this.progress > 0) {
      this.progress += dt / spec.reloadTime
      if (this.progress >= 1) this.progress = 0
    }
    const u = this.progress
    const parts = cycle(this.parts, this.count, sampleAge, u, reduced)
    const lift = smooth(0, 0.216, u) - smooth(0.84, 1, u)
    const tip = smooth(0.16, 0.284, u) - smooth(0.37, 0.53, u)
    // Hold the open cylinder above the firing wrist as the loader comes in.
    const loading = smooth(0.37, 0.54, u) - smooth(0.85, 0.985, u)
    const close = smooth(0.84, 0.903, u) - smooth(0.903, 0.978, u)
    const aim = (1 - smooth(0.36, 1.1, this.age)) * (1 - lift)
    const strength = reduced ? 0.32 : 1
    const d = Math.max(0.205, framedDepth(camera.fov))
    const h = d * Math.tan(camera.fov * Math.PI / 360)
    const p = this.gun
    this.movement = approach(this.movement, Math.min(1.4, player.speed / 1.7), 7, dt)
    const run = smooth(0.93, 1.4, this.movement) * strength * (1 - lift)
    p.x = h * Math.min(1.8, camera.aspect) * (0.078 - aim * 0.045) + lift * 0.009 - loading * 0.027
    p.y = h * (-0.49 + aim * 0.16 + lift * 0.23 - run * 0.19) + parts.kick * 0.025
    p.z = -d - 0.044 * lift - 0.046 * loading - aim * 0.014 + parts.kick * 0.045
    p.pitch = 0.045 + parts.kick * 0.41 + lift * 0.16 + tip * 0.30 + loading * 0.065 - run * 0.26
    p.yaw = 0.14 - aim * 0.095 - lift * 0.55 + tip * 0.07 - loading * 0.22
    p.roll = 0.19 - lift * 0.85 - loading * 0.32 - parts.roll * 0.245 + close * 0.17 * strength
    const sway = strength * (1 - 0.8 * lift)
    addPose(p, breathSway(this.clock, this.scratch), sway)
    addPose(p, walkSway(player.stride, this.movement, this.scratch), sway)
    addPose(p, this.lag.step(dt, player.yaw, player.pitch, this.scratch), sway)
  }
}
