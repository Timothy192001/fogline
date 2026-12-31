// How the wearer carries the rifle in front of a chest-mounted camera. Pure
// pose maths on top of the shared arsenal's springs and sway (no three).
//
// Poses are the rifle's receiver in camera space: metres right, up and back
// (+z toward the lens), pitch muzzle-up, yaw muzzle-left, roll top-left; the
// same YXZ order as the camera. No iron sights: from a chest camera a rifle
// lives low in the frame, and a barrel with no pitch or yaw relative to the
// lens points straight at the middle of the picture wherever it is held, so
// the rifle itself is the aiming mark.
import type { Arm } from './loadout.ts'
import { GUNS } from '../../game/rules/guns.ts'
import {
  LookLag, WEAPON, addPose, approach, breathSway, clamp01, mixPose, pose, walkSway, type Pose,
} from '../../shared/arsenal/handling.ts'

export const STANCE = {
  /** Patrol carry at the hip: butt tucked under the right forearm, muzzle a
   * touch low and canted in, the fore-end and left hand in the lower middle. */
  carry: pose(0.16, -0.273, -0.24, -0.038, 0.19, 0.14),
  /** Pointed: drawn up tight and nearly level, so the barrel runs in toward
   * the middle of the picture. Still under the lens, still no sights. */
  point: pose(0.11, -0.206, -0.25, 0.026, 0.016, 0.06),
  /** Running: muzzle dropped across the body. */
  run: pose(0.19, -0.313, -0.23, -0.145, 0.39, 0.28),
  /** Turned up and inward so the boltway and the charger guides face the lens. */
  reload: pose(0.07, -0.26, -0.24, 0.24, -0.05, -0.55),
} as const

/** Added on top, weighted: working the bolt rolls the right side out to the
 * hand; a wall close in front drives the muzzle up to high port. */
export const OFFSET = {
  work: pose(0.02, 0.01, 0.03, 0.03, -0.02, -0.18),
  port: pose(-0.02, 0.05, 0.2, 0.85, 0.12, 0.1),
} as const

export const HOLD = {
  /** Rates (1/s) into and out of the pointed stance, and of running. */
  raise: 7,
  lower: 5,
  run: 6,
  port: 9,
  /** Muzzle reach ahead of the chest at the carry (m); nearer walls push it up. */
  reach: 1.05,
  portSoft: 0.5,
  /** Pointing steadies the breathing and the swing of the walk. */
  steadyBreath: 0.55,
  steadyWalk: 0.4,
} as const

/** Cone half-angle (radians) a round leaves within: the trench game's hip
 * spread at the carry, much tighter pointed, wider on the move. */
export function spread(aim: number, speed: number, id: Arm = 'rifle'): number {
  const rifle = GUNS[id]
  const pointed = id === 'rifle' ? 0.6 : rifle.adsSpread
  const deg = rifle.hipSpread + (pointed - rifle.hipSpread) * clamp01(aim) + rifle.moveSpread * clamp01(speed / WEAPON.walkSpeed)
  return (deg * Math.PI) / 180
}

/** A uniformly scattered direction inside a cone: yaw and pitch offsets (rad)
 * from two uniform random numbers. */
export function scatter(cone: number, u: number, v: number) {
  const r = cone * Math.sqrt(clamp01(u)), a = 2 * Math.PI * v
  return { yaw: r * Math.cos(a), pitch: r * Math.sin(a) }
}

/** How far up to high port for this much open trench ahead (0 .. 1). */
export function portFor(clearance: number): number {
  return clamp01((HOLD.reach - clearance) / HOLD.portSoft)
}

export interface HoldInput {
  time: number
  /** Wants the rifle pointed (right mouse, or a long press on a phone). */
  aiming: boolean
  speed: number
  stride: number
  yaw: number
  pitch: number
  /** Open trench ahead of the chest (m). */
  clearance: number
  /** From the rifle action: the bolt being worked, the magazine being filled. */
  working: number
  reloading: number
  reducedMotion: boolean
}

const smoothstep = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x) }

export class Hold {
  aim = 0
  run = 0
  port = 0
  readonly out = pose()
  private readonly lag = new LookLag()
  private readonly a = pose()
  private readonly b = pose()
  private readonly sway = pose()
  private readonly swing = pose()

  step(dt: number, i: HoldInput): Pose {
    const running = i.speed > WEAPON.sprintSpeed ? 1 : 0
    this.run = approach(this.run, running, HOLD.run, dt)
    const wantAim = i.aiming && this.run < 0.5 && i.reloading < 0.5 ? 1 : 0
    this.aim = approach(this.aim, wantAim, wantAim > this.aim ? HOLD.raise : HOLD.lower, dt)
    this.port = approach(this.port, portFor(i.clearance), HOLD.port, dt)

    const o = this.out
    mixPose(o, STANCE.carry, STANCE.point, smoothstep(this.aim))
    mixPose(o, o, STANCE.run, smoothstep(this.run))
    addPose(o, OFFSET.work, clamp01(i.working))
    mixPose(o, o, STANCE.reload, clamp01(i.reloading))
    addPose(o, OFFSET.port, smoothstep(this.port))

    const motion = i.reducedMotion ? 0.3 : 1
    addPose(o, breathSway(i.time, this.sway), motion * 0.6 * (1 - HOLD.steadyBreath * this.aim))
    const walking = Math.min(1.6, i.speed / WEAPON.walkSpeed)
    mixPose(this.swing, this.swing, walkSway(i.stride, walking, this.a), -Math.expm1(-18 * dt))
    addPose(o, this.swing, motion * 0.42 * (1 - HOLD.steadyWalk * this.aim))
    addPose(o, this.lag.step(dt, i.yaw, i.pitch, this.b), motion)
    return o
  }
}
