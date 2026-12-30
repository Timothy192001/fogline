import { approach, clamp01, magDrop, RELOAD, smooth, TACTICAL, WEAPON } from '../../weaponAnim.ts'
import { DROP } from '../../magazineDrop.ts'
import type { Magazine } from '../../pistolMotion.ts'

// By 162 ms the feed lips and the top round have travelled the full
// depth of the well. No sideways drift or tumble while still inside.
export const CLEAR_TIME = 0.162
export function wellTravel(age: number) {
  return magDrop(Math.min(age, CLEAR_TIME)).along
}

/** The shared fall solver clamps to the original hall. For a release beyond
 * those walls, simulate about the release point and keep that origin fixed
 * as the player moves. Leave the original corridor collisions intact. */
export function dropOrigin(x: number, z: number, out: { x: number; z: number }) {
  const outside = Math.abs(x) > DROP.wall || z < DROP.far || z > DROP.near
  out.x = outside ? x : 0
  out.z = outside ? z : 0
}

export interface HandlingOptions {
  /** Loaded mass in kilograms. */
  mass?: number
  reducedMotion?: boolean
}

/** Contact weights only. The host supplies the clock and the gun, slide,
 * free wrist and magazine tracks. No second shot or reload simulation. */
export class Exchange {
  active = false
  empty = false
  u = 0
  lift = 0
  thumb = 0
  index = 0
  carry = 0
  guide = 0
  pressure = 0
  rack = 0
  dropAge = -1
  private released = false

  begin(w: Magazine) {
    // The timer can be observed before a delayed or repeated event.
    if (this.active) return
    this.active = true
    this.empty = w.ammo === 0
    this.released = false
  }

  /** True once on crossing the catch, including across skipped frames. */
  sample(w: Magazine): boolean {
    const running = w.reloadRemaining > 0 && w.reloadTime > 0
    if (running && !this.active) this.begin(w)
    const u = this.u = running ? clamp01(1 - w.reloadRemaining / w.reloadTime) : 1
    const b = this.empty ? RELOAD : TACTICAL
    this.lift = smooth(0, RELOAD.tiltIn[1], u) * smooth(1, b.tiltOut[0], u)
    this.thumb = smooth(b.release - 0.084, b.release, u) * smooth(b.release + 0.105, b.release + 0.024, u)
    this.index = smooth(0, 0.09, u) * smooth(0.97, b.regrip, u)
    this.carry = smooth(b.pouch, b.pouch + 0.025, u) * smooth(b.seat + 0.041, b.seat, u)
    this.guide = smooth(b.pouch, b.align - 0.025, u) * smooth(b.seat + 0.04, b.seat, u)
    this.pressure = smooth(b.seat - 0.052, b.seat, u) * smooth(b.seat + 0.046, b.seat, u)
    this.rack = this.empty ? smooth(0.62, RELOAD.grab, u) * smooth(0.766, RELOAD.rack, u) : 0
    this.dropAge = this.active && u >= b.release ? (u - b.release) * w.reloadTime : -1
    const release = this.dropAge >= 0 && !this.released
    if (release) this.released = true
    this.active = running
    return release
  }
}

export function wallWeight(distance: number) {
  return smooth(0.96, 0.46, distance)
}

/** Residual motion in camera metres and radians around the grip. The animator
 * already lowers the arms and trails yaw. Add load at the wrists and a short
 * roll on angular acceleration, leaving chest lead, sway and recoil alone. */
export class Handling {
  private load: number
  private amount: number
  private lastYaw = NaN
  private rate = 0
  private run = 0
  private roll = 0
  private wall = 0
  x = 0
  y = 0
  z = 0
  pitch = 0
  yaw = 0
  cant = 0

  constructor(options: HandlingOptions = {}) {
    this.load = clamp01(((options.mass ?? 0.94) - 0.48) / 0.92)
    this.amount = options.reducedMotion ? 0.24 : 1
  }

  update(dt: number, speed: number, yaw: number, lift: number, distance: number, turnLead = false) {
    dt = Math.max(0, Math.min(dt, 0.1))
    const target = wallWeight(distance)
    this.wall = approach(this.wall, target, target > this.wall ? 23 : 10, dt)
    const sprint = speed > WEAPON.sprintSpeed && !lift ? 1 : 0
    this.run = approach(this.run, sprint, sprint ? 7 : 12 - this.load * 5, dt)
    const delta = yaw - this.lastYaw
    this.lastYaw = yaw
    const rate = dt && Number.isFinite(delta) ? Math.atan2(Math.sin(delta), Math.cos(delta)) / dt : 0
    const acceleration = Math.max(-6, Math.min(6, rate)) - this.rate
    this.rate = approach(this.rate, this.rate + acceleration, 12, dt)
    this.roll = approach(this.roll, acceleration, 17, dt)
    const free = this.amount * (1 - lift)
    const sag = this.run * (0.3 + this.load) * free
    const tuck = this.wall * free
    this.pitch = -0.075 * sag - 0.10 * tuck
    this.yaw = 0.16 * tuck
    this.cant = -0.21 * tuck - (turnLead ? 0 : this.roll * 0.014 * this.load * free)
    this.x = -0.012 * tuck
    this.y = -0.008 * sag + 0.015 * tuck
    this.z = 0.035 * tuck
  }
}
