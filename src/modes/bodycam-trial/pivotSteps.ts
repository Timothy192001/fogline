// A stationary turn takes one short step per 25 degrees of hip rotation.
// The foot on the turning side swings first. Each boot holds its heading
// through the other boot's swing. Angles in radians, lift in metres.
const STEP = 0.44

export class PivotSteps {
  private sweep = 0
  private weight = 0

  reset() {
    this.sweep = this.weight = 0
  }

  update(from: number, to: number, standing: boolean, dt: number) {
    if (dt <= 0) return
    const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
    if (standing && Math.abs(delta) > 0.8 * dt) {
      this.sweep += delta
      // Both offsets start at zero. Plant immediately on a fresh turn,
      // but ease in again if a fading step picks back up.
      this.weight = this.weight ? Math.min(1, this.weight + dt / 0.08) : 1
    } else {
      // Blend the last half-step back into the clip on a stop or a hit.
      this.weight = Math.max(0, this.weight - dt / 0.16)
      if (!this.weight) this.sweep = 0
    }
  }

  foot(side: 'l' | 'r') {
    if (!this.weight) return null
    const sign = Math.sign(this.sweep)
    const steps = Math.abs(this.sweep) / STEP
    const n = Math.floor(steps), t = steps - n
    const moving = (n % 2 === 0) === (side === (sign > 0 ? 'l' : 'r'))
    const swing = t * t * (3 - 2 * t)
    // In step units the planted boot stays at n while the hips go from
    // n to n+1. The swinging boot starts at n-1 and lands at n+1.
    const start = n === 0 ? 0 : -1
    const offset = moving ? start + (1 - start) * swing - t : -t
    const blend = this.weight * this.weight * (3 - 2 * this.weight)
    return {
      yaw: sign * STEP * offset * blend,
      lift: moving ? 0.055 * 16 * t ** 2 * (1 - t) ** 2 * blend : 0,
    }
  }
}
