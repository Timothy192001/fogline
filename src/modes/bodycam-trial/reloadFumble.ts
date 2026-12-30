// A blow that lands while the wearer is reloading. The fresh magazine catches
// the lip of the well, slips back down, and has to be found its way in again.
// Seconds and fractions of the reload. No three import, so node can test it.
import type { Magazine } from './pistolMotion.ts'
import { RELOAD, TACTICAL, type Pose } from './weaponAnim.ts'

export const FUMBLE = {
  slip: 0.11, // seconds for the magazine to drop away from the well
  hunt: 0.15, // seconds wavering under it before it goes in
  waver: 0.02, // how far it lifts and sinks while hunting, as a fraction
  home: 0.24, // seconds from there to the magazine seating, as the pistol goes back down
} as const

/** The pistol brought up and tipped over to find the well, at full stretch.
 * Metres and radians in the chest camera's frame, turned about the grip. */
const FIND: Pose = { x: 0.035, y: 0.06, z: -0.02, pitch: 0.1, yaw: -0.12, roll: -0.3 }

export interface Fumble {
  /** Seconds since the magazine caught, or -1 before it has. */
  age: number
  /** Where on the reload it caught. */
  from: number
  state: 'steady' | 'shaken' | 'slipping' | 'over'
}

export const steady = (): Fumble => ({ age: -1, from: 0, state: 'steady' })

/** The stretch of the reload with the magazine at the mouth of the well. It
 * catches at `lip` and falls back to `below`, which is still later than every
 * sound the reload has made by then, so none of them is heard twice. */
export function well(empty: boolean) {
  const { align, seat } = empty ? RELOAD : TACTICAL
  return { below: align - 0.045, lip: align + 0.25 * (seat - align), seat }
}

const progress = (w: Magazine) => 1 - w.reloadRemaining / w.reloadTime

/** A blow has landed. It only counts with the magazine still out of the pistol,
 * and only once a reload, so a crowd cannot keep the wearer from ever firing. */
export function shake(f: Fumble, weapon: Magazine): void {
  if (f.state !== 'steady' || !(weapon.reloadRemaining > 0)) return
  if (progress(weapon) < well(weapon.ammo === 0).seat) f.state = 'shaken'
}

/** Call once a frame, after the host has run its reload timer down by `dt`.
 * Returns what the timer should say. `caught` is true on the frame of the slip. */
export function fumble(f: Fumble, weapon: Magazine, dt: number): { remaining: number; caught: boolean } {
  const { reloadRemaining: remaining, reloadTime } = weapon
  const same = { remaining, caught: false }
  if (!(remaining > 0) || f.state === 'steady') return same
  if (f.state === 'over') {
    f.age += dt // the pistol is still on its way back down
    return same
  }
  const { below, lip } = well(weapon.ammo === 0)
  let caught = false
  if (f.state === 'shaken') {
    const u = progress(weapon)
    // A hand still on its way to the pouch carries the fright up with it.
    if (u < lip) return same
    // Wind back to the moment it caught, however long this frame was.
    f.from = Math.max(lip, u - dt / reloadTime)
    f.age = (u - f.from) * reloadTime
    f.state = 'slipping'
    caught = true
  } else f.age += dt

  let u: number
  if (f.age < FUMBLE.slip) {
    const t = f.age / FUMBLE.slip
    u = f.from + (below - f.from) * t * t * (3 - 2 * t)
  } else if (f.age < FUMBLE.slip + FUMBLE.hunt) {
    u = below + FUMBLE.waver * Math.sin(Math.PI * (f.age - FUMBLE.slip) / FUMBLE.hunt) ** 2
  } else {
    // Back on the host's own clock from here.
    u = below + (f.age - FUMBLE.slip - FUMBLE.hunt) / reloadTime
    f.state = 'over'
  }
  return { remaining: (1 - u) * reloadTime, caught }
}

function ease(t: number, a: number, b: number) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** What the fumble does to the pistol and the hands on it, on top of the reload's own
 * pose. The magazine and the well are below the picture in a low hold, so
 * without this a spoiled reload would only look like a slow one. */
export function findWell(age: number, reducedMotion: boolean): Pose {
  const { slip, hunt, home } = FUMBLE
  const amount = (reducedMotion ? 0.35 : 1) * ease(age, 0, slip + 0.04) * (1 - ease(age, slip + hunt, slip + hunt + home))
  // The magazine knocks the grip as it catches.
  const knock = age > 0 && amount > 0 ? (reducedMotion ? 0.02 : 0.07) * Math.exp(-age / 0.05) * Math.sin(38 * age) : 0
  return {
    x: FIND.x * amount, y: FIND.y * amount, z: FIND.z * amount,
    pitch: FIND.pitch * amount + knock, yaw: FIND.yaw * amount, roll: FIND.roll * amount - knock,
  }
}
