// Weighted recoil for a gun held at the shoulder, built on the shared arsenal's springs.
// No three import, so node can test it. Units: metres, seconds, radians, kilograms.
//
// A shot gives the gun its momentum (impulse / mass, the free recoil velocity). With a stock, most of
// that goes into the shoulder and the man behind it. What reaches the view comes in two parts:
//  - the gun: a quick, stiff jab back and a muzzle flip. It overshoots a little as it comes home, which
//    reads as the weight of the gun settling.
//  - the body: a slower push of the shoulder, and a slow climb that drags back down. It is barely
//    visible on one shot. Under automatic fire it builds up into the climb you have to fight.
// The stance is the trench game's own (gun at the shoulder, iron sights). With the cheek on the stock
// (aiming) the gun is braced: it flips less and comes home sooner. Pistols have no stock: the wrists
// take the jab, so less shove reaches the view and the flip is bigger.
import { Spring, pose, rng, type Pose } from '../../shared/arsenal/handling.ts'

export interface RecoilSpec {
  /** The gun's weight (kg). */
  mass: number
  /** Momentum of bullet and gas (N s): bullet mass x muzzle velocity, plus about a third of that again for the gas. */
  impulse: number
  /** Muzzle flip at the hip (rad/s), its random roll and yaw (rad/s, either sign). */
  rise: number
  roll: number
  yaw: number
  /** Shouldered (stocked) or held out in the hands. */
  stock: boolean
  /** Automatic guns: rattle of the receiver while the bolt runs (m at full kick), and the share of
   *  each flip that piles into the slow climb of a burst. */
  rattle?: number
  climb?: number
}

export const SHOULDER = {
  /** Share of the free recoil velocity that reaches the view, with and without a stock. */
  carry: { stock: 0.4, hand: 0.13 },
  /** The gun's spring (rad/s, damping ratio): settles in about a fifth of a second, one small overshoot. */
  gun: { omega: 24, zeta: 0.52 },
  flip: { omega: 20, zeta: 0.45 },
  /** The body's springs: slow, nearly critical, so they roll back without bouncing. The shoulder
   *  rocks back and forward again; the arms lift with the flip and take the muzzle back down. */
  body: { omega: 7.5, zeta: 0.95 },
  climb: { omega: 10.5, zeta: 0.95 },
  /** A burst's climb: slow to build, slow to drag back down (about a second). */
  burst: { omega: 3.5, zeta: 1 },
  /** Shares of the shove and the flip passed on to the body. */
  bodyShove: 0.3,
  bodyClimb: 0.15,
  /** Cheek on the stock (aiming): the shove and the rotation that remain. */
  braced: { shove: 0.8, rotate: 0.62 },
  /** The flip lifts the hands a little too (m per rad). */
  lift: 0.06,
  /** Shot to shot variation (share either way). */
  spread: 0.15,
  /** The most shove one shot can give (m/s): a heavy load in a light gun can't throw it off screen. */
  maxShove: 2.4,
} as const

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** Free recoil velocity (m/s). */
export const freeRecoil = (s: RecoilSpec) => s.impulse / Math.max(0.2, s.mass)

/** The impulses of one shot. `ads` 0 (hip) .. 1 (on the sights); `scale` the game's kick multiplier (Steady Hand). */
export function shotKick(s: RecoilSpec, ads: number, scale = 1) {
  const brace = clamp(ads, 0, 1)
  const shove = Math.min(SHOULDER.maxShove, freeRecoil(s) * (s.stock ? SHOULDER.carry.stock : SHOULDER.carry.hand))
  const k = Math.max(0, scale)
  const back = shove * k * (1 - (1 - SHOULDER.braced.shove) * brace)
  const turn = k * (1 - (1 - SHOULDER.braced.rotate) * brace)
  return { back, rise: s.rise * turn, roll: s.roll * turn, yaw: s.yaw * turn }
}

/** Integrated with the shared fixed-substep springs: the same kick and return at 30 and 144 Hz. */
export class ShoulderRecoil {
  private z = new Spring(SHOULDER.gun.omega, SHOULDER.gun.zeta)
  private pitch = new Spring(SHOULDER.flip.omega, SHOULDER.flip.zeta)
  private roll = new Spring(SHOULDER.gun.omega * 0.9, SHOULDER.gun.zeta)
  private yaw = new Spring(SHOULDER.gun.omega * 0.85, SHOULDER.gun.zeta * 1.1)
  private bodyZ = new Spring(SHOULDER.body.omega, SHOULDER.body.zeta)
  private bodyPitch = new Spring(SHOULDER.climb.omega, SHOULDER.climb.zeta)
  private burst = new Spring(SHOULDER.burst.omega, SHOULDER.burst.zeta)
  private random: () => number
  private rattle = 0
  private time = 0
  readonly out: Pose = pose()

  constructor(seed = 7) { this.random = rng(seed) }

  fire(s: RecoilSpec, ads: number, scale = 1): void {
    const k = shotKick(s, ads, scale)
    const vary = () => 1 + SHOULDER.spread * (2 * this.random() - 1)
    const sign = () => (this.random() < 0.5 ? -1 : 1)
    const back = k.back * vary()
    this.z.kick(back)
    this.bodyZ.kick(back * SHOULDER.bodyShove)
    const rise = k.rise * vary()
    this.pitch.kick(rise)
    this.bodyPitch.kick(rise * SHOULDER.bodyClimb)
    this.burst.kick(rise * (s.climb ?? 0))
    this.roll.kick(k.roll * vary() * sign())
    this.yaw.kick(k.yaw * vary() * sign())
    this.rattle = s.rattle ?? 0
  }

  /** The offset to add to the hold this frame: x, y, z (+z back toward the eye), pitch (+ muzzle up), yaw, roll. */
  step(dt: number): Pose {
    const o = this.out
    this.time += Math.max(0, dt)
    const z = this.z.step(dt), bz = this.bodyZ.step(dt)
    const p = this.pitch.step(dt), bp = this.bodyPitch.step(dt)
    o.z = z + bz
    o.pitch = p + bp + this.burst.step(dt)
    o.y = o.pitch * SHOULDER.lift
    o.roll = this.roll.step(dt)
    o.yaw = this.yaw.step(dt)
    // An automatic's receiver buzzes while the bolt runs: tied to how far back the gun still is.
    const buzz = this.rattle * Math.min(1, Math.abs(z) * 30)
    o.x = buzz * Math.sin(this.time * 173)
    o.y += buzz * Math.sin(this.time * 211 + 1.3)
    return o
  }

  /** Still moving (any channel off its rest by more than a hair). */
  get settling(): boolean {
    return [this.z, this.pitch, this.roll, this.yaw, this.bodyZ, this.bodyPitch, this.burst].some((s) => Math.abs(s.x) > 1e-5 || Math.abs(s.v) > 1e-4)
  }

  reset(): void {
    for (const s of [this.z, this.pitch, this.roll, this.yaw, this.bodyZ, this.bodyPitch, this.burst]) s.reset()
  }
}
