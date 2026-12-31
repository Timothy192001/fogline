import { footfalls } from './foley.ts'

// The vest trails the wearer's acceleration and pitches forward on braking.
// Work in world space so turning the lens cannot kick a stationary mount.
interface Velocity { x: number; z: number }

const frequency = 18 // rad/s, settles in about a third of a second
const travel = 0.04 // metres, shared between forward and lateral motion

function axis(previous: number) {
  let offset = 0, rate = 0
  return (speed: number, dt: number, decay: number) => {
    if (dt <= 0) return offset
    // Exact critically damped spring under constant acceleration over dt.
    // The torso absorbs part of the change before it reaches the straps.
    const equilibrium = -0.52 * (speed - previous) / (dt * frequency ** 2)
    previous = speed
    const delta = offset - equilibrium
    const b = rate + frequency * delta
    offset = equilibrium + (delta + b * dt) * decay
    rate = (rate - frequency * b * dt) * decay
    return offset
  }
}

export function makeHarness(initial: Velocity) {
  const alongX = axis(initial.x), alongZ = axis(initial.z)
  return (velocity: Velocity, dt: number, yaw: number, reducedMotion: boolean) => {
    const decay = Math.exp(-frequency * dt)
    const dx = alongX(velocity.x, dt, decay), dz = alongZ(velocity.z, dt, decay)
    // Soften the limit on abrupt reversals and collisions with the hall.
    const scale = (reducedMotion ? 0.16 : 1) * travel / Math.hypot(travel, dx, dz)
    const x = dx * scale, z = dz * scale
    const c = Math.cos(yaw), s = Math.sin(yaw)
    // Resolve the lag along the camera's back and right axes. The harness
    // gives a little more sideways than along the line of aim.
    return { x, z, pitch: 0.8 * (x * s + z * c), roll: -1.15 * (x * c - z * s) }
  }
}

const still = { y: 0, pitch: 0, roll: 0 }

/** A planted boot checks the body's descent. The camera keeps travelling
 * down on its straps, rolls toward that foot and rebounds once. */
export function makeHeelStrike(initialStride: number, reducedMotion: boolean) {
  let previous = initialStride, age = Infinity, strength = 0, side = 0
  return (stride: number, dt: number) => {
    if (reducedMotion) return still
    if (dt > 0) {
      const distance = stride - previous
      const foot = distance > 0 ? footfalls(previous, stride).at(-1) : undefined
      previous = stride
      if (foot !== undefined) {
        // Catch the first dip even on a long frame. Capture the pace here
        // so braking after contact doesn't cut the rebound short.
        age = Math.min(dt, 0.033)
        strength = Math.min(1, distance / dt / 3.6)
        side = foot === 0 ? -1 : 1
      } else age += dt
    }

    // Settle before the next boot, even at a sprint (250 ms apart).
    const t = age / 0.18
    if (t >= 1) return still
    const dip = strength * 1.65 * (1 - t) ** 2 * Math.sin(2 * Math.PI * t)
    return { y: -0.012 * dip, pitch: -0.011 * dip, roll: side * 0.008 * dip }
  }
}
