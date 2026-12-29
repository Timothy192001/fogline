// A nearby report makes the partner tuck their chin before they can steady
// the torch. Use simulation time so a slow frame can't stretch the reaction.
export class PartnerReflex {
  private last = -Infinity
  private start = -Infinity
  private strength = 0

  shot(time: number, distance: number) {
    if (distance >= 4) return
    // The first crack is a surprise. Subsequent rounds in the same burst
    // extend the quiet interval required to startle again, never the pose.
    if (time - this.last >= 0.65) {
      this.start = time + 0.045
      this.strength = Math.min(1, (4 - distance) / 2.5)
    }
    this.last = time
  }

  amount(time: number) {
    const age = time - this.start
    if (age <= 0 || age >= 0.45) return 0
    // Fast contraction, then a slower release. Zero slope at both ends
    // and at the peak keeps the beam from snapping as the wrist recovers.
    const t = age < 0.09 ? age / 0.09 : (0.45 - age) / 0.36
    return this.strength * t * t * (3 - 2 * t)
  }
}
