// The Stalker (plan Step 53): plain rules, tested. A fast, low, skinny special. It circles out in the fog, then
// rushes in, growls, and pounces; aimed at, it dodges sideways. A pounce pins you: mash fire or melee to throw it off
// (or a squad man shoots it); pinned too long and you go down.

/** Tim: Stalker numbers. Metres, seconds, degrees. */
export const STALKER = {
  /** It circles this far from the player [near, far] for this long [min, max] before it rushes in. */
  circle: [16, 26] as [number, number], circleTime: [3, 7] as [number, number],
  /** Growls this far out on the rush (the warning), pounces from this far. */
  growlAt: 11, pounceAt: 5.5,
  /** The leap: seconds in the air and how high. */
  leap: 0.55, leapHeight: 1.1,
  /** Aimed at within `cone` degrees: it jinks sideways at `speed` m/s for `time` s, then can't again for `cool` s. */
  dodge: { cone: 6, speed: 5, time: 0.35, cool: 1.4 },
  /** Pinned: health a second it takes, presses (fire / melee) to throw it off, seconds until you go down, and how
   *  long it lies stunned once thrown. */
  pin: { dps: 9, mash: 6, downAfter: 4.5, thrown: 2 },
  /** How low it runs: the body tipped forward (radians) and hunched. */
  lean: 0.38,
}

/** Is someone at (px, pz) looking along (dx, dz) (unit) aiming at (zx, zz)? Within `cone` degrees. */
export function aimedAt(px: number, pz: number, dx: number, dz: number, zx: number, zz: number, cone = STALKER.dodge.cone): boolean {
  const ox = zx - px, oz = zz - pz, d = Math.hypot(ox, oz)
  if (d < 0.5) return false
  const cos = (ox * dx + oz * dz) / d
  return cos > Math.cos((cone * Math.PI) / 180)
}

/** How a pin stands after `t` s and `presses` presses: still held, thrown off, or you're down. */
export function pinOutcome(t: number, presses: number): 'held' | 'free' | 'down' {
  if (presses >= STALKER.pin.mash) return 'free'
  if (t >= STALKER.pin.downAfter) return 'down'
  return 'held'
}

/** Where the leap is (`u` 0..1 of it) from (ax, ay, az) to (bx, by, bz): a low arc. */
export function leapAt(u: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, h = STALKER.leapHeight): [number, number, number] {
  const k = Math.min(1, Math.max(0, u))
  return [ax + (bx - ax) * k, ay + (by - ay) * k + Math.sin(k * Math.PI) * h, az + (bz - az) * k]
}

/** Seconds of circling for a 0..1 roll. */
export function circleFor(roll: number): number {
  const [a, b] = STALKER.circleTime
  return a + (b - a) * roll
}
