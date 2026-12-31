// The upright grab clip has the left boot in front. Shuffle the rear boot
// up to it, then step out with the left, without crossing the ankles.
const STRIDE = 0.36 // metres travelled by the hips over two steps

export class ClawSteps {
  private distance = 0
  private lift = 0

  get active() { return this.distance > 0 }

  reset() {
    this.distance = this.lift = 0
  }

  /** Use forward travel after collision resolution. A blocked zombie can
   * still be trying to walk. Set its lifted boot down where it stopped. */
  advance(forward: number, dt: number) {
    if (dt <= 0) return
    // Leave the initial rush to the fading sprint clip.
    const travel = Math.max(0, Math.min(forward, dt))
    this.distance = (this.distance + travel) % STRIDE
    const moving = Math.min(1, travel / (0.36 * dt))
    this.lift += (moving - this.lift) * (1 - Math.exp(-22 * dt))
  }

  foot(side: 'l' | 'r') {
    const phase = this.distance / STRIDE * 2
    const t = side === 'r' ? Math.min(phase, 1) : Math.max(phase - 1, 0)
    // In world space the swinging boot eases through a whole stride.
    // Subtract hip travel so the other boot stays fixed on the tiles.
    return {
      forward: STRIDE * t * t * (3 - 2 * t) - this.distance,
      up: 0.046 * this.lift * (4 * t * (1 - t)) ** 2,
    }
  }
}
