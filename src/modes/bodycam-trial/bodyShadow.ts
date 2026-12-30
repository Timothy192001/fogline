// The microphone is on the front of the vest, so the wearer's own body stands
// between it and anything behind. Low notes find their way round, high ones
// do not. No three import, so node can test it.
export const BODY_SHADOW = {
  /** Hz where half the loss is reached. A chest is about as wide as this is long. */
  corner: 1000,
  /** Decibels lost well above that, for something straight behind. */
  loss: -14,
  /** Cosines off the way the chest faces, where the shadow starts and is full. */
  from: 0.15,
  full: -0.75,
  /** Seconds to follow a turn. Shorter clicks, longer sounds like a wah pedal. */
  follow: 0.03,
} as const

interface Point { x: number; y: number; z: number }

/** How far behind the wearer a sound is, 0 to 1. `facing` is where the lens
 * points. Only its bearing counts: looking up does not turn the chest over. */
export function bodyShade(chest: Point, facing: Point, at: Point): number {
  const dx = at.x - chest.x, dy = at.y - chest.y, dz = at.z - chest.z
  const distance = Math.hypot(dx, dy, dz)
  if (distance < 1e-4) return 0
  // Flat on their back there is no bearing, and nothing is behind them.
  const level = Math.max(0.3, Math.hypot(facing.x, facing.z))
  const ahead = (dx * facing.x + dz * facing.z) / (level * distance)
  const { from, full } = BODY_SHADOW
  const t = Math.min(1, Math.max(0, (from - ahead) / (from - full)))
  return t * t * (3 - 2 * t)
}

/** Puts a sound in the wearer's shadow. Only its direct path goes through
 * here: the hall's echo comes back at the microphone from in front. */
export function makeBodyShadow(ctx: BaseAudioContext) {
  const shelf = ctx.createBiquadFilter()
  shelf.type = 'highshelf'
  shelf.frequency.value = BODY_SHADOW.corner
  shelf.gain.value = 0
  let set: number | undefined
  return {
    node: shelf,
    set(shade: number) {
      const gain = BODY_SHADOW.loss * shade
      // A new sound starts where it belongs. After that, skip changes too
      // small to hear, or every frame would queue another one.
      if (set === undefined) shelf.gain.value = gain
      else if (Math.abs(gain - set) < 0.1) return
      else shelf.gain.setTargetAtTime(gain, ctx.currentTime, BODY_SHADOW.follow)
      set = gain
    },
  }
}
