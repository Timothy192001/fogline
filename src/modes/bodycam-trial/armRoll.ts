// Turning a palm is work for the whole arm. The hand only bends and rocks on
// the end of the forearm, so any roll it is asked for has to come from the
// shoulder and from the forearm turning over. Left at the wrist it wrings the
// skin shut and opens the cuff. Radians. No three import, so node can test it.
export const ARM_ROLL = {
  /** Most the upper arm turns about its own length. */
  shoulder: 0.7,
  /** Most a palm turns over from its rest, just under 90 degrees. */
  palm: 1.5,
  /** Part of that the forearm carries. The wrist's skin takes the rest. */
  forearm: 0.7,
  /** Most the hand bends back or forward. */
  bend: 0.95,
  /** How fast either roll follows, per second. */
  quick: 14,
} as const

/** Holds an angle inside `limit`, easing back to rest beyond it. Clamping
 * would throw the hand from one side to the other at half a turn. */
export function within(angle: number, limit: number): number {
  const a = Math.atan2(Math.sin(angle), Math.cos(angle)), size = Math.abs(a)
  return size <= limit ? a : Math.sign(a) * limit * (Math.PI - size) / (Math.PI - limit)
}

/** How far to roll the upper arm. `hinge` is how far the bend sits from the
 * way the elbow folds, `palm` the turn still wanted of the hand, and `flex`
 * the bend at the elbow. A bent arm has to put its elbow right. A straight one
 * has no bend to respect, so there the shoulder helps turn the palm. */
export function shoulderRoll(hinge: number, palm: number, flex: number): number {
  const bent = Math.sin(flex) ** 2, along = Math.cos(flex)
  const want = (2 * bent * within(hinge, 2.2) + along * within(palm, 2.2)) / (2 * bent + along * along + 0.35)
  return ARM_ROLL.shoulder * Math.tanh(want / ARM_ROLL.shoulder)
}
