// Fear in the wearer's hands. Metres, seconds and radians. No three import, so
// node can test it.
export const TREMOR = {
  // Fear comes on in a moment and takes far longer to leave, so the hands
  // still shake over the body once the fight is won.
  rise: 0.45,
  fall: 8,
  blow: 0.5, // how much of the remaining calm one swipe takes
  near: 1.1, // as frightening as distance gets
  far: 5,
  charge: 8.5, // a runner is alarming from further off
  // Both arms about the lens, then the wrists about the grip.
  arms: 0.0042,
  wrists: 0.021,
  // Squeezing off a shot locks the wrists until this long after it.
  lock: 0.3,
  unlock: 1.1,
  steady: 0.35, // share of the shake left while locked
  reload: 1.35, // two hands apart are worse than two together
} as const

const T = TREMOR
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export interface Threat {
  distance: number
  /** Cosine of the angle off the way the wearer faces. */
  facing: number
  /** Metres a second toward the wearer, from the zombie's own feet alone. */
  approach: number
}

/** 0 to 1. Only what the wearer could know of: in front, or close enough to feel. */
export function alarm({ distance, facing, approach }: Threat): number {
  const aware = Math.max(smooth(0.2, 0.7, facing), 1 - smooth(1.4, 2.2, distance))
  const near = 1 - smooth(T.near, T.far, distance)
  const charging = smooth(1.4, 2.8, approach) * (1 - smooth(3, T.charge, distance))
  return aware * Math.max(near, 0.85 * charging)
}

/** Exact at any frame rate while the threat holds still. */
export function advanceFear(fear: number, threat: number, dt: number): number {
  if (dt <= 0) return fear
  return threat + (fear - threat) * Math.exp(-dt / (threat > fear ? T.rise : T.fall))
}

export const flinchFear = (fear: number) => fear + (1 - fear) * T.blow

/** How much of the fear reaches the pistol. `sinceShot` is Infinity before the first. */
export function shake(fear: number, sinceShot: number, reloading: boolean): number {
  const grip = T.steady + (1 - T.steady) * smooth(T.lock, T.unlock, sinceShot)
  // Unease alone does not show. It takes a real fright.
  return smooth(0.08, 1, fear) * (reloading ? T.reload : grip)
}

/** Between -1 and 1. A tremor sits at 8 to 11 Hz, comes in waves and never
 * quite repeats, or it would read as a motor. */
function wave(t: number, hertz: number, phase: number) {
  const swell = 0.68 + 0.32 * Math.sin(1.9 * t + phase) * Math.sin(0.83 * t + 2 * phase)
  return swell * (0.64 * Math.sin(2 * Math.PI * hertz * t + phase)
    + 0.36 * Math.sin(2 * Math.PI * (1.23 * hertz) * t + 2.4 * phase))
}

export function tremor(time: number, amount: number) {
  const arms = T.arms * amount, wrists = T.wrists * amount
  return {
    arms: { pitch: arms * wave(time, 8.3, 0.4), yaw: 0.8 * arms * wave(time, 7.6, 2.1) },
    wrists: {
      pitch: wrists * wave(time, 8.9, 1.3), yaw: 0.6 * wrists * wave(time, 8.1, 3.7), roll: 0.9 * wrists * wave(time, 7.9, 5.2),
    },
  }
}
