// Wrist angles relative to the partner's reaching arm, in radians.
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

export class TorchWrist {
  yaw = 0
  pitch = 0

  /** Target offset from the grip in the arm's frame, in metres. */
  update(dt: number, right: number, up: number, forward: number) {
    // Let the shoulders take over as a threat passes behind the hand.
    // Otherwise atan2 flips sides as it crosses the back of the elbow.
    const weight = clamp(forward / 0.45, 0, 1)
    const yaw = weight * clamp(Math.atan2(right, forward), -0.42, 0.42)
    const pitch = weight * clamp(Math.atan2(up, Math.hypot(right, forward)), -0.85, 0.28)

    // Follow the chest through a stride, but don't copy every twitch or
    // snap straight to the next body when the current one goes down.
    const dx = yaw - this.yaw, dy = pitch - this.pitch
    const step = Math.min(1 - Math.exp(-20 * dt), 3.2 * dt / (Math.hypot(dx, dy) || 1))
    this.yaw += dx * step
    this.pitch += dy * step
  }
}

/** Torch axis below the hand joint, in metres. */
export const GRIP_DROP = 0.032
const reach = 0.38, restHeight = -0.1, tuckStart = 1.3

/** Grip relative to the torch shoulder, in metres. Keep the lens behind
 * a closing chest and bring the hand in so the wrist can still aim at it. */
export class TorchArm {
  forward = reach
  right = 0
  up = restHeight

  /** Chest relative to the shoulder in the arm's frame. Omit on patrol. */
  update(dt: number, right = 0, up = 0, forward = tuckStart) {
    if (dt <= 0) return
    const near = clamp((tuckStart - Math.hypot(right, forward)) / 0.65, 0, 1)
    const tuck = near * near * (3 - 2 * near)
    // Retract even if the target runs past. Don't reach across the body
    // to chase it until the partner has turned to face it again.
    const track = tuck * clamp(forward / 0.35, 0, 1)
    const dx = track * clamp(right, -0.17, 0.08) - this.right
    const dy = restHeight + track * clamp(up + GRIP_DROP - restHeight, -0.12, 0.09) - this.up
    const dz = reach - 0.21 * tuck - this.forward
    const step = Math.min(1 - Math.exp(-22 * dt), 1.9 * dt / (Math.hypot(dx, dy, dz) || 1))
    this.right += dx * step
    this.up += dy * step
    this.forward += dz * step
  }
}
