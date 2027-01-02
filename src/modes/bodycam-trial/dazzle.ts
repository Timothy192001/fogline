// When a zombie throws an arm up against a flashlight in its face, and for how
// long. Metres, seconds, radians. No three import, so node can test it.
export const DAZZLE = {
  range: 7.5, // further off than this the beam is only a light down the hall
  near: 1.7, // closer than this it wants its hands for the player
  run: 1.5, // and faster than this, for the charge (m/s)
  cone: 0.27, // off the centre of the beam by this much is only spill
  facing: 0.35, // cosine: how squarely it must look into the lamp
  react: 0.16, // light on the face before it registers
  hold: [0.8, 1.9], // the arm stays up, while the light does
  linger: 3.5, // the arm comes down this much sooner once the light has gone
  rest: [2.6, 6], // before it can be startled again
  rise: 15, // per second, towards and away from the pose
  lower: 5.5,
  drop: 13, // the arm is needed elsewhere, or dead
} as const

interface Point { x: number; y: number; z: number }
export interface Lamp { at: Point; /** Unit vector down the beam. */ way: Point; on: boolean }

/** Is this face in the bright middle of the beam, and turned towards it?
 * (fx, fz) is the way the body faces along the floor. */
export function dazzled(face: Point, fx: number, fz: number, { at, way, on }: Lamp): boolean {
  if (!on) return false
  const x = face.x - at.x, y = face.y - at.y, z = face.z - at.z
  const distance = Math.hypot(x, y, z), flat = Math.hypot(x, z)
  if (distance > DAZZLE.range || flat < 1e-4) return false
  return x * way.x + y * way.y + z * way.z > distance * Math.cos(DAZZLE.cone) && -(x * fx + z * fz) > flat * DAZZLE.facing
}

export interface Shield {
  /** How far the arm is up, 0 to 1. */
  weight: number
  up: boolean
  /** 1 for its right arm. */
  arm: 1 | -1
  /** Seconds of light on the face, and left of holding or of resting. */
  lit: number
  left: number
  /** Runs while the arm is up, for its tremor. */
  time: number
}

export const lowered = (): Shield => ({ weight: 0, up: false, arm: 1, lit: 0, left: 0, time: 0 })

const between = ([low, high]: readonly [number, number], random: () => number) => low + (high - low) * random()

/** `free` while neither charging, clawing nor dead. */
export function advanceShield(s: Shield, lit: boolean, free: boolean, dt: number, random: () => number): void {
  if (dt <= 0) return
  s.time += dt
  if (s.up) {
    s.left -= lit ? dt : dt * DAZZLE.linger
    if (!free || s.left <= 0) {
      s.up = false
      s.lit = 0
      s.left = between(DAZZLE.rest, random)
    }
  } else {
    s.left = Math.max(0, s.left - dt)
    s.lit = lit && free ? s.lit + dt : 0
    if (s.lit >= DAZZLE.react && !s.left) {
      s.up = true
      s.left = between(DAZZLE.hold, random)
      // Change arms only once the last one is out of the way.
      if (s.weight < 0.05) s.arm = random() < 0.5 ? -1 : 1
    }
  }
  const rate = s.up ? DAZZLE.rise : free ? DAZZLE.lower : DAZZLE.drop
  s.weight += ((s.up ? 1 : 0) - s.weight) * (1 - Math.exp(-rate * dt))
  if (!s.up && s.weight < 0.004) s.weight = 0
}

/** Where the arm goes. `lamp` is along the line from the eyes to the light,
 * `out` to the arm's own side and `up` above the eyes, in metres. It never
 * quite holds still. */
export function shieldPose({ time, arm }: Shield) {
  const shake = 0.6 * Math.sin(9.1 * time + arm) + 0.4 * Math.sin(15.7 * time)
  return {
    hand: { lamp: 0.2, out: -0.035 + 0.012 * shake, up: -0.025 + 0.016 * Math.sin(6.3 * time + 2) },
    /** Radians the head and shoulders turn away from the light, and duck. */
    turn: 0.3 + 0.05 * shake,
    duck: 0.16,
  }
}
