// When to redraw what the wall lamps cannot see past. No three import, so
// node can test it. Metres and seconds.
export const LAMP_SHADOWS = {
  side: 256, // texels along one of the six faces
  // Texels between samples. A cloth shade is a broad, soft source.
  soften: 1.6,
  // Past the lamp's own bracket and the wall it hangs on, 32 cm away. So close
  // to the bulb, the iron would throw a hard black wedge down the plaster.
  near: 0.34,
  bias: -0.002,
  normalBias: 0.02,
  // Seconds between drawings while somebody moves in a lamp's light. Against
  // the flashlight their shadow is faint, and not worth every frame.
  busy: 1 / 15,
  // A lamp with nobody near it still catches up with a swinging fitting or
  // something dropped on the floor.
  rest: 2,
} as const

/** Six views of the hall is the price of one lamp, so only one is drawn in a
 * frame, longest wait first. */
export class ShadowQueue {
  private lamps: { age: number; near: boolean }[] = []

  /** `near` says which lamps have somebody in their light. Null leaves out a
   * lamp that is off. Returns the one to draw, or -1. */
  next(dt: number, near: readonly (boolean | null)[]): number {
    if (near.length !== this.lamps.length) this.lamps = near.map(() => ({ age: 0, near: false }))
    let chosen = -1
    for (const [i, lamp] of this.lamps.entries()) {
      lamp.age += dt
      const now = near[i]
      if (now === null) continue
      // Once more after the last one leaves, or their shadow stays behind.
      if (lamp.age < (now || lamp.near ? LAMP_SHADOWS.busy : LAMP_SHADOWS.rest)) continue
      if (chosen < 0 || lamp.age > this.lamps[chosen].age) chosen = i
    }
    if (chosen >= 0) this.lamps[chosen] = { age: 0, near: !!near[chosen] }
    return chosen
  }

  /** The lamps have been swapped for others, all freshly drawn. */
  reset() {
    this.lamps = []
  }
}

/** Phones would pay for this in every pixel near a lamp. */
export function lampsCast(quality: string, touch: boolean): boolean {
  return quality !== 'low' && !touch
}
