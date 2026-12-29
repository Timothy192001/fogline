import { FOLEY, footfalls } from './foley.ts'

// What shoes carry away from a puddle or a body, and leave on the next few
// tiles. Metres, seconds and radians. No three import, so node can test it.
export const TRACKS = {
  /** Prints on the floor at once. The oldest gives way. */
  most: 96,
  /** Share of the water and the blood still on a sole after each step. */
  drips: 0.82,
  clots: 0.84,
  /** Fainter than this isn't worth a print. */
  least: 0.07,
  /** Seconds for a wet print to dry back to a dirty mark. Blood stays. */
  dries: 40,
  /** How near a body's trunk a shoe comes away bloody, and how long the
   * body lies there before it has bled enough. */
  bled: 0.5,
  bleeds: 1.6,
  /** Bodies remembered after they have been cleared away. */
  bodies: 6,
  /** A foot put back down this near its last print adds nothing. */
  again: 0.1,
  length: 0.31,
  width: 0.115,
} as const

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** How deep the standing water is at a point on the tiles, 0 to 1. The same
 * sum as `water` in asylumMaterials.ts, on the same pixels, filtered as the
 * graphics card would. */
export function waterDepth(pixels: Uint8Array, side: number, x: number, z: number): number {
  function read(u: number, v: number, channel: number) {
    const s = u * side - 0.5, t = v * side - 0.5
    const i = Math.floor(s), j = Math.floor(t), a = s - i, b = t - j
    const at = (k: number, l: number) =>
      pixels[4 * ((((l % side) + side) % side) * side + (((k % side) + side) % side)) + channel]
    return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b)
      + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) / 255
  }
  const fine = read(x * 1.3, z * 1.3, 1)
  return smooth(0.57, 0.68, read(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (fine - 0.5))
}

export interface Print { wet: number; blood: number }

/** One shoe. It loads up where it lands and gives a share back each step. */
export class Sole {
  private wet = 0
  private blood = 0

  /** What this landing leaves behind, or null for a clean one. */
  land(water: number, gore: number): Print | null {
    this.wet = Math.max(this.wet * TRACKS.drips, water)
    // Water rinses some of the blood off.
    this.blood = Math.max(this.blood * TRACKS.clots * (1 - 0.5 * water), gore)
    // A print doesn't show under standing water.
    const wet = this.wet * (1 - water), blood = this.blood * (1 - water)
    return Math.max(wet, blood) < TRACKS.least ? null : { wet, blood }
  }

  wipe() { this.wet = this.blood = 0 }
}

/** Finds the frame an animated foot comes down, from the height of its ankle.
 * Learns how far this gait lifts it, so a shamble that barely clears the
 * tiles and a sprint are both read, and a foot shifting at rest isn't. */
export class Landing {
  private low = Infinity
  private high = -Infinity
  private up = false
  private before = NaN

  step(height: number, dt: number): boolean {
    // Forget slowly, for when the gait changes.
    const middle = (this.low + this.high) / 2, forget = 1 - Math.exp(-0.7 * dt)
    if (Number.isFinite(middle)) {
      this.low += (middle - this.low) * forget
      this.high += (middle - this.high) * forget
    }
    this.low = Math.min(this.low, height)
    this.high = Math.max(this.high, height)
    // Wait for the bottom of the step, not just the way down to it.
    const settled = height > this.before - 0.12 * dt
    this.before = height
    const range = this.high - this.low
    if (range < 0.03) {
      this.up = false
      return false
    }
    const at = (height - this.low) / range
    if (at > 0.6) this.up = true
    else if (this.up && (at < 0.06 || (at < 0.35 && settled))) {
      this.up = false
      return true
    }
    return false
  }
}

interface Spot { x: number; z: number }
export interface Walker { position: Spot; velocity: Spot; yaw: number; speed: number; stride: number }
export interface Placed extends Spot { /** 0 is the left foot, 1 the right. */ foot: number; /** Way the toes point, along the floor. */ tx: number; tz: number }

/** Where the wearer's own boots came down since `from`, in step with the
 * sound of them. Backs up along this frame's motion, so a slow frame still
 * puts them in the same place. */
export function bootfalls(from: number, w: Walker): Placed[] {
  if (w.speed <= 0) return []
  const half = FOLEY.strideLength / 2
  const phase = w.stride / half - 0.75
  const landed = footfalls(from, w.stride)
  return landed.map((foot, i) => {
    const late = (phase - Math.floor(phase) + landed.length - 1 - i) * half / w.speed
    // The boot lands ahead of the hips, whichever way they are going.
    const reach = 0.2 * Math.min(1, w.speed / 1.85) / w.speed - late
    const side = foot ? 1 : -1, toe = w.yaw - side * 0.12
    return {
      foot,
      x: w.position.x + w.velocity.x * reach + 0.1 * side * Math.cos(w.yaw),
      z: w.position.z + w.velocity.z * reach - 0.1 * side * Math.sin(w.yaw),
      tx: -Math.sin(toe), tz: -Math.cos(toe),
    }
  })
}

/** Where bodies have lain. The blood outlasts them on the tiles. */
export class Bodies {
  private readonly spots: (Spot & { amount: number })[] = []

  add(x: number, z: number, amount: number) {
    if (amount <= 0) return
    this.spots.push({ x, z, amount })
    if (this.spots.length > TRACKS.bodies) this.spots.shift()
  }

  /** Blood a shoe picks up here, 0 to 1. */
  at(x: number, z: number): number {
    return this.spots.reduce((most, s) =>
      Math.max(most, s.amount * (1 - smooth(TRACKS.bled * 0.6, TRACKS.bled, Math.hypot(x - s.x, z - s.z)))), 0)
  }
}

/** How much of a left sole touches the floor at (u, v): u runs from its outer
 * edge to its inner, v from heel to toe, both 0 to 1. Kind 0 is a boot with
 * lugs, 1 a leather shoe worn smooth. */
export function soleShape(u: number, v: number, kind: number): number {
  // Inner edge nearly straight, outer edge full at the ball of the foot.
  const x = u - 0.5
  const waist = Math.exp(-(((v - 0.4) / 0.13) ** 2))
  const outer = 0.4 + 0.07 * Math.exp(-(((v - 0.68) / 0.16) ** 2)) - 0.1 * waist
  const inner = 0.36 + 0.06 * Math.exp(-(((v - 0.74) / 0.15) ** 2)) - 0.14 * waist
  // Round off the heel and the toe.
  const heel = clamp(v / 0.13, 0, 1), toe = clamp((1 - v) / 0.24, 0, 1)
  const round = Math.sqrt(1 - (1 - heel) ** 2) * Math.sqrt(1 - (1 - toe) ** 2)
  const across = x < 0 ? -x / (outer * round + 1e-4) : x / (inner * round + 1e-4)
  const body = 1 - smooth(0.88, 1.02, across)
  // The front of the heel block stands clear of the floor, and the arch.
  const gap = smooth(0.27, 0.29, v) * (1 - smooth(0.4, 0.45, v))
  if (kind === 1) return body * (1 - 0.85 * gap)
  const bar = Math.abs(((v * 11 + Math.abs(x) * 1.6) % 1) - 0.5) * 2
  const lugs = smooth(0.24, 0.42, bar) * smooth(0.02, 0.05, Math.abs(x))
  const rim = smooth(0.72, 0.8, across)
  return body * (1 - gap) * Math.max(lugs, 0.9 * rim)
}

/** The two soles side by side, one byte per texel, heel in the first row. */
export function soleSheet(width: number, height: number): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(width * 2 * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width * 2; x++) {
      const kind = x < width ? 0 : 1
      pixels[y * width * 2 + x] = Math.round(255 * soleShape((x % width + 0.5) / width, (y + 0.5) / height, kind))
    }
  }
  return pixels
}
