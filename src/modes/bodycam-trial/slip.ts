import type { Arm, Way } from './charge.ts'
import type { Walker } from './stumble.ts'

// A running zombie losing its footing on wet tile. Metres, seconds, radians.
// No three import, so node can test it.
export const SLIP = {
  chance: 0.35, // of losing it, once for each puddle it runs into
  water: 0.6, // how deep into the puddle the foot has to land
  speed: 2.3, // no shamble slips
  room: 2, // not this close to the player, who would only see it miss a swipe
  rest: 3.5, // seconds from one slip to the next
  recover: 1, // seconds from the foot going to running again
  crawl: 0.9, // speed left at the bottom of it
} as const

export interface Slip {
  /** Seconds since the foot went. */
  age: number
  /** How much of the pose is on. A bullet, a swipe or a body underfoot lets go of it. */
  hold: number
  /** The leg that shoots out in front, 1 for left. */
  leg: 1 | -1
  /** Its luck with this puddle has been decided. */
  tried: boolean
  seed: number
  x: number
  z: number
}

export const makeSlip = (): Slip => ({ age: Infinity, hold: 0, leg: 1, tried: false, seed: 0, x: 0, z: 0 })

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export interface Footing {
  /** A slip starts in a run, but the run may be called off halfway through it. */
  running: boolean
  /** Shot, swiping or tripping, which the body shows instead. */
  busy: boolean
  /** 0 to 1 under the leading foot, which is `leg`. */
  water: number
  leg: 1 | -1
  /** Metres to the player. */
  distance: number
}

/** Call after the walker has moved. Takes speed off it while it is down on one
 * leg. Returns true on the step its foot goes. */
export function slip(s: Slip, o: Walker, { running, busy, water, leg, distance }: Footing, dt: number): boolean {
  if (dt <= 0) return false
  // Stood up again somewhere else.
  if (Math.hypot(o.x - s.x, o.z - s.z) > 0.6) Object.assign(s, makeSlip())
  s.x = o.x
  s.z = o.z
  s.age += dt
  if (water < 0.1) s.tried = false

  let went = false
  if (!s.tried && running && !busy && water > SLIP.water && o.speed > SLIP.speed && distance > SLIP.room && s.age > SLIP.rest) {
    s.tried = true
    if (o.random() < SLIP.chance) {
      went = true
      s.age = 0
      s.hold = 1
      s.leg = leg
      s.seed = 20 * o.random()
    }
  }
  if (s.age >= SLIP.recover) s.hold = 0
  else if (busy) s.hold *= Math.exp(-12 * dt)
  // It slides on before the run goes out of it, then has to start again.
  if (!busy && s.age < 0.66) {
    o.speed = Math.min(o.speed, SLIP.crawl + 3.2 * (1 - ease(s.age, 0.06, 0.42)))
  }
  return went
}

export interface SlipPose {
  /** How far the legs are out of the run and into the split. */
  legs: number
  /** How far the arms are out of the charge. */
  arms: number
  /** The back, positive forward, and leaning over the leg still under it. */
  pitch: number
  roll: number
  /** Hips swinging round after the foot. */
  yaw: number
  /** Directions for the leg that slides, the one it drops onto, and each arm
   * by the same sides. Away from the body, up, and forward. */
  out: Arm
  under: Arm
  near: Arm
  far: Arm
}

function unit([x, y, z]: Way): Way {
  const d = Math.hypot(x, y, z)
  return [x / d, y / d, z / d]
}

/** Foot out, back thrown behind it, arms up to save it. Then it pitches over
 * its own knee and claws its way back into the run. */
export function slipPose({ age, hold, seed }: Slip): SlipPose {
  const gone = hold * (age < SLIP.recover ? 1 : 0)
  const legs = gone * ease(age, 0, 0.17) * (1 - ease(age, 0.5, 0.96))
  const arms = gone * ease(age, 0, 0.13) * (1 - ease(age, 0.55, SLIP.recover))
  const back = ease(age, 0, 0.16) * (1 - ease(age, 0.24, 0.48))
  const over = ease(age, 0.28, 0.54) * (1 - ease(age, 0.6, SLIP.recover))
  // The arms wheel, never together, and come down in front as it pitches over.
  const wheel = 9.5 * Math.min(age, SLIP.recover) + seed
  const arm = (phase: number, high: number): Arm => ({
    upper: unit([0.85, high * (1 - 1.5 * over) + 0.3 * Math.sin(wheel + phase), 0.35 * Math.cos(wheel + phase) + 0.8 * over]),
    fore: unit([0.6 - 0.4 * over, high + 0.25 - 1.1 * over + 0.4 * Math.sin(wheel + phase - 0.9), 0.3 + 0.5 * Math.cos(wheel + phase - 0.9) + 0.6 * over]),
  })
  const slide = ease(age, 0, 0.3)
  return {
    legs, arms,
    pitch: gone * (0.6 * over - 0.42 * back),
    roll: gone * 0.3 * ease(age, 0, 0.2) * (1 - ease(age, 0.5, 0.95)),
    yaw: gone * 0.38 * ease(age, 0.02, 0.26) * (1 - ease(age, 0.5, 0.95)),
    out: { upper: unit([0.14 + 0.16 * slide, -0.78 + 0.12 * slide, 0.62 + 0.24 * slide]), fore: unit([0.12 + 0.16 * slide, -0.78 + 0.1 * slide, 0.55 + 0.25 * slide]) },
    under: { upper: unit([0.3, -0.6, 0.74]), fore: unit([0.02, -0.62, -0.78]) },
    near: arm(0, 0.35),
    far: arm(2.1, 0.6),
  }
}
