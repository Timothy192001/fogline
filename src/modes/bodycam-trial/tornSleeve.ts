// World metres. The seam is kinematic. Only the loose end carries momentum.
type Point = { x: number; y: number; z: number }
const point = (): Point => ({ x: 0, y: 0, z: 0 })
const axes = ['x', 'y', 'z'] as const
const LENGTH = 0.103
const LIMIT = 0.06

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function unit(v: Point) {
  const length = Math.sqrt(dot(v, v))
  if (!(length > 1e-6) || !Number.isFinite(length)) return false
  for (const k of axes) v[k] /= length
  return true
}

export class TornSleeve {
  readonly seam = point()
  readonly tip = point()
  readonly rest = point()
  readonly along = point()
  readonly out = point()
  private readonly velocity = point()
  private readonly previous = point()
  private readonly offset = point()
  private readonly direction = point()
  private attached = false
  private alive = false

  reset() {
    this.attached = false
    return false
  }

  /** outer rotates with the lower arm, even when it rolls over in a fall. */
  pose(elbow: Point, wrist: Point, outer: Point, alive: boolean, reduced: boolean, dt: number) {
    const { along, out, seam, rest, direction, previous, velocity, tip } = this
    for (const k of axes) along[k] = wrist[k] - elbow[k]
    if (!unit(along)) return this.reset()
    const axial = dot(outer, along)
    for (const k of axes) out[k] = outer[k] - along[k] * axial
    if (!unit(out)) return this.reset()

    // Fold biased toward the cuff, with gravity pulling down on the free hem.
    // Never allow gravity to turn the fold back through the arm.
    const gravity = reduced ? 0 : 0.88
    const flare = 0.62 + gravity * Math.max(0, out.y)
    for (const k of axes) {
      // Just inside the 36 mm cloth radius, on the section fully
      // weighted to the forearm, well clear of the hand weights.
      seam[k] = elbow[k] + 0.34 * (wrist[k] - elbow[k]) + 0.033 * out[k]
      direction[k] = flare * out[k] + 0.75 * along[k]
    }
    direction.y -= gravity
    unit(direction)
    for (const k of axes) rest[k] = seam[k] + LENGTH * direction[k]

    // A death keeps its momentum. A pooled body appearing again has none.
    if (!this.attached || (alive && !this.alive) || reduced || !(dt > 0 && dt <= 0.15)) {
      for (const k of axes) {
        tip[k] = rest[k]
        velocity[k] = this.offset[k] = 0
      }
    } else {
      // Resolve the angular stop at least once per 60th of a second.
      const steps = Math.ceil(dt * 60)
      for (let i = 0; i < steps; i++) this.swing(dt / steps, dt)
      for (const k of axes) tip[k] = rest[k] + this.offset[k]
    }
    for (const k of axes) previous[k] = rest[k]
    this.attached = true
    this.alive = alive
    return true
  }

  private swing(dt: number, frame: number) {
    const { previous, rest, offset, velocity, seam, direction, out } = this
    // Damped spring toward a linearly moving target. Its response to a ramp
    // is the ramp delayed by 1/rate, plus a decaying sinusoid. Sampling the
    // closed form keeps a short flinch lively even at 30 Hz.
    const rate = 18
    const decay = Math.exp(-rate * dt)
    const c = decay * Math.cos(rate * dt), s = decay * Math.sin(rate * dt)
    for (const k of axes) {
      const speed = (rest[k] - previous[k]) / frame
      const lag = speed / rate
      const displaced = offset[k] + lag
      const relative = velocity[k] - speed
      direction[k] = rest[k] - lag + (c + s) * displaced + s / rate * relative - seam[k]
      velocity[k] = speed + (c - s) * relative - 2 * rate * s * displaced
    }

    // Keep the cloth outside the sleeve and taut, then bound the displacement
    // from the gravity pose (including sideways and vertical travel together).
    const lift = Math.max(0, 0.014 - dot(direction, out))
    for (const k of axes) direction[k] += lift * out[k]
    unit(direction)
    for (const k of axes) direction[k] = seam[k] + LENGTH * direction[k] - rest[k]
    const distance = Math.sqrt(dot(direction, direction))
    const scale = distance > LIMIT ? LIMIT / distance : 1
    for (const k of axes) {
      offset[k] = scale * direction[k]
      velocity[k] *= scale
    }
  }
}
