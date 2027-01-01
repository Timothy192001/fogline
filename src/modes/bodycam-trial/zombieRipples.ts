interface Point { x: number; y: number; z: number }

/** Read the same RGBA decay texture as the asylum floor. Its top face uses
 * world XZ in metres for UVs. Match linear filtering across the repeat seam. */
export function floorWater(pixels: Uint8Array, side: number) {
  function channel(u: number, v: number, component: number) {
    const x = (u - Math.floor(u)) * side - 0.5, y = (v - Math.floor(v)) * side - 0.5
    const i = Math.floor(x), j = Math.floor(y)
    const left = (i + side) % side, right = (i + 1) % side
    function row(r: number) {
      const offset = 4 * r * side + component
      return pixels[offset + 4 * left] * (1 - (x - i)) + pixels[offset + 4 * right] * (x - i)
    }
    return (row((j + side) % side) * (1 - (y - j)) + row((j + 1) % side) * (y - j)) / 255
  }

  return (x: number, z: number) => {
    const fine = channel(x * 1.3, z * 1.3, 1)
    const depth = channel(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (fine - 0.5)
    const t = Math.min(1, Math.max(0, (depth - 0.57) / (0.68 - 0.57)))
    return t * t * (3 - 2 * t)
  }
}

/** One detector per boot. The shamble drags a toe just above the floor,
 * whereas a sprint can plant the heel with the toe still 13 cm up. */
export class BootLanding {
  private peak = 0

  sample(ankle: Point, toe: Point, floor: number) {
    const heel = ankle.y - floor, ball = toe.y - floor
    // Require both ends to lift. Rolling over a planted toe isn't a step.
    if (heel >= 0.145 && ball >= 0.037) this.peak = Math.max(this.peak, heel)
    if (!this.peak) return
    // The ankle sits higher over the heel when the boot is tipped back.
    const heelLimit = ball > 0.09 ? 0.135 : 0.117
    if (ball > 0.018 && heel > heelLimit) return
    const at = ball <= 0.018 ? toe : ankle
    const strength = 0.18 + 0.24 * Math.min(1, (this.peak - 0.145) / 0.25)
    this.peak = 0
    return { x: at.x, z: at.z, strength }
  }
}
