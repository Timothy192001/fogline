// How a body-shot zombie dies on its feet. The engine's ragdoll goes limp
// all at once, which is right for a head shot and nothing else. Here the
// muscles let go over most of a second: the back and neck hold, the knees
// sink under the weight and one leg goes before the other.
//
// Works on the ragdoll's own points and only ever changes their velocity, so
// the bones, floor and walls keep the last word. Metres and seconds, Y up.
// No three import, so node can test it.
export const LAST_LEGS = {
  /** Seconds before a leg has nothing left, shortest and longest. */
  hold: [1, 1.6],
  /** The weaker leg gives out this much sooner, as a share of the other. */
  uneven: [0.6, 0.9],
  /** Share of the body's weight two good legs still carry. */
  carry: 1,
  /** Arms drop well before the back does. */
  arms: 0.45,
  /** Pull back to the pose it was shot in, 1/s², and its damping, 1/s. */
  stiff: 260,
  damp: 14,
  /** Knees break forward, not back, m/s². */
  knees: 7,
  /** Lean of the hips over the feet (metres across per metre up) at which the
   * legs start to lose the weight, and have lost it. */
  tip: [0.45, 1.05],
  /** An ankle higher than this is in mid stride and carries nothing. */
  planted: [0.16, 0.3],
} as const

/** Places in the engine's list of points (engine/ragdoll.ts). */
export const POINT = {
  pelvis: 0, chest: 1, neck: 2, head: 3,
  left: { shoulder: 4, elbow: 5, hand: 6, hip: 10, knee: 11, ankle: 12, toe: 13 },
  right: { shoulder: 7, elbow: 8, hand: 9, hip: 14, knee: 15, ankle: 16, toe: 17 },
} as const

const P = POINT
/** Steps the engine takes per second. Its velocities are metres per step. */
const RATE = 60
const GRAVITY = 9.8

type Muscle = 'back' | 'arms' | 'left' | 'right'
/** Distances a living body keeps: back, neck, hips over knees, then limbs. */
const MUSCLES: readonly [a: number, b: number, muscle: Muscle, strength: number][] = [
  [P.pelvis, P.neck, 'back', 1], [P.pelvis, P.head, 'back', 0.6], [P.chest, P.head, 'back', 1],
  [P.left.shoulder, P.head, 'back', 0.6], [P.right.shoulder, P.head, 'back', 0.6],
  [P.left.shoulder, P.right.hip, 'back', 0.8], [P.right.shoulder, P.left.hip, 'back', 0.8],
  [P.chest, P.left.knee, 'left', 0.5], [P.chest, P.right.knee, 'right', 0.5],
  [P.left.hip, P.left.ankle, 'left', 0.6], [P.right.hip, P.right.ankle, 'right', 0.6],
  [P.left.shoulder, P.left.hand, 'arms', 0.5], [P.right.shoulder, P.right.hand, 'arms', 0.5],
  [P.left.hand, P.chest, 'arms', 0.3], [P.right.hand, P.chest, 'arms', 0.3],
]

export interface LastLegs {
  age: number
  /** Seconds each leg lasts. */
  left: number
  right: number
  /** The way it faced, as a unit vector along the floor. */
  fx: number
  fz: number
  rest: Float32Array
}

const mix = ([low, high]: readonly [number, number], t: number) => low + (high - low) * t
const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
const past = (value: number, [from, to]: readonly [number, number]) => ease((value - from) / (to - from))
const gap = (p: ArrayLike<number>, a: number, b: number) =>
  Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2])

/** From the pose it was shot in. A heading of 0 faces +Z. */
export function lastLegs(points: ArrayLike<number>, heading: number, random: () => number): LastLegs {
  const strong = mix(LAST_LEGS.hold, random()), weak = strong * mix(LAST_LEGS.uneven, random())
  const leftFirst = random() < 0.5
  return {
    age: 0, left: leftFirst ? weak : strong, right: leftFirst ? strong : weak,
    fx: Math.sin(heading), fz: Math.cos(heading),
    rest: Float32Array.from(MUSCLES, ([a, b]) => gap(points, a, b)),
  }
}

/** What is left in each muscle, 1 to 0. */
export function strength(o: LastLegs): Record<Muscle, number> {
  const left = 1 - ease(o.age / o.left), right = 1 - ease(o.age / o.right)
  const last = Math.max(o.left, o.right)
  return { left, right, back: 1 - ease(o.age / last), arms: 1 - ease(o.age / (last * LAST_LEGS.arms)) }
}

/** `now` and `was` are the ragdoll's points one engine step apart. Call before
 * the engine moves them on by `dt`. False once there is nothing left. */
export function failLegs(o: LastLegs, now: Float32Array, was: Float32Array, floor: number, dt: number): boolean {
  if (dt <= 0) return true
  o.age += dt
  if (o.age >= Math.max(o.left, o.right)) return false
  const L = LAST_LEGS, muscle = strength(o)
  /** Change a point's velocity by an acceleration held for dt. */
  const push = (i: number, x: number, y: number, z: number) => {
    const k = dt / RATE
    was[i * 3] -= x * k
    was[i * 3 + 1] -= y * k
    was[i * 3 + 2] -= z * k
  }

  // Equal and opposite, so a pose can never throw the body anywhere.
  MUSCLES.forEach(([a, b, name, part], i) => {
    const tone = muscle[name] * part
    const length = gap(now, a, b)
    if (tone <= 0 || length < 1e-4) return
    const along = [0, 1, 2].map(k => (now[b * 3 + k] - now[a * 3 + k]) / length)
    const speed = RATE * along.reduce((sum, n, k) =>
      sum + n * (now[b * 3 + k] - was[b * 3 + k] - now[a * 3 + k] + was[a * 3 + k]), 0)
    const pull = tone * (L.stiff * (length - o.rest[i]) + L.damp * speed) / 2
    push(a, along[0] * pull, along[1] * pull, along[2] * pull)
    push(b, -along[0] * pull, -along[1] * pull, -along[2] * pull)
  })

  // Each leg carries its own half while its shoe is down and the hips are
  // over it. Losing one first is what turns the body as it sinks.
  const carried = (side: 'left' | 'right') => {
    const { hip, ankle } = P[side]
    const up = now[hip * 3 + 1] - now[ankle * 3 + 1]
    if (up <= 0.05) return 0
    const across = Math.hypot(now[hip * 3] - now[ankle * 3], now[hip * 3 + 2] - now[ankle * 3 + 2])
    return muscle[side] * (1 - past(now[ankle * 3 + 1] - floor, L.planted)) * (1 - past(across / up, L.tip))
  }
  const left = carried('left'), right = carried('right')
  const lift = GRAVITY * L.carry
  for (const i of [P.pelvis, P.chest, P.neck, P.head]) push(i, 0, lift * (left + right) / 2, 0)
  for (const [side, load] of [['left', left], ['right', right]] as const) {
    const { shoulder, elbow, hand, hip, knee } = P[side]
    for (const i of [shoulder, elbow, hand, hip]) push(i, 0, lift * load, 0)
    const drive = L.knees * load
    push(knee, o.fx * drive, lift * load, o.fz * drive)
  }
  return true
}
