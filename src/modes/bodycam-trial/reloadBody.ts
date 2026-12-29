// What a reload does to a camera strapped to the chest. The support arm goes
// down for a magazine and takes the shoulder with it, the forearms knock the
// housing as they work in front of it, and the magazine is slapped home.
// Metres, seconds and radians. No three import, so node can test it.
import type { Magazine } from './pistolMotion.ts'
import { RELOAD, TACTICAL } from './weaponAnim.ts'

export interface BodyPose {
  /** Metres, in the wearer's own right, up and forward. */
  side: number
  up: number
  forward: number
  /** Added to the chest camera's angles. Positive looks up, left, and leans left. */
  pitch: number
  yaw: number
  roll: number
}

const REST: Readonly<BodyPose> = { side: 0, up: 0, forward: 0, pitch: 0, yaw: 0, roll: 0 }

// The fallback pistol shares the tactical magazine exchange, even when
// empty. The viewmodel seats earlier to leave time for the overhand rack.
export const BEAT = { catch: TACTICAL.release, seat: TACTICAL.seat, slide: 0.77 } as const
const DRY = { catch: RELOAD.release, seat: RELOAD.seat, slide: RELOAD.rack } as const

export function reloadBeats(empty: boolean, viewmodel: boolean) {
  return empty && viewmodel ? DRY : BEAT
}

function ease(t: number, a: number, b: number) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** A knock that starts from nothing, peaks (at 0.84) in about 36 ms, and
 * swings back once as the harness takes it up. */
function knock(age: number) {
  return age <= 0 ? 0 : 1.7 * Math.exp(-age / 0.062) * Math.sin(30 * age)
}

/** Sampled from the weapon's own clock, so a skipped frame cannot leave the
 * camera off centre. Zero, with no slope, at both ends of the reload. */
export function reloadBody(weapon: Magazine, reducedMotion: boolean, viewmodel = true): BodyPose {
  if (!(weapon.reloadRemaining > 0)) return { ...REST }
  const t = 1 - weapon.reloadRemaining / weapon.reloadTime
  const since = (beat: number) => (t - beat) * weapon.reloadTime
  const settle = 1 - ease(t, 0.84, 1)

  // Down to the belt for the fresh magazine, then back up behind it.
  const stoop = ease(t, 0, 0.3) - ease(t, 0.42, 0.74)
  // Both hands stay in close to the chest until the gun goes out again.
  const tuck = ease(t, 0.02, 0.26) - ease(t, 0.76, 1)
  // The sleeve drags over the housing on the way down and on the way up.
  const brush = ease(t, 0.08, 0.16) * (1 - ease(t, 0.26, 0.36)) + ease(t, 0.46, 0.54) * (1 - ease(t, 0.62, 0.7))
  const time = t * weapon.reloadTime
  const scrape = brush * Math.sin(71 * time) * Math.sin(23 * time + 0.8)

  const beats = reloadBeats(weapon.ammo === 0, viewmodel)
  const release = knock(since(beats.catch))
  const seat = knock(since(beats.seat)) * settle
  const slide = weapon.ammo === 0 ? knock(since(beats.slide)) * settle : 0

  const amount = reducedMotion ? 0.16 : 1
  return {
    side: amount * (-0.022 * stoop + 0.004 * scrape),
    up: amount * (-0.03 * stoop - 0.008 * tuck + 0.011 * seat),
    forward: amount * (0.012 * stoop - 0.007 * slide),
    pitch: amount * (-0.062 * stoop - 0.022 * tuck + 0.009 * scrape - 0.006 * release + 0.03 * seat + 0.012 * slide),
    yaw: amount * (0.05 * stoop + 0.007 * scrape - 0.012 * slide),
    roll: amount * (0.062 * stoop + 0.014 * tuck + 0.011 * scrape + 0.01 * release - 0.021 * seat + 0.024 * slide),
  }
}
