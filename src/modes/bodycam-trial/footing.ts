// The wearer and the bodies on the floor. They feel their way over one, and
// catch a boot on it if they are running or cannot see it behind them.
// Metres, seconds and radians. No three import, so node can test it.
import { CHEST_CAMERA } from './cameraMotion.ts'
import { covered, type Lying } from './stumble.ts'

export const FOOTING = {
  lead: 0.26, // the leading boot, ahead of the hips
  rise: 0.085, // how far a trodden body lifts the chest
  climb: 0.14, // metres walked, to 1/e, to get up on to it or back down
  drag: 9, // 1/s. Against the legs' own 13, this leaves about 60% of a walk
  spring: 15, // rad/s, critically damped: how the knees take the height
  ahead: 2.6, // a boot catches above this speed going forwards
  behind: 1.2, // and above this going backwards, where nobody is looking
  recover: 0.85, // seconds from the catch to steady
  save: 0.34, // seconds of short, saving steps
  shuffle: 1.1, // speed left for them
} as const

const F = FOOTING
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

export interface Footing {
  x: number
  z: number
  /** 0 on the tiles, 1 with a body squarely underfoot. */
  under: number
  /** The same as the chest feels it, and its rate. */
  height: number
  rate: number
  /** The leading boot is over a body. One body catches it once. */
  over: boolean
  /** Seconds since a boot caught, how hard, and which way they were going:
   * 1 is the way they face, -1 backwards. `side` is the boot, 1 for right. */
  age: number
  force: number
  way: number
  side: 1 | -1
}

export const startFooting = (x: number, z: number): Footing =>
  ({ x, z, under: 0, height: 0, rate: 0, over: false, age: Infinity, force: 0, way: 1, side: 1 })

export interface Wearer {
  position: { x: number; z: number }
  velocity: { x: number; z: number }
  yaw: number
}

/** Call after the wearer has moved. Takes speed off them while they are
 * picking their way over. Returns true on the step a boot catches. */
export function tread(f: Footing, { position, velocity, yaw }: Wearer, bodies: readonly Lying[], dt: number): boolean {
  if (dt <= 0) return false
  const { x, z } = position
  const moved = Math.hypot(x - f.x, z - f.z)
  // Dragged clear by the partner, not walked.
  if (moved > 0.6) Object.assign(f, startFooting(x, z))
  f.x = x
  f.z = z
  f.age += dt

  const speed = Math.hypot(velocity.x, velocity.z)
  const ux = speed > 0.05 ? velocity.x / speed : 0, uz = speed > 0.05 ? velocity.z / speed : 0
  const toe = covered(x + ux * F.lead, z + uz * F.lead, bodies)
  const way = -ux * Math.sin(yaw) - uz * Math.cos(yaw)
  const careful = F.behind + (F.ahead - F.behind) * (1 + way) / 2
  const caught = toe > 0 && !f.over && speed > careful && f.age > F.recover
  if (caught) {
    f.age = 0
    f.force = clamp(0.55 + 0.45 * (speed - careful), 0, 1)
    f.way = way
    f.side = f.side > 0 ? -1 : 1
  }
  f.over = toe > 0

  // Measured in ground covered, so a body that drops across the wearer's
  // boots, or is cleared away, never moves a camera that is standing still.
  const underfoot = Math.min(1, 2 * Math.max(toe, covered(x, z, bodies)))
  f.under += (underfoot - f.under) * (1 - Math.exp(-Math.min(moved, 0.6) / F.climb))
  const decay = Math.exp(-F.spring * dt)
  const off = f.height - f.under, b = f.rate + F.spring * off
  f.height = f.under + (off + b * dt) * decay
  f.rate = (f.rate - F.spring * b * dt) * decay

  let keep = Math.exp(-F.drag * f.under * dt)
  if (f.age < F.save && speed > 0) keep = Math.min(keep, F.shuffle / speed)
  velocity.x *= keep
  velocity.z *= keep
  return caught
}

/** Added to the chest camera's own pose. Positive pitch looks up, and
 * positive roll leans left. A trip forwards throws the view at the floor.
 * One backwards sits the wearer back on their heels, looking at the ceiling. */
export function footingPose(f: Footing, stride: number, speed: number, reducedMotion: boolean) {
  const amount = reducedMotion ? 0.16 : 1
  const { age, force, way, side, height } = f
  const lurch = force * ease(age, 0, 0.13) * (1 - ease(age, 0.17, F.recover))
  // The weight goes over whichever boot is on the body, in step with the walk.
  const p = 2 * Math.PI * stride / CHEST_CAMERA.strideLength
  const teeter = height * Math.min(1, speed / 0.9) * Math.sin(p - 0.34)
  return {
    up: amount * (F.rise * height - 0.055 * lurch),
    pitch: amount * (-0.17 * way * lurch - 0.035 * height * Math.min(1, speed / 0.9)),
    roll: amount * (-0.05 * teeter - 0.09 * side * lurch),
  }
}
