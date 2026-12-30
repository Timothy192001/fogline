// Holding the magazine up to the lens to see how many rounds are left. There is
// no counter on the picture, so this is the only way to know. Metres, seconds
// and radians. No three import, so node can test it.

export const MAG_CHECK = {
  /** Seconds to get the magazine in front of the lens, and to seat it again. */
  out: 0.58,
  back: 0.42,
  /** A shot or a reload cannot wait for that. */
  hurry: 0.13,
  /** Fractions of the way out: palm on the base plate, clear of the well, held still. */
  grip: 0.32,
  clear: 0.68,
  /** How far the magazine slides down the grip before it can turn. */
  travel: 0.118,
  /** The grip stays low and leans aside so the well faces the support hand. */
  gun: { ndcX: 0.16, ndcY: -0.52, depth: 0.95, pitch: 0.2, yaw: -0.12, roll: -0.34 },
  /** Where the top of the magazine is held, as a stance, and how it is turned:
   * its left side to the lens, leaning in from the hand below. */
  show: { ndcX: -0.2, ndcY: -0.12, depth: 1.02, pitch: 0.12, yaw: 1.32, roll: -0.3 },
} as const

export interface MagCheckFrame {
  /** 0..1: the gun leaning into its own stance. */
  stance: number
  /** 0..1: the support hand cupping the base plate. */
  hold: number
  /** Metres the magazine has slid out of the grip. */
  pull: number
  /** 0..1: from just below the well to in front of the lens. */
  show: number
}

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** The same path both ways, so letting go half way never jumps. */
export function magCheckFrame(u: number): MagCheckFrame {
  const { grip, clear, travel } = MAG_CHECK
  return {
    stance: ease(u, 0, 0.5),
    hold: ease(u, 0, grip),
    pull: travel * ease(u, grip, clear),
    show: ease(u, clear - 0.04, 1),
  }
}

export class MagCheck {
  /** 0 with both hands on the gun, 1 with the magazine at the lens. */
  u = 0
  private refused = false

  /** `held` is the wearer asking to look, `busy` a reload in progress. Returns
   * the magazine leaving or meeting its catch on this step, if it did. */
  step(dt: number, held: boolean, fired: boolean, busy: boolean): 'check-out' | 'check-in' | undefined {
    // Shooting ends the look. It takes a fresh press to start another.
    if (!held) this.refused = false
    else if (fired || busy) this.refused = true
    const before = this.u, { grip, out, back, hurry } = MAG_CHECK
    if (held && !this.refused) this.u = Math.min(1, before + dt / out)
    else this.u = Math.max(0, before - dt / (this.refused || busy ? hurry : back))
    if (before <= grip && this.u > grip) return 'check-out'
    if (before > grip && this.u <= grip) return 'check-in'
  }
}

/** How the rounds sit in the magazine: `count` of them against the feed lips,
 * the spring taking up whatever has been fired. Metres below the lips. */
export const STACK = { top: 0.0125, pitch: 0.0079, radius: 0.0036 } as const
export const roundDepths = (count: number) =>
  Array.from({ length: Math.max(0, count) }, (_, i) => STACK.top + STACK.pitch * i)
