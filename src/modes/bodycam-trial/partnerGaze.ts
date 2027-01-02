interface Direction { x: number; y: number; z: number }

const clamp = (a: number, limit: number) => Math.max(-limit, Math.min(limit, a))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const reach = 1.08 // about 62 degrees to either side of the shoulders

/** Neck angles layered over the walking clips. The head can turn ahead of
 * the torch, then hold a bearing as the shoulders catch up underneath it. */
export class PartnerGaze {
  yaw = 0
  pitch = 0
  private shoulders?: number
  private rest = 0

  update(dt: number, shoulders: number, restingYaw: number, target?: Direction) {
    if (dt <= 0) return
    const turned = this.shoulders === undefined ? 0 : wrap(shoulders - this.shoulders)
    const offset = this.yaw - this.rest
    this.shoulders = shoulders
    this.rest = restingYaw
    if (!target) {
      const follow = 1 - Math.exp(-12 * dt)
      this.yaw = clamp(restingYaw + offset - clamp(offset * follow, 6 * dt), reach)
      this.pitch = Math.abs(this.pitch) < 0.001 ? 0 : this.pitch * (1 - follow)
      return
    }

    const range = Math.hypot(target.x, target.z)
    let angle = wrap(Math.atan2(target.x, target.z) - shoulders)
    // Don't alternate shoulders as a contact crosses directly behind us.
    if (Math.abs(angle) > 2.75) {
      const side = Math.abs(this.yaw) > 0.1 ? this.yaw : turned || this.yaw || angle
      angle = Math.sign(side) * reach
    }
    const yaw = range < 0.1 ? this.yaw : clamp(angle, reach)
    // The patrol clips already tip the face down by about seven degrees.
    const pitch = clamp(Math.atan2(target.y, Math.max(0.3, range)) + 0.12, 0.48)
    const follow = 1 - Math.exp(-21 * dt)
    const held = this.yaw - turned
    this.yaw = clamp(held + clamp((yaw - held) * follow, 8.5 * dt), reach)
    this.pitch += clamp((pitch - this.pitch) * follow, 4 * dt)
  }
}
