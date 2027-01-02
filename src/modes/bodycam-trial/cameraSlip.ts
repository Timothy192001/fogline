// The camera is only clipped to the vest. A hand across it turns it on the
// clip, and it stays crooked until the wearer has a moment to straighten it.
// Metres, seconds and radians. No three import, so node can test it.
export const SLIP = {
  blow: 0.1, // how far one square hit turns it
  spread: 0.5, // give or take, as a share of that
  back: 0.35, // a hit the other way only drags it back by this share
  front: 0.2, // hits from further round than this never touch the lens
  most: 0.17,
  fall: 0.2, // knocked this far round by the floor
  frequency: 34, // it rattles on the clip as it stops
  damping: 0.42,
  notice: 0.05, // anything less is left alone
  wait: 2.2, // seconds with nothing to do before the wearer sees to it
  clear: 2.8, // with nothing alive nearer than this
  steady: 2.4, // and moving no faster than this
  fix: 1.3, // hand off the pistol, camera turned, hand back
  drop: 0.18, // the hand leaves this fast if something comes up
  left: 0.016, // nobody gets it perfectly level by feel
} as const

/** Where the glove goes, in camera space: beside the lens, fingers round the
 * front of the housing and the thumb on top. The middle of the lens stays clear. */
export const HAND = {
  at: [-0.12, -0.075, -0.055],
  turn: [0.6, -1, 2],
  /** It comes up in front of the chest, not in a straight line. */
  out: 0.03,
} as const

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

export interface Slip {
  /** Where the clip has let it turn to, and where the lens is as it rattles. */
  rest: number
  roll: number
  rate: number
  /** Seconds with the hands free. */
  quiet: number
  /** Seconds into straightening it, or null. */
  fixing: number | null
  from: number
  to: number
  /** The support hand, 0 on the pistol and 1 on the camera. */
  reach: number
}

export const makeSlip = (): Slip =>
  ({ rest: 0, roll: 0, rate: 0, quiet: 0, fixing: null, from: 0, to: 0, reach: 0 })

/** A hand across the lens. `way` is the roll it drags the camera towards, and
 * its size how square the hit was. `chance` is 0 to 1. */
export function knock(s: Slip, way: number, chance: number) {
  if (Math.abs(way) <= SLIP.front) return
  // Zombies swipe left then right. Once the clip has given one way it keeps
  // going that way, or each hit would undo the last.
  const give = Math.abs(s.rest) > SLIP.notice && s.rest * way < 0 ? SLIP.back : 1
  const turn = clamp(way, -1, 1) * SLIP.blow * give * (1 + SLIP.spread * (chance - 0.5))
  s.rest = clamp(s.rest + turn, -SLIP.most, SLIP.most)
  s.quiet = 0
  s.fixing = null
}

/** The wearer lands on the camera. */
export function land(s: Slip) {
  s.rest = (s.rest < 0 ? -1 : 1) * SLIP.fall
  s.quiet = 0
  s.fixing = null
}

/** `free` is false while the wearer has anything better to do. */
export function advanceSlip(s: Slip, free: boolean, chance: number, dt: number) {
  if (dt <= 0) return
  if (!free) {
    s.quiet = 0
    s.fixing = null
  } else if (s.fixing !== null) {
    s.fixing += dt
  } else {
    s.quiet += dt
    if (s.quiet >= SLIP.wait && Math.abs(s.rest) > SLIP.notice) {
      s.fixing = 0
      s.from = s.rest
      s.to = SLIP.left * (2 * chance - 1)
    }
  }

  if (s.fixing === null) s.reach = Math.max(0, s.reach - dt / SLIP.drop)
  else {
    const t = s.fixing / SLIP.fix
    s.reach = ease(t, 0, 0.36) * (1 - ease(t, 0.7, 1))
    // Turned a little too far, then nudged back.
    s.rest = s.from + (s.to - s.from) * (1.14 * ease(t, 0.4, 0.56) - 0.14 * ease(t, 0.59, 0.68))
    if (t >= 1) {
      s.fixing = null
      s.quiet = 0
    }
  }

  // Exact step of an underdamped spring, so it rattles alike at any frame rate.
  const { frequency: w, damping: z } = SLIP
  const swing = w * Math.sqrt(1 - z * z), decay = Math.exp(-z * w * dt)
  const sin = Math.sin(swing * dt) / swing, cos = Math.cos(swing * dt)
  const x = s.roll - s.rest, v = s.rate
  s.roll = s.rest + decay * (x * cos + (v + z * w * x) * sin)
  s.rate = decay * (v * cos - (z * w * v + w * w * x) * sin)
}

/** The housing shifts under the fingers while they have hold of it. */
export function fumble(s: Slip): number {
  if (s.fixing === null) return 0
  const t = s.fixing / SLIP.fix
  return ease(t, 0.32, 0.4) * (1 - ease(t, 0.6, 0.74)) * Math.sin(41 * s.fixing) * Math.sin(13 * s.fixing + 0.7)
}
