// Feet under a turn on the spot. The lens can swing round at once, the boots
// come after it one at a time, and the chest rocks on to whichever is planted.
// Metres, seconds and radians. No three import, so node can test it.
export const PIVOT = {
  swivel: 0.55, // a planted boot turned this far from the chest has to move
  step: 0.24, // seconds in the air
  moving: 0.35, // m/s. Above this the ordinary stride has the feet.
  side: 0.026,
  lift: 0.007,
  roll: 0.021,
  dip: 0.01, // deepest the chest sinks as a boot lands
  nod: 0.011,
  settle: 18, // rad/s, critically damped
} as const

const P = PIVOT
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

export interface Pivot {
  /** Which way each boot points: left, then right. */
  boots: [number, number]
  /** The boot in the air, and for how long. */
  swing: { boot: 0 | 1; age: number } | null
  /** 1 standing, 0 walking. */
  stance: number
  /** The landing's dip, 1 at its deepest after a single landing. */
  sink: number
  sinkRate: number
}

export interface PivotStep {
  /** 0 is the left boot, 1 the right. */
  boot: 0 | 1
  /** Radians the boot came round. */
  turned: number
}

export const startPivot = (yaw: number): Pivot => ({ boots: [yaw, yaw], swing: null, stance: 1, sink: 0, sinkRate: 0 })

/** Returns the boots that came down in this step of time. */
export function advancePivot(o: Pivot, yaw: number, speed: number, dt: number): PivotStep[] {
  const landed: PivotStep[] = []
  if (dt <= 0) return landed
  const walking = speed > P.moving
  o.stance += ((walking ? 0 : 1) - o.stance) * (1 - Math.exp(-14 * dt))

  function settle(seconds: number) {
    const decay = Math.exp(-P.settle * seconds), b = o.sinkRate + P.settle * o.sink
    o.sink = (o.sink + b * seconds) * decay
    o.sinkRate = (o.sinkRate - P.settle * b * seconds) * decay
  }

  let left = dt
  while (left > 0) {
    if (!o.swing) {
      const off = o.boots.map(boot => turn(boot, yaw))
      const worst = Math.max(Math.abs(off[0]), Math.abs(off[1]))
      if (walking || worst <= P.swivel) break
      // Open up with the boot on the side of the turn, then bring the other.
      const lead = off[0] > 0 ? 0 : 1
      o.swing = { boot: Math.abs(off[lead]) > P.swivel ? lead : lead ? 0 : 1, age: 0 }
    }
    const { swing } = o, seconds = Math.min(left, P.step - swing.age)
    settle(seconds)
    swing.age += seconds
    left -= seconds
    if (swing.age < P.step - 1e-9) break
    o.swing = null
    // One taken over by the stride lands as part of it.
    if (!walking) {
      landed.push({ boot: swing.boot, turned: Math.abs(turn(o.boots[swing.boot], yaw)) })
      o.sinkRate += P.settle * Math.E
    }
    o.boots[swing.boot] = yaw
  }
  if (left > 0) settle(left)
  // Walking, the boots point where the wearer does.
  if (walking && !o.swing) o.boots = [yaw, yaw]
  return landed
}

/** Added to the chest camera's own pose. Local X is right, positive roll tips
 * the head left, positive pitch looks up. */
export function pivotPose(o: Pivot, reducedMotion: boolean) {
  const amount = (reducedMotion ? 0.16 : 1) * o.stance
  const air = o.swing ? Math.sin(Math.PI * o.swing.age / P.step) ** 2 : 0
  // Over the boot that is still down: right while the left one moves.
  const over = o.swing?.boot === 0 ? air : -air
  return {
    side: amount * P.side * over,
    up: amount * (P.lift * air - P.dip * o.sink),
    pitch: -amount * P.nod * o.sink,
    roll: -amount * P.roll * over,
  }
}
