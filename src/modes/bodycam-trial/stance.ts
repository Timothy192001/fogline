// Going down on the haunches and up again. The chest carries the lens and the
// flashlight, so both drop with it. Metres, seconds and radians. No three
// import, so node can test it.
import { makeHarness } from './harness.ts'

export const CROUCH = {
  drop: 0.44, // from 1.46 m standing to 1.02 m
  down: 0.21, // seconds to get there
  up: 0.28,
  // Metres a second. Backing off on bent knees is the slowest.
  forward: 1.05,
  side: 0.9,
  back: 0.75,
  // How far the torso folds over the knees halfway down or up.
  lean: 0.1,
} as const

const ease = (t: number) => t * t * (3 - 2 * t)

export function makeStance(standing: number) {
  let bent = 0 // share of the way down, before easing
  return {
    /** Lens height after this step. Changing your mind halfway sets off from there. */
    step(crouch: boolean, dt: number): number {
      bent = crouch ? Math.min(1, bent + dt / CROUCH.down) : Math.max(0, bent - dt / CROUCH.up)
      return standing - CROUCH.drop * ease(bent)
    },
    /** The most speed bent legs allow along local (x, z), where -z is forward. */
    limit(standingLimit: number, x: number, z: number): number {
      const far = Math.hypot(x, z)
      if (!bent || !far) return standingLimit
      // An ellipse on each side, so steering round never steps the speed.
      const low = 1 / Math.hypot(x / far / CROUCH.side, z / far / (z < 0 ? CROUCH.forward : CROUCH.back))
      return standingLimit + (Math.min(low, standingLimit) - standingLimit) * ease(bent)
    },
  }
}

/** What the drop does to a camera on the chest. It follows only the height, so
 * anything may lower the wearer. The mount trails the body off the mark and
 * sinks into its straps on arrival, and the torso folds forward in between. */
export function makeDip(height: number) {
  const mount = makeHarness({ x: 0, z: 0 })
  const fastest = 1.5 * CROUCH.drop / CROUCH.down
  return (next: number, dt: number, reducedMotion: boolean) => {
    const rate = dt > 0 ? (next - height) / dt : 0
    height = next
    const pace = Math.min(1, Math.abs(rate) / fastest)
    // The harness spring works along any one axis. Lend it the vertical.
    const up = mount({ x: rate, z: 0 }, dt, 0, reducedMotion).x
    return { up, pitch: -(reducedMotion ? 0.16 : 1) * CROUCH.lean * pace * pace }
  }
}
