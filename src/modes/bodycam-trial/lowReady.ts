// Where the pistol goes when there is nothing to point it at. The forearms
// fold down at the elbows, so the muzzle covers the floor and the hall opens
// up, then come back up as a zombie comes into view. Metres, seconds, radians.
// No three import, so node can test it.
import { WEAPON, approach, smooth } from './weaponAnim.ts'

export const LOW_READY = {
  /** How far the forearms swing down, and a little across the body. */
  drop: 0.42,
  across: 0.12,
  /** Between the elbows, in chest camera space. See VIEWMODEL in weapon.ts. */
  elbows: [0, -0.25, 0],
  /** Seconds a zombie is in view before the wearer reacts. */
  notice: 0.16,
  raise: 0.24,
  /** Seconds the pistol stays up with nothing left to cover. */
  linger: 2.4,
  lower: 0.8,
  /** Most of the drop left on the frame a shot goes off. */
  shot: 0.16,
  /** Seen inside this distance and cosine off the middle of the picture. */
  range: 11,
  view: 0.62,
  /** Near enough to hear or feel, wherever the wearer is looking. */
  beside: 1.5,
} as const

const C = LOW_READY

interface Spot { x: number; z: number }

/** (fx, fz) is the unit way along the floor that the camera faces. */
export function threatened(wearer: Spot & { fx: number; fz: number }, zombies: Iterable<Spot>): boolean {
  for (const { x, z } of zombies) {
    const dx = x - wearer.x, dz = z - wearer.z, distance = Math.hypot(dx, dz)
    if (distance < C.beside) return true
    if (distance < C.range && dx * wearer.fx + dz * wearer.fz > C.view * distance) return true
  }
  return false
}

export interface Carry {
  /** 0 is up, 1 is low ready. Runs at a steady rate. See `lowered`. */
  low: number
  /** Seconds of threat, then seconds of quiet. */
  seen: number
  quiet: number
  /** The weapon's own running carry, which takes over from this one. */
  run: number
}

/** The recording opens with the hands already down. */
export const makeCarry = (): Carry => ({ low: 1, seen: 0, quiet: C.linger, run: 0 })

export interface Moment {
  threat: boolean
  /** Shooting, reloading or holding the arms out: up at once. */
  busy: boolean
  fired: boolean
  speed: number
}

export function advanceCarry(c: Carry, { threat, busy, fired, speed }: Moment, dt: number) {
  c.seen = threat ? c.seen + dt : 0
  if (busy || fired || c.seen >= C.notice) c.quiet = 0
  else if (!threat) c.quiet += dt
  const up = c.quiet < C.linger
  c.low = Math.min(1, Math.max(0, c.low + (up ? -dt / C.raise : dt / C.lower)))
  // The bullet follows the middle of the lens. So must the muzzle.
  if (fired) c.low = Math.min(c.low, C.shot)
  // Keep step with WeaponAnimator, or the hands would dip twice.
  const running = speed > WEAPON.sprintSpeed && !busy
  c.run = approach(c.run, running ? 1 : 0, running ? WEAPON.lowerIn : WEAPON.lowerOut, dt)
}

/** How far down to draw the arms, 0 to 1. */
export const lowered = (c: Carry) => smooth(0, 1, c.low) * (1 - smooth(0, 1, c.run))
