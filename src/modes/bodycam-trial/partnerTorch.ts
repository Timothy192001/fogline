// Wrist angles relative to the partner's reaching arm, in radians.
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

/** Carry the part of the target's motion that persisted across frames.
 * A stop, reversal or single twitch gets only the usual wrist easing. */
function trackingAxis() {
  let last = 0, rate = 0
  return (want: number, held: number, dt: number, tracking: boolean, blend: number) => {
    const travel = want - last
    last = want
    const error = want - held
    if (!tracking || travel * rate <= 0) rate = 0
    const carry = Math.sign(travel) * Math.min(Math.abs(travel), Math.abs(rate * dt))
    if (tracking) rate += (travel / dt - rate) * blend
    // Replace most of the travel lost to easing, without passing the target.
    const extra = clamp(0.8 * carry, Math.min(0, error), Math.max(0, error))
    return blend * error + (1 - blend) * extra
  }
}

export class TorchWrist {
  yaw = 0
  pitch = 0
  private horizontal = trackingAxis()
  private vertical = trackingAxis()
  private target?: object

  /** Target offset from the grip in the arm's frame, in metres. */
  update(dt: number, right: number, up: number, forward: number, target?: object) {
    if (dt <= 0) return
    // Let the shoulders take over as a threat passes behind the hand.
    // Otherwise atan2 flips sides as it crosses the back of the elbow.
    const weight = clamp(forward / 0.45, 0, 1)
    const yaw = weight * clamp(Math.atan2(right, forward), -0.42, 0.42)
    const pitch = weight * clamp(Math.atan2(up, Math.hypot(right, forward)), -0.85, 0.28)

    // Follow the chest through a stride, but don't copy every twitch or
    // snap straight to the next body when the current one goes down.
    const tracking = !!target && target === this.target && weight === 1
    this.target = weight === 1 ? target : undefined
    const blend = 1 - Math.exp(-20 * dt)
    const dx = this.horizontal(yaw, this.yaw, dt, tracking, blend)
    const dy = this.vertical(pitch, this.pitch, dt, tracking, blend)
    const step = Math.min(1, 3.2 * dt / (Math.hypot(dx, dy) || 1))
    this.yaw += dx * step
    this.pitch += dy * step
  }
}
