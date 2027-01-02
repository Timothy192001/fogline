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

// The partner's right hand in torch space, +Z towards the lens. Metres.
// Fit to rb_soldier_2. The wrist sits below the tail, the thumb reaches
// towards the bezel and the four knuckles run along the handle.
export const TORCH_GRIP = {
  radius: 0.012,
  tuck: 0.065,
  wrist: [-0.0266, -0.0588, -0.055],
  elbow: [-0.6, -0.8, 0],
  fingers: [0.724, 0.707, 0.476],
  palm: [-0.8, 0.6, 0.326],
  thumbBase: [-0.214, 0.848, 1.22],
  thumbTip: [-0.28, 0.96, 1.26],
} as const
