// A zombie that was only put down, not finished. It lies like the others,
// then sits up and comes on again. Metres, seconds and radians, Y up. No
// three import, so node can test it.
import { HALL, type Part } from './zombieBrain.ts'

export const RISE = {
  chance: 0.5, // of those that could: a body shot, flat on its back
  after: [2.4, 4.4], // seconds on the floor, long enough to be believed
  late: 6.4, // past this it stays down
  faceUp: 0.45, // how squarely the chest faces the ceiling, 0 to 1
  room: 1.7, // clear floor to the player, so it never sits up inside the lens
  crowd: 0.75, // and to the others
  rate: 1.2, // speed of the get-up clip
  settle: 0.6, // seconds from the way it fell to the start of the clip
  lift: 0.05, // the clip sits these heavier bodies this far into the floor
  nudge: 0.3, // furthest a body may be moved to stand up clear of a wall
} as const

export type Vec = readonly [x: number, y: number, z: number]

/** Seconds until it gets up, or Infinity. Nothing gets up from a head shot. */
export function lieFor(part: Part, random: () => number): number {
  if (part === 'head' || random() >= RISE.chance) return Infinity
  const [least, most] = RISE.after
  return least + (most - least) * random()
}

/** How a body lies: `up` is 1 flat on its back and -1 on its face, and
 * `heading` the way it will face when it stands, over its own feet. */
export function lying(hips: Vec, neck: Vec, left: Vec, right: Vec) {
  const s = [left[0] - right[0], left[1] - right[1], left[2] - right[2]]
  const u = [neck[0] - hips[0], neck[1] - hips[1], neck[2] - hips[2]]
  const out = [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]]
  return { up: out[1] / (Math.hypot(...out) || 1), heading: Math.atan2(-u[0], -u[2]) }
}

/** Where to stand it so the clip's hips, `back` metres behind its origin, start
 * on top of the body's own. Null if a wall would have to push it too far. */
export function footing(hips: Vec, heading: number, back: number): { x: number; z: number } | null {
  const x = hips[0] + Math.sin(heading) * back, z = hips[2] + Math.cos(heading) * back
  const cx = Math.min(HALL.x, Math.max(-HALL.x, x)), cz = Math.min(HALL.near, Math.max(HALL.far, z))
  return Math.hypot(cx - x, cz - z) > RISE.nudge ? null : { x: cx, z: cz }
}

/** Share of the fallen pose still showing this long into getting up. */
export function limpness(age: number): number {
  const t = Math.min(1, Math.max(0, age / RISE.settle))
  return 1 - t * t * (3 - 2 * t)
}

/** Marks one back on its feet in the same life, so its wounds stay open. */
export function markRisen(root: { userData: Record<string, unknown> }, risen: boolean) {
  root.userData.bodycamRisen = risen
}
export const hasRisen = (root: { userData: Record<string, unknown> }) => root.userData.bodycamRisen === true
