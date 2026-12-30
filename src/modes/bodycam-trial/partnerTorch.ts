// Wrist angles relative to the partner's reaching arm, in radians.
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

const limitYaw = (x: number) => clamp(x, -0.42, 0.42)
const limitPitch = (x: number) => clamp(x, -0.85, 0.28)

// A landing adds velocity, never a jump in the beam. Advance the damped
// oscillation analytically so the previous step can finish under the next.
class Rebound {
  private angle = 0
  impulse = 0

  advance(dt: number) {
    // The first dip peaks after 64 ms, followed by a smaller lift.
    const decay = Math.exp(-9 * dt)
    const c = decay * Math.cos(17 * dt), s = decay * Math.sin(17 * dt)
    const next = c * this.angle + s * this.impulse
    this.impulse = c * this.impulse - s * this.angle
    this.angle = next
    return next
  }
}

export class TorchWrist {
  yaw = 0
  pitch = 0

  private dip = new Rebound()
  private sway = new Rebound()

  /** The boot that just landed takes the weight. Brace the wrist when
   * illuminating a threat, and let it travel farther on a catch-up jog. */
  land(foot: number, speed: number, tracking: boolean) {
    const load = clamp(speed / 4.15, 0, 1) * (tracking ? 0.35 : 1)
    this.dip.impulse -= 0.1 * load
    this.sway.impulse += (foot === 0 ? -0.04 : 0.04) * load
  }

  /** Target offset from the grip in the arm's frame, in metres. */
  update(dt: number, right: number, up: number, forward: number) {
    // Let the shoulders take over as a threat passes behind the hand.
    // Otherwise atan2 flips sides as it crosses the back of the elbow.
    const weight = clamp(forward / 0.45, 0, 1)
    const aimYaw = weight * limitYaw(Math.atan2(right, forward))
    const aimPitch = weight * limitPitch(Math.atan2(up, Math.hypot(right, forward)))
    const yaw = limitYaw(aimYaw + this.sway.advance(dt))
    const pitch = limitPitch(aimPitch + this.dip.advance(dt))

    // Follow the chest through a stride, but don't copy every twitch or
    // snap straight to the next body when the current one goes down.
    const dx = yaw - this.yaw, dy = pitch - this.pitch
    const step = Math.min(1 - Math.exp(-20 * dt), 3.2 * dt / (Math.hypot(dx, dy) || 1))
    this.yaw += dx * step
    this.pitch += dy * step
  }
}
