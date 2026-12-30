// How a zombie carries itself in a charge. The legs belong to the sprint clip.
// Everything above the hips is thrown at the player. No three import, so node
// can test it.
export const CHARGE = {
  rise: 9, // how fast the pose takes over, and lets go, per second
  fall: 13,
  far: 4.2, // the second arm comes up between these distances, in metres
  near: 1.7,
  lurch: 0.17, // radians the trunk drops over the bad leg, once a stride
  wring: 0.2, // and how far the shoulders twist with it
  chin: 0.5, // lifted to keep its eyes on the player
} as const

/** Away from the body on that arm's own side, up, and forward. */
export type Way = readonly [out: number, up: number, forward: number]
export interface Arm { upper: Way; fore: Way }
export interface ChargePose {
  /** Leaning over its right side, and turning its shoulders to the right. */
  roll: number
  yaw: number
  /** Chin up, and head tipping over its right shoulder. */
  chin: number
  loll: number
  right: Arm
  left: Arm
}

const TAU = 2 * Math.PI

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** Never settles into a beat. Stays within -1 to 1. */
const jitter = (t: number, seed: number) =>
  0.55 * Math.sin(11.3 * t + seed) + 0.3 * Math.sin(17.9 * t + 2.3 * seed) + 0.15 * Math.sin(29.1 * t + 4.1 * seed)

const mix = (a: Way, b: Way, k: number): Way => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

function unit([x, y, z]: Way): Way {
  const d = Math.hypot(x, y, z)
  return [x / d, y / d, z / d]
}

/** Grasping at the player. The elbow is held out and the hand comes back in, so
 * the arms frame the face and soak up few of the rounds meant for it. */
function grasp(t: number, seed: number, height: number): Arm {
  const snatch = jitter(0.8 * t, seed)
  return {
    upper: [0.5 + 0.1 * jitter(t, seed + 1), height + 0.2 * snatch, 0.75],
    fore: [-0.12 + 0.16 * jitter(t, seed + 2), height + 0.5 + 0.45 * snatch, 0.9],
  }
}

/** Nothing holds this one up. The stride slings it, and the forearm follows late. */
function sling(t: number, seed: number, stride: number): Arm {
  return {
    upper: [0.38 + 0.18 * jitter(t, seed), -0.8, 0.1 + 0.6 * Math.sin(TAU * stride)],
    fore: [0.25 + 0.4 * jitter(t, seed + 1), -0.55, 0.25 + 0.95 * Math.sin(TAU * (stride - 0.15))],
  }
}

/** `stride` runs 0 to 1 over a left and a right step, and `lead` is the arm
 * that reaches first: 1 for the right. The bad leg is on the other side. */
export function chargePose(time: number, stride: number, distance: number, lead: 1 | -1, seed: number): ChargePose {
  const close = smooth((CHARGE.far - distance) / (CHARGE.far - CHARGE.near))
  const first = grasp(time, seed, -0.2)
  const loose = sling(time, seed + 5, stride + (lead > 0 ? 0.5 : 0))
  const second = grasp(time, seed + 9, -0.5)
  const other = { upper: mix(loose.upper, second.upper, close), fore: mix(loose.fore, second.fore, close) }
  const arm = ({ upper, fore }: Arm): Arm => ({ upper: unit(upper), fore: unit(fore) })
  // Down hard on the bad leg, and slowly back up off it.
  const step = TAU * (stride + (lead > 0 ? 0 : 0.5))
  const drop = Math.sin(step + 0.45 * Math.sin(step))
  return {
    roll: -lead * CHARGE.lurch * (0.35 + 0.65 * drop) + 0.04 * jitter(time, seed + 3),
    yaw: -lead * CHARGE.wring * (0.5 + 0.5 * drop) * (1 - 0.6 * close),
    chin: CHARGE.chin + 0.07 * jitter(time, seed + 4),
    loll: lead * 0.16 + 0.2 * jitter(0.7 * time, seed + 6),
    right: arm(lead > 0 ? first : other),
    left: arm(lead > 0 ? other : first),
  }
}

/** How much of the pose is on, eased so a charge starts and breaks off quickly. */
export function chargeWeight(weight: number, running: boolean, dt: number): number {
  const next = weight + ((running ? 1 : 0) - weight) * (1 - Math.exp(-(running ? CHARGE.rise : CHARGE.fall) * dt))
  return !running && next < 0.01 ? 0 : next
}

/** Forward pitch of the trunk, in radians. A sprinter can still be pivoting
 * in place. Load the spine as the feet start to drive, then let it dip just
 * past the running angle and recover over the first stride. */
export class ChargeLean {
  pitch = 0
  private rate = 0

  // The head trails the shoulders by about 25 ms, including on braking.
  get neck() { return -0.025 * this.rate }

  reset() {
    this.pitch = this.rate = 0
  }

  update(running: boolean, speed: number, dt: number) {
    if (dt <= 0) return
    const target = running ? 0.22 * smooth(speed / 1.4) : 0
    if (this.pitch === target && !this.rate) return

    // Exact damped spring about this frame's target. One small overshoot
    // after 157 ms, about the length of the walk-to-sprint crossfade.
    const decay = 18, frequency = 20
    const k = Math.exp(-decay * dt), c = Math.cos(frequency * dt), s = Math.sin(frequency * dt)
    const x = this.pitch - target
    const b = (this.rate + decay * x) / frequency
    this.pitch = target + k * (x * c + b * s)
    this.rate = k * (this.rate * c - (frequency * x + decay * b) * s)
    if (Math.abs(this.pitch - target) < 0.0001 && Math.abs(this.rate) < 0.002) {
      this.pitch = target
      this.rate = 0
    }
  }
}
