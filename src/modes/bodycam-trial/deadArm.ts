// A zombie's arm once a bullet has been through it. Nothing holds it up, so it
// drops, swings with the body and knocks against the ribs. Metres, seconds and
// world space. No three import, so node can test it.
export const DEAD_ARM = {
  gravity: 9.8,
  drag: 3, // per second, so a swing dies away in a stride or two
  step: 1 / 120,
  crook: 0.14, // the elbow never quite straightens, and never bends back
  ribs: 0.2, // radius the arm rests against
  elbowKick: 1.5, // speed the bullet gives each joint
  wristKick: 3.2,
  // Fastest each joint swings past the shoulder. A charge stops dead at the
  // player, and an arm thrown up over the head by it would look alive.
  elbowMost: 1.5,
  wristMost: 2.5,
  slump: 0.16, // radians the empty shoulder drops
  slower: 1.3, // swipes take this much longer with one arm
} as const

type Triple = [number, number, number]
type Point = readonly [number, number, number]

export interface DeadArm {
  shoulder: Triple
  elbow: Triple
  wrist: Triple
  /** Velocities. */
  ve: Triple
  vw: Triple
  upper: number
  fore: number
  /** Least bend the elbow has right now. It starts from the pose it was shot in. */
  crook: number
}

/** What the arm hangs from and against this frame. */
export interface Hanger {
  shoulder: Point
  /** Unit vector to the body's own right. */
  right: Point
  /** Ends of the trunk. */
  hips: Point
  chest: Point
}

const D = DEAD_ARM
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: Point, b: Point): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Point, b: Point): Triple =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const push = (p: Triple, way: Point, by: number) => { for (let i = 0; i < 3; i++) p[i] += way[i] * by }

/** The part of a bullet's push that swings a bone, and not the part that runs
 * down its length: that would only fold the arm up. */
function knock(from: Point, to: Point, way: Point, speed: number): Triple {
  const bone = sub(to, from), along = dot(bone, way) / (dot(bone, bone) || 1)
  return [0, 1, 2].map(i => (way[i] - bone[i] * along) * speed) as Triple
}

/** Goes dead wherever the arm is now, knocked along `way` by the bullet. */
export function dropArm(shoulder: Point, elbow: Point, wrist: Point, way: Point): DeadArm {
  return {
    shoulder: [...shoulder], elbow: [...elbow], wrist: [...wrist],
    ve: knock(shoulder, elbow, way, D.elbowKick), vw: knock(elbow, wrist, way, D.wristKick),
    upper: Math.hypot(...sub(elbow, shoulder)), fore: Math.hypot(...sub(wrist, elbow)), crook: NaN,
  }
}

/** Brings `p` to `length` from a joint that does not give. */
function tie(p: Triple, to: Point, length: number) {
  const d = sub(p, to), far = Math.hypot(...d)
  if (far > 1e-6) push(p, d, length / far - 1)
}

function clearRibs(p: Triple, { hips, chest }: Hanger) {
  const trunk = sub(chest, hips), from = sub(p, hips)
  const t = Math.min(1, Math.max(0, dot(from, trunk) / (dot(trunk, trunk) || 1)))
  const out = sub(from, [trunk[0] * t, trunk[1] * t, trunk[2] * t]), near = Math.hypot(...out)
  if (near < D.ribs && near > 1e-6) push(p, out, D.ribs / near - 1)
}

/** How far the hand is folded toward the front of the arm, as a share of the
 * forearm, and which way that is. An arm held straight out to the side has none. */
function fold(a: DeadArm, right: Point) {
  const along = sub(a.elbow, a.shoulder), front = cross(right, along), size = Math.hypot(...front)
  if (size < 0.2 * a.upper) return null
  return { front, size, bend: dot(sub(a.wrist, a.elbow), front) / size / a.fore }
}

/** An elbow is a hinge. It never bends back. */
function hinge(a: DeadArm, right: Point) {
  const now = fold(a, right)
  if (now && now.bend < a.crook) push(a.wrist, now.front, (a.crook - now.bend) * a.fore / now.size)
}

/** Holds a joint's speed, as seen from the shoulder, to `most`. */
function calm(v: Triple, carried: Point, most: number) {
  const own = sub(v, carried), speed = Math.hypot(...own)
  if (speed > most) push(v, own, most / speed - 1)
}

export function swingArm(a: DeadArm, hanger: Hanger, dt: number) {
  if (dt <= 0) return
  const steps = Math.ceil(dt / D.step - 1e-6), h = dt / steps, keep = Math.exp(-D.drag * h)
  // Ease a straight or badly posed elbow into its bend. Forcing it there in one
  // step would fling the hand up.
  if (Number.isNaN(a.crook)) a.crook = Math.min(D.crook, fold(a, hanger.right)?.bend ?? 0)
  const start: Triple = [...a.shoulder], travel = sub(hanger.shoulder, start)
  const carried: Triple = [travel[0] / dt, travel[1] / dt, travel[2] / dt]
  for (let n = 1; n <= steps; n++) {
    a.crook += (D.crook - a.crook) * (1 - Math.exp(-5 * h))
    a.shoulder = [...start]
    push(a.shoulder, travel, n / steps)
    const elbow: Triple = [...a.elbow], wrist: Triple = [...a.wrist]
    a.ve[1] -= D.gravity * h
    a.vw[1] -= D.gravity * h
    calm(a.ve, carried, D.elbowMost)
    calm(a.vw, carried, D.wristMost)
    push(a.elbow, a.ve, h)
    push(a.wrist, a.vw, h)
    for (let i = 0; i < 5; i++) {
      // The forearm's weight pulls on the upper arm as well.
      const link = sub(a.wrist, a.elbow), far = Math.hypot(...link) || 1
      const pull = 0.4 * (1 - a.fore / far)
      push(a.elbow, link, pull)
      clearRibs(a.elbow, hanger)
      tie(a.elbow, a.shoulder, a.upper)
      clearRibs(a.wrist, hanger)
      hinge(a, hanger.right)
      tie(a.wrist, a.elbow, a.fore)
    }
    for (let i = 0; i < 3; i++) {
      a.ve[i] = (a.elbow[i] - elbow[i]) / h * keep
      a.vw[i] = (a.wrist[i] - wrist[i]) / h * keep
    }
  }
}
