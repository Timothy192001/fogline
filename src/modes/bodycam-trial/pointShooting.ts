// The pistol is fired from the chest without its sights, so a bullet goes near
// the middle of the lens and not through it. How near depends on what the wearer
// is doing. Metres, seconds and radians. No three import, so node can test it.
export const POINTING = {
  // One standard deviation, off each axis. 0.01 is a centimetre per metre.
  steady: 0.005, // standing still, one shot at a time
  walk: 0.009, // more at a walk
  sprint: 0.034, // and flat out
  turn: 0.016, // whipping round
  burst: 0.03, // firing before the last shot has settled
  blow: 0.03, // just been hit
  climb: 0.011, // the muzzle is still up from the last shot
  most: 2, // standard deviations. Nothing goes wild.
  walkSpeed: 1.85,
  sprintSpeed: 3.6,
  turnRate: 5, // radians a second that count as whipping round
  heat: 0.7, // what a shot adds towards a full burst
  settle: 0.28, // the hands calm down over about this long
  recover: 0.55, // and after a blow
} as const

const P = POINTING
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** What the hands are still getting over. Each runs from 0 to 1. */
export interface Hands { heat: number; blow: number; turn: number; yaw: number }

export const steadyHands = (yaw: number): Hands => ({ heat: 0, blow: 0, turn: 0, yaw })

/** Settle for one frame, and notice how fast the wearer is turning. */
export function settleHands(h: Hands, yaw: number, dt: number): void {
  if (!(dt > 0)) return
  const swing = Math.abs(Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw))) / dt
  h.yaw = yaw
  h.turn += (clamp01(swing / P.turnRate) - h.turn) * (1 - Math.exp(-18 * dt))
  h.heat *= Math.exp(-dt / P.settle)
  h.blow *= Math.exp(-dt / P.recover)
}

/** One standard deviation of where a shot fired now would go. */
export function pointingError(h: Hands, speed: number): number {
  const walk = clamp01(speed / P.walkSpeed)
  const run = clamp01((speed - P.walkSpeed) / (P.sprintSpeed - P.walkSpeed))
  const feet = P.walk * walk + (P.sprint - P.walk) * run
  // Separate causes, so they add in squares.
  return Math.hypot(P.steady, feet, P.turn * h.turn, P.burst * h.heat, P.blow * h.blow)
}

/** Takes a shot: how far right and up of the middle of the lens it goes. */
export function pointShot(h: Hands, speed: number, random: () => number): { right: number; up: number } {
  const error = pointingError(h, speed)
  // Rayleigh radius (the length of two normal errors), cut off at the far tail.
  const radius = error * Math.min(P.most, Math.sqrt(-2 * Math.log(1 - random())))
  const angle = 2 * Math.PI * random()
  const up = radius * Math.sin(angle) + P.climb * h.heat
  h.heat = Math.min(1, h.heat + P.heat)
  return { right: radius * Math.cos(angle), up }
}
