// The wearer's breathing. The camera is strapped to their ribs, so it is never
// quite still. Metres, seconds and radians. No three import, so node can test it.
export const BREATH = {
  restRate: 0.23, // breaths a second: 14 a minute at rest, 44 when winded
  windedRate: 0.73,
  inhale: 0.4, // fraction of a breath
  tire: 5, // time constants for getting winded and getting over it
  recover: 11,
  shot: 0.07, // each shot fired tightens the chest a little
  expel: 0.28, // a blow forces out the air left in the chest
  catch: 0.48, // seconds from impact to the next intake
  reset: 1.4, // let that intake finish even under repeated blows
  nerves: 0.6, // as far as shooting alone can take it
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
  hit?: { age: number; air: number }
}

export const startBreath = (): Breath => ({ time: 0, phase: 0, effort: 0, ribs: 1, stance: 1, arms: 0 })

/** How full the lungs are, 0 to 1. The air goes out faster than it came in.
 * At rest there is a pause before the next breath, winded there is none. */
export function lungs({ phase, effort, hit }: Pick<Breath, 'phase' | 'effort' | 'hit'>): number {
  if (hit && hit.age < B.catch) return hit.air * (1 - smooth(hit.age / B.expel))
  if (phase < B.inhale) return smooth(phase / B.inhale)
  const length = (1 - B.inhale) * (0.68 + 0.32 * effort)
  return 1 - smooth(Math.min(1, (phase - B.inhale) / length) ** 0.75)
}

export function startle(o: Breath) {
  o.effort = Math.max(o.effort, Math.min(B.nerves, o.effort + B.shot))
}

export interface Gasp {
  way: 'in' | 'out'
  effort: number
  /** How long this half of the breath will last. */
  seconds: number
  forced?: boolean
}

/** Start at the current rib height, even halfway through breathing in. */
export function knockWindOut(o: Breath): Gasp | null {
  if (o.hit) return null
  const air = lungs(o)
  o.hit = { age: 0, air }
  return { way: 'out', effort: 0.45 + 0.55 * air, seconds: B.expel, forced: true }
}

/** Returns the half-breath that begins in this step, if one does. */
export function breathe(o: Breath, speed: number, dt: number): Gasp | null {
  if (dt <= 0) return null
  o.time += dt
  // A walk costs a little. Only a run leaves the wearer panting.
  const want = 0.2 * smooth(speed / 1.85) + 0.8 * smooth((speed - 2) / 1.5)
  o.effort += (want - o.effort) * (1 - Math.exp(-dt / (want > o.effort ? B.tire : B.recover)))
  const settle = 1 - Math.exp(-4 * dt)
  o.ribs += (1 - 0.5 * smooth(speed / 3) - o.ribs) * settle
  o.stance += (1 - smooth(speed) - o.stance) * settle

  let elapsed = dt
  if (o.hit) {
    const before = o.hit.age
    o.hit.age += dt
    if (o.hit.age < B.catch) elapsed = 0
    else if (before < B.catch) {
      // Resume at empty lungs. Carry the remainder of a slow frame into
      // the new inhale without cutting a runner's effort.
      o.phase = 1
      elapsed = o.hit.age - B.catch
      o.effort = Math.max(o.effort, B.nerves)
    }
    if (o.hit.age >= B.reset) o.hit = undefined
  }
  const rate = B.restRate + (B.windedRate - B.restRate) * o.effort
  const from = o.phase, to = from + rate * elapsed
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
