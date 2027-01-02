// An elbow is a hinge. Pointing the upper arm and forearm separately says
// nothing about which way round the arm is, so it could fold sideways or
// backwards. Unit vectors in world space, radians. No three import, so node
// can test it.
export type Dir = readonly [x: number, y: number, z: number]

export const ELBOW = {
  /** Where the hinge sits around the upper arm, on the left. Halfway along
   * what the walk, idle and sprint clips use. The right arm is mirrored. */
  rest: 0.26,
  /** How far the bend can turn away from that, about 80 degrees. */
  turn: 1.4,
  /** The shoulder rolls through most of it. The joint gives the rest. */
  shoulder: 0.72,
  /** Never locked straight. */
  slack: 0.1,
} as const

const dot = (a: Dir, b: Dir) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Dir, b: Dir): Dir =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Turns `v`, which must be square to `about`. */
function turned(v: Dir, about: Dir, angle: number): Dir {
  const c = Math.cos(angle), s = Math.sin(angle), w = cross(about, v)
  return [v[0] * c + w[0] * s, v[1] * c + w[1] * s, v[2] * c + w[2] * s]
}

/** The forearm nearest to `fore` that this arm can manage, and how far to roll
 * the upper arm about its own length to get there. `hinge` is square to
 * `upper`. The forearm swings about it like a right-handed screw. */
export function bendElbow(upper: Dir, fore: Dir, hinge: Dir): { roll: number; fore: Dir } {
  const bend = cross(upper, fore), sine = Math.hypot(...bend)
  const away = Math.atan2(dot(cross(hinge, bend), upper), dot(hinge, bend))
  // Ease back to rest as the bend goes behind the joint. Holding the limit
  // would snap the arm from one side to the other there.
  const { turn } = ELBOW
  const kept = Math.abs(away) <= turn ? away
    : Math.sign(away) * turn * (Math.PI - Math.abs(away)) / (Math.PI - turn)
  // Which way a nearly straight arm bends is noise.
  const sure = Math.min(1, sine / 0.35)
  const total = kept * sure * sure * (3 - 2 * sure)
  // Straighten by however much of the bend the joint cannot follow.
  const flex = Math.max(ELBOW.slack, Math.atan2(sine, dot(upper, fore)) * Math.cos(away - total))
  return { roll: total * ELBOW.shoulder, fore: turned(upper, turned(hinge, upper, total), flex) }
}
