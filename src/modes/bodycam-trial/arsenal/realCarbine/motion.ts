import {
  LookLag, Spring, addPose, approach, breathSway, clamp01, pose, sampleTrack, smooth, triggerPull, walkSway,
} from '../../weaponAnim.ts'

export const spec = {
  capacity: 20, interval: 0.18, reloadTime: 1.9,
  spread: 0.003, automatic: false, damage: 1.5, pellets: 1, falloffStart: 16, falloffEnd: 36, minDamageScale: .75,
} as const

export interface State {
  player: { speed: number; stride: number; yaw: number; pitch: number }
  weapon: { shots: number; ammo: number; reloadTime: number; reloadRemaining: number }
}

// Wrist poses in grip space. The fresh magazine and palm share a transform
// through the insertion. The fingers then move to the left-side operating lug.
const support = [-.044, .019, -.219, -.53, -.14, 1.52]
const carry = [-.033, -.086, .051, 0, -.08, 1.56]
const latch = [-.066, .027, -.094, .15, -.14, 1.55]
const reach = [
  { u: 0.035, v: support },
  { u: 0.13, v: [-.116, -.054, -.191, -.38, -.24, 1.04] },
  { u: 0.265, v: [-.145, -.42, -.073, -.61, .24, .88] },
]
const fresh = [
  { u: .30, v: [-.065, -.43, -.064, -.37, .11, -.31] },
  { u: .416, v: [-.042, -.204, -.025, -.19, .085, -.21] },
  { u: .492, v: [0, -.085, -.0094, .11, 0, 0], stop: true },
  { u: .566, v: [0, .003, .00033, .11, 0, 0] },
  { u: .593, v: [0, 0, 0, .11, 0, 0] },
]
const away = [-.1, -.086, -.109, -.17, -.16, 1.22]
const returnGrip = [
  { u: .65, v: away },
  { u: .75, v: [-.103, -.027, -.195, -.21, -.25, 1.14] },
  { u: .902, v: support },
]
const charge = [
  { u: .65, v: away },
  { u: .709, v: latch, stop: true },
  { u: .797, v: latch, stop: true },
  { u: .853, v: [-.129, .028, -.102, .04, -.28, 1.31] },
  { u: .967, v: support },
]

export class CarbineMotion {
  readonly gun = pose()
  readonly hand: number[] = []
  readonly mag: number[] = []
  hold = 0
  drop = -1
  seated = true
  bolt = 0
  handle = 0
  indexReach = 0
  release = 0
  trigger = 0
  shotAge = 1
  empty = false
  private reloading = false
  private shots = -1
  private time = 0
  private walk = 0
  private readonly kick = new Spring(34, .68)
  private readonly lag = new LookLag()
  private readonly sway = pose()

  // The switcher may deliver both a direct hook and the matching window event.
  fire(state: State) {
    if (this.shots === state.weapon.shots) return false
    this.shots = state.weapon.shots
    this.shotAge = 0
    this.kick.kick(3.75)
    return true
  }

  reload(state: State) {
    this.empty = state.weapon.ammo === 0
    this.reloading = true
  }

  update(dt: number, state: State, aspect: number, fov: number, reduced: boolean) {
    dt = Math.min(.1, Math.max(0, dt))
    this.time += dt
    this.shotAge += dt
    const { player, weapon } = state
    const loading = weapon.reloadRemaining > 0 && weapon.reloadTime > 0
    if (loading && !this.reloading) this.reload(state)
    this.reloading = loading
    const u = loading ? clamp01(1 - weapon.reloadRemaining / weapon.reloadTime) : 0
    const dry = loading && this.empty
    const lift = smooth(0, .17, u) * (1 - smooth(dry ? .795 : .69, .98, u))
    const tap = smooth(.51, .566, u) * (1 - smooth(.566, .64, u))
    const pull = dry ? smooth(.71, .791, u) : 0
    this.handle = pull * (1 - smooth(.797, .834, u))
    // Clear the trigger guard before pressing the catch. Keep the finger
    // alongside the receiver until the support hand is back on the fore-end.
    this.indexReach = smooth(0, .073, u) * (1 - smooth(dry ? .925 : .86, 1, u))
    this.release = smooth(.073, .116, u) * (1 - smooth(.149, .201, u))
    this.trigger = triggerPull(this.shotAge)
    this.drop = u >= .13 && u < .29 ? (u - .13) * weapon.reloadTime : -1
    this.seated = u < .13 || u >= .30
    this.hold = smooth(.245, .295, u) * (1 - smooth(.589, .65, u))
    sampleTrack(u < .5 ? reach : dry ? charge : returnGrip, u, this.hand)
    if (dry && u >= .709) this.hand[2] += .071 * pull * (1 - smooth(.797, .853, u))
    sampleTrack(fresh, u < .245 ? 1 : u, this.mag)
    const t = this.shotAge
    const cycling = smooth(0, .023, t) * (1 - smooth(.026, .086, t))
    const locked = dry ? (.9 + .1 * pull) * (1 - smooth(.797, .834, u))
      : weapon.ammo === 0 && !loading ? .9 * smooth(0, .023, t) : 0
    this.bolt = Math.max(locked, cycling)

    const portrait = smooth(1.18, .55, aspect)
    const motion = reduced ? .26 : 1
    const lens = Math.tan(Math.max(55, Math.min(110, fov)) * Math.PI / 360)
    const recoil = this.kick.step(dt) * motion
    const depth = Math.max(.30, .33 / lens) + .042 * portrait
    const g = this.gun
    this.walk = approach(this.walk, Math.min(1.5, player.speed / 1.85), 7, dt)
    const hurry = smooth(1.14, 1.5, this.walk) * (1 - lift)
    g.x = .095 - portrait * .021 + .008 * lift
    g.y = -depth * lens * (.53 + .09 * portrait - .23 * lift) + recoil * .115 + tap * .008
    g.z = -depth + recoil * .34 - .024 * lift
    g.pitch = -.017 - .092 * portrait - .15 * hurry * motion + recoil + lift * .021 + tap * .024
    g.yaw = .155 - portrait * .052 + lift * (.39 - portrait * .24)
    g.roll = .155 + .076 * portrait - lift * (.95 - portrait * .17) - recoil * .32
    addPose(g, breathSway(this.time, this.sway), motion)
    addPose(g, walkSway(player.stride, this.walk, this.sway), motion * (.81 - .4 * lift))
    addPose(g, this.lag.step(dt, player.yaw, player.pitch, this.sway), motion * .57)
  }
}

export { carry }
