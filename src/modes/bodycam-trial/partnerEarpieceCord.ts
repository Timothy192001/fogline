// Metres in the upper spine frame. On this rig +X is anatomical left,
// -Z is aft. Only the ear socket is in Head space.
export const EAR_SOCKET = { x: 0.068, y: 0.049, z: -0.048 }
export const COLLAR = { x: 0.099, y: 0.133, z: -0.098 }

interface Point { x: number; y: number; z: number }

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** The two sockets always follow the current pose. Only the loose middle
 * has inertia, in chest space so a run or a body turn can't tow the loop. */
export class EarpieceCord {
  private ear = { ...EAR_SOCKET }
  private collar = { ...COLLAR }
  private rest = { x: 0, y: 0, z: 0 }
  private middle = { x: 0, y: 0, z: 0 }
  private lag = { x: 0, y: 0, z: 0 }
  private ready = false
  private bow = 0

  update(ear: Point, collar: Point, dt: number, reducedMotion: boolean) {
    const snap = !this.ready || reducedMotion || !(dt >= 0 && dt < 0.25) ||
      distance(ear, this.ear) > 0.05 || distance(collar, this.collar) > 0.05
    this.ready = true
    Object.assign(this.ear, ear)
    Object.assign(this.collar, collar)

    // As the ear comes back towards the collar the spare length bows
    // over the shoulder. Keep some clearance even at full extension.
    this.bow = Math.min(0.052, Math.max(0.024, 0.042 + (0.222 - distance(ear, collar)) * 0.55))
    const { lag, middle, rest } = this
    lag.x = lag.y = lag.z = 0
    this.sample(0.5, rest)
    const decay = snap ? 0 : Math.exp(-24 * dt)
    // Cap the total deflection, including diagonal motion, to 8 mm.
    const weight = Math.min(decay, 0.008 / Math.max(0.008, distance(middle, rest)))
    lag.x = (middle.x - rest.x) * weight
    lag.y = (middle.y - rest.y) * weight
    lag.z = (middle.z - rest.z) * weight
    this.sample(0.5, middle)
  }

  /** Cubic from the earpiece boot to the seam. Fade displacement to
   * zero with zero slope at both fittings so they don't hinge on a turn. */
  sample(t: number, out: Point) {
    const { ear, collar, bow, lag } = this
    const s = 1 - t
    const a = 3 * t * s * s, b = 3 * t * t * s
    const u = s * s * s + a, v = t * t * t + b
    const flex = 16 * t * t * s * s
    out.x = u * ear.x + v * collar.x + b * bow + flex * lag.x
    out.y = u * ear.y + v * collar.y - 0.078 * a + 0.087 * b + flex * lag.y
    out.z = u * ear.z + v * collar.z - 0.066 * a - 0.012 * b + flex * lag.z
    return out
  }
}
