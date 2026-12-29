import { FOLEY } from './foley.ts'
import { ZOMBIE } from './zombieBrain.ts'

// The wearer's breathing. The camera is strapped to their ribs, so it is never
// quite still. Metres, seconds and radians. No three import, so node can test it.
export const BREATH = {
  restRate: 0.23, // breaths a second: 14 a minute at rest, 44 when winded
  windedRate: 0.73,
  inhale: 0.4, // fraction of a breath
  tire: 5, // time constants for getting winded and getting over it
  recover: 11,
  shot: 0.07, // each shot fired tightens the chest a little
  nerves: 0.6, // upper limit for gunfire and a sudden charge
} as const

const B = BREATH
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

export interface Breath {
  time: number
  /** 0 to 1 through one breath, starting with empty lungs. */
  phase: number
  /** 0 at rest, 1 winded. */
  effort: number
  /** The share of the movement left while the legs are busy, and while standing. */
  ribs: number
  stance: number
  /** Lungs as the arms feel them, a moment behind the chest. */
  arms: number
}

export const startBreath = (): Breath => ({ time: 0, phase: 0, effort: 0, ribs: 1, stance: 1, arms: 0 })

/** How full the lungs are, 0 to 1. The air goes out faster than it came in.
 * At rest there is a pause before the next breath, winded there is none. */
export function lungs({ phase, effort }: Pick<Breath, 'phase' | 'effort'>): number {
  if (phase < B.inhale) return smooth(phase / B.inhale)
  const length = (1 - B.inhale) * (0.68 + 0.32 * effort)
  return 1 - smooth(Math.min(1, (phase - B.inhale) / length) ** 0.75)
}

export function startle(o: Breath) {
  o.effort = Math.max(o.effort, Math.min(B.nerves, o.effort + B.shot))
}

interface Point { x: number; y: number; z: number }
interface Contact {
  alive: boolean
  readonly sprintSpeed?: number
  root: { visible: boolean; position: Point; rotation: { y: number } }
}

/** A runner bearing down on the lens. Use its own motion so sprinting
 * toward a shambler or backing away from a charge cannot fool the wearer. */
export function facingCharge(eye: Point, forward: Point, zombies: readonly Contact[]): boolean {
  for (const { alive, root, sprintSpeed = 0 } of zombies) {
    if (!alive || !root.visible || sprintSpeed <= FOLEY.sprintAt) continue
    const x = root.position.x - eye.x, z = root.position.z - eye.z
    const range = Math.hypot(x, z)
    if (range > ZOMBIE.charge || range === 0) continue
    const heading = root.rotation.y
    const closing = -sprintSpeed * (Math.sin(heading) * x + Math.cos(heading) * z) / range
    if (closing <= FOLEY.sprintAt) continue
    // Aim at the hunched chest, including when the camera is tipped up or down.
    const y = root.position.y + 1.25 - eye.y
    if (x * forward.x + y * forward.y + z * forward.z > 0.88 * Math.hypot(range, y)) return true
  }
  return false
}

export interface Gasp {
  way: 'in' | 'out'
  effort: number
  /** How long this half of the breath will last. */
  seconds: number
}

/** Returns the half-breath that begins in this step, if one does. */
export function breathe(o: Breath, speed: number, dt: number, rush = false): Gasp | null {
  if (dt <= 0) return null
  o.time += dt
  // A walk costs a little. Only a run leaves the wearer panting.
  const want = 0.2 * smooth(speed / 1.85) + 0.8 * smooth((speed - 2) / 1.5)
  o.effort += (want - o.effort) * (1 - Math.exp(-dt / (want > o.effort ? B.tire : B.recover)))
  // A charge lasts less than a second. Quicken the current breath without
  // restarting it or layering extra gasps when several runners arrive.
  if (rush && o.effort < B.nerves) o.effort += (B.nerves - o.effort) * (1 - Math.exp(-dt / 0.4))
  const settle = 1 - Math.exp(-4 * dt)
  o.ribs += (1 - 0.5 * smooth(speed / 3) - o.ribs) * settle
  o.stance += (1 - smooth(speed) - o.stance) * settle

  const rate = B.restRate + (B.windedRate - B.restRate) * o.effort
  const from = o.phase, to = from + rate * dt
  o.phase = to % 1
  o.arms += (lungs(o) - o.arms) * (1 - Math.exp(-7 * dt))
  if (to >= 1) return { way: 'in', effort: o.effort, seconds: B.inhale / rate }
  if (from < B.inhale && to >= B.inhale) return { way: 'out', effort: o.effort, seconds: (1 - B.inhale) / rate }
  return null
}

/** Added to the chest camera's own pose. Local X is right. Filling the chest
 * lifts the camera and tips it back, and feet planted still let it wander. */
export function breathPose(o: Breath, reducedMotion: boolean) {
  const amount = reducedMotion ? 0.16 : 1
  const depth = amount * (0.35 + 0.65 * o.effort) * o.ribs
  const chest = depth * lungs(o), drift = amount * o.stance, t = o.time
  return {
    side: drift * (0.006 * Math.sin(0.61 * t) + 0.0025 * Math.sin(1.43 * t)),
    up: 0.011 * chest,
    forward: 0.005 * chest,
    pitch: 0.016 * chest + drift * 0.0022 * Math.sin(0.83 * t),
    yaw: drift * (0.004 * Math.sin(0.47 * t) + 0.0015 * Math.sin(1.21 * t)),
    roll: 0.003 * chest - drift * 0.0045 * Math.sin(0.61 * t),
    /** The pistol hangs from the shoulders, so it sinks in the picture as the
     * camera tips back. In the pistol's own reduced scale. */
    pistol: -0.0021 * depth * o.arms,
  }
}
