// How a body falls once it goes limp. The engine's ragdoll joins its points with
// sticks, which say how far a body may fold but not which way. Left at that,
// shins swing up in front of the thighs, elbows turn inside out, and the chest
// folds flat on the legs. This is the same step with joints that stop where a
// person's do. Metres, radians and seconds. No three import, so node can test it.

/** Radius of each point in the engine ragdoll's list (PTS in engine/ragdoll.ts):
 * pelvis, chest, neck, head, both arms, then both legs. */
export const RADII = [
  0.11, 0.12, 0.07, 0.1, 0.06, 0.05, 0.04, 0.06, 0.05, 0.04, 0.08, 0.06, 0.05, 0.03, 0.08, 0.06, 0.05, 0.03,
] as const
const PELVIS = 0, CHEST = 1, NECK = 2, HEAD = 3
const ARM = { l: [4, 5, 6], r: [7, 8, 9] } as const
const LEG = { l: [10, 11, 12, 13], r: [14, 15, 16, 17] } as const

export type Vec = readonly [number, number, number]
/** Two points, how hard they are held, and 1 if they may drift apart. */
export type Stick = readonly [a: number, b: number, stiffness: number, mode: number]

export interface Joint {
  /** The bone whose turn at the start says which way this folds. */
  bone: string
  /** Whether it hangs from the hips or the chest. */
  block: 'hips' | 'chest'
  /** Two points along the part it hangs from, nearer one last. */
  from: readonly [number, number]
  at: number
  /** What hangs from the joint, nearest first. */
  moves: readonly number[]
  /** Bend allowed either side of straight, and across. */
  least: number
  most: number
  across: number
}

type Side = 'l' | 'r'
const elbow = (s: Side): Joint => ({
  bone: `upperarm_${s}`, block: 'chest', from: [ARM[s][0], ARM[s][1]], at: ARM[s][1], moves: [ARM[s][2]], least: 0, most: 2.4, across: 0.5,
})
const knee = (s: Side): Joint => ({
  bone: `thigh_${s}`, block: 'hips', from: [LEG[s][0], LEG[s][1]], at: LEG[s][1], moves: LEG[s].slice(2), least: 0, most: 2.3, across: 0.25,
})
const hip = (s: Side): Joint => ({
  bone: 'pelvis', block: 'hips', from: [CHEST, PELVIS], at: LEG[s][0], moves: LEG[s].slice(1), least: -0.3, most: 1.6, across: 0.65,
})
const SHOULDERS = [NECK, HEAD, ...ARM.l, ...ARM.r]
export const JOINTS: readonly Joint[] = [
  { bone: 'pelvis', block: 'hips', from: [PELVIS, CHEST], at: CHEST, moves: SHOULDERS, least: -0.35, most: 0.7, across: 0.4 },
  hip('l'), hip('r'), knee('l'), knee('r'), elbow('l'), elbow('r'),
  { bone: 'spine_03', block: 'chest', from: [CHEST, NECK], at: NECK, moves: [HEAD], least: -0.6, most: 0.8, across: 0.6 },
]

export const LIMP = {
  iterations: 12,
  /** Share of a joint's error put right each time round. */
  stiffness: 0.5,
  /** How far the shoulders may turn from square with the hips. */
  twist: 0.7,
  /** Grip of the floor each time round. Less than glue, so a limb slides out
   * from under a body where it would otherwise prop it up. */
  friction: 0.1,
  /** Speed a body loses per step once it all lies on the floor. */
  drag: 0.12,
  /** Height of the hips and chest over the floor once they are down. */
  low: 0.26,
  /** Seconds from there until it starts to come to rest, and until it has. */
  settle: [0.25, 1.1],
  /** The same from the shot, for one that is left propped on something. */
  latest: [1.9, 2.9],
} as const

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const between = (p: Float32Array, a: number, b: number): Vec => [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]]
function unit(a: Vec): Vec {
  const d = Math.hypot(...a) || 1
  return [a[0] / d, a[1] / d, a[2] / d]
}
/** What is left of `a` square to a unit vector. */
function square(a: Vec, to: Vec): Vec {
  const k = dot(a, to)
  return unit([a[0] - k * to[0], a[1] - k * to[1], a[2] - k * to[2]])
}

/** Left, up and front of the hips or the chest, as the engine poses them. */
type Frame = readonly [Vec, Vec, Vec]
function frame(p: Float32Array, block: Joint['block']): Frame {
  const [up, across] = block === 'hips' ? [between(p, PELVIS, CHEST), between(p, LEG.r[0], LEG.l[0])]
    : [between(p, CHEST, NECK), between(p, ARM.r[0], ARM.l[0])]
  const y = unit(up), z = unit(cross(across, y))
  return [cross(y, z), y, z]
}
const inside = (f: Frame, v: Vec): Vec => [dot(v, f[0]), dot(v, f[1]), dot(v, f[2])]
const outside = (f: Frame, v: Vec): Vec => [0, 1, 2].map(k => v[0] * f[0][k] + v[1] * f[1][k] + v[2] * f[2][k]) as unknown as Vec

/** The nearer end of the range, going round whichever way is shorter. */
export function nearest(bend: number, least: number, most: number): number {
  if (bend >= least && bend <= most) return bend
  const under = (least - bend + 2 * Math.PI) % (2 * Math.PI), over = (bend - most + 2 * Math.PI) % (2 * Math.PI)
  return under < over ? least : most
}

/** A joint of one body, with its fold kept relative to the hips or chest. */
interface Held { joint: Joint; fold: Vec; along: Vec; least: number; most: number; across: number }

/** Where the lower part points, against the way the upper part folds. */
function reading(p: Float32Array, { joint, fold, along }: Pick<Held, 'joint' | 'fold' | 'along'>, f: Frame) {
  const down = unit(between(p, ...joint.from)), limb = unit(between(p, joint.at, joint.moves[0]))
  let front = outside(f, fold)
  if (joint.at !== NECK && joint.bone !== 'pelvis') {
    // The skin of a limb swings from where its block would carry it.
    const was = outside(f, along), k = dot(was, down)
    if (k > -0.999) {
      const sum = dot(front, was) + dot(front, down), w = 2 * dot(front, was)
      front = front.map((v, i) => v - sum / (1 + k) * (was[i] + down[i]) + w * down[i]) as unknown as Vec
    }
  }
  front = square(front, down)
  const side = cross(down, front)
  return { down, front, side, limb, bend: Math.atan2(dot(limb, front), dot(limb, down)), aside: Math.asin(clamp(dot(limb, side), -1, 1)) }
}

/** Turn `moves` about a joint by a unit axis, then take the whole body's own
 * drift and spin back out of the change. What is left only works between the
 * two sides, so a limb leaning on its stop can never throw the body about. */
function turn(p: Float32Array, at: number, moves: readonly number[], axis: Vec, angle: number) {
  const count = p.length / 3, c = Math.cos(angle) - 1, s = Math.sin(angle)
  const change = new Float64Array(p.length), centre = [0, 0, 0], drift = [0, 0, 0]
  for (let j = 0; j < p.length; j++) centre[j % 3] += p[j] / count
  for (const i of moves) {
    const r = between(p, at, i), k = dot(r, axis), t = cross(axis, r)
    for (let n = 0; n < 3; n++) {
      const d = c * (r[n] - k * axis[n]) + s * t[n]
      change[i * 3 + n] = d
      drift[n] += d / count
    }
  }
  // Spin = inertia tensor's inverse times the angular momentum, all about the centre.
  let xx = 1e-6, yy = 1e-6, zz = 1e-6, xy = 0, yz = 0, zx = 0, lx = 0, ly = 0, lz = 0
  for (let j = 0; j < p.length; j += 3) {
    const x = p[j] - centre[0], y = p[j + 1] - centre[1], z = p[j + 2] - centre[2]
    xx += y * y + z * z; yy += z * z + x * x; zz += x * x + y * y
    xy -= x * y; yz -= y * z; zx -= z * x
    lx += y * change[j + 2] - z * change[j + 1]
    ly += z * change[j] - x * change[j + 2]
    lz += x * change[j + 1] - y * change[j]
  }
  const row = [xx, xy, zx] as const, two = [xy, yy, yz] as const, three = [zx, yz, zz] as const
  const a = cross(two, three), b = cross(three, row), d = cross(row, two), whole = dot(row, a)
  const spin = [0, 1, 2].map(n => (a[n] * lx + b[n] * ly + d[n] * lz) / whole) as unknown as Vec
  for (let j = 0; j < p.length; j += 3) {
    const carried = cross(spin, [p[j] - centre[0], p[j + 1] - centre[1], p[j + 2] - centre[2]])
    for (let n = 0; n < 3; n++) change[j + n] -= drift[n] + carried[n]
  }
  for (let j = 0; j < p.length; j++) p[j] += change[j]
}

/** From the hips round to the shoulders, about the spine. */
export function waist(p: Float32Array): number {
  const spine = unit(between(p, PELVIS, CHEST))
  const h = square(between(p, LEG.r[0], LEG.l[0]), spine), s = square(between(p, ARM.r[0], ARM.l[0]), spine)
  return Math.atan2(dot(cross(h, s), spine), dot(h, s))
}

/** 1 before a span of time, easing to 0 by the end of it. */
function left(time: number, [from, to]: readonly [number, number]) {
  const t = clamp((time - from) / (to - from), 0, 1)
  return 1 - t * t * (3 - 2 * t)
}

export class LimpBody {
  private readonly held: Held[] = []
  private twist: number = LIMP.twist
  private age = 0
  private lain = 0

  /** `folds` are directions in the world at the moment the body goes limp, by
   * bone: the front of the hips and chest, and the way each knee and elbow
   * bends. A joint that is already past its stop keeps the room it has. */
  constructor(p: Float32Array, folds: ReadonlyMap<string, Vec>) {
    for (const joint of JOINTS) {
      const way = folds.get(joint.bone)
      if (!way) continue
      const f = frame(p, joint.block)
      const part = { joint, fold: inside(f, way), along: inside(f, unit(between(p, ...joint.from))) }
      const { bend, aside } = reading(p, part, f)
      this.held.push({
        ...part, least: Math.min(joint.least, bend), most: Math.max(joint.most, bend), across: Math.max(joint.across, Math.abs(aside)),
      })
    }
    this.twist = Math.max(this.twist, Math.abs(waist(p)))
  }

  /** How far each joint is past its stop, in radians. */
  strain(p: Float32Array): number[] {
    return this.held.map(o => {
      const { bend, aside } = reading(p, o, frame(p, o.joint.block))
      const past = Math.abs(nearest(bend, o.least, o.most) - bend)
      return Math.max(Math.min(past, 2 * Math.PI - past), Math.abs(aside) - o.across)
    })
  }

  private hold(p: Float32Array) {
    for (const o of this.held) {
      const { down, front, side, limb, bend, aside } = reading(p, o, frame(p, o.joint.block))
      const b = nearest(bend, o.least, o.most), a = clamp(aside, -o.across, o.across)
      if (b === bend && a === aside) continue
      const u = Math.cos(a) * Math.cos(b), v = Math.cos(a) * Math.sin(b), w = Math.sin(a)
      const to = [0, 1, 2].map(k => u * down[k] + v * front[k] + w * side[k]) as unknown as Vec
      const axis = cross(limb, to), sin = Math.hypot(...axis)
      if (sin > 1e-5) turn(p, o.joint.at, o.joint.moves, unit(axis), LIMP.stiffness * Math.atan2(sin, dot(limb, to)))
    }
    const wrung = waist(p), back = clamp(wrung, -this.twist, this.twist) - wrung
    if (back) turn(p, CHEST, SHOULDERS, unit(between(p, PELVIS, CHEST)), LIMP.stiffness * back)
  }

  /** One step of `h` seconds. `now` and `last` are xyz for each point, a step
   * apart. Returns the furthest any coordinate moved. */
  step(now: Float32Array, last: Float32Array, sticks: readonly Stick[], lengths: ArrayLike<number>, h: number, ground: (x: number, z: number) => number,
    world: { gravity: number; damp: number; shortest: number }): number {
    const floor = RADII.map((_, i) => ground(now[i * 3], now[i * 3 + 2]))
    const down = RADII.filter((radius, i) => now[i * 3 + 1] < floor[i] + radius + 0.02).length
    const keep = world.damp * (1 - LIMP.drag * down / RADII.length)
    let before = 0, after = 0
    for (let j = 0; j < now.length; j++) {
      const speed = (now[j] - last[j]) * keep - (j % 3 === 1 ? world.gravity * h * h : 0)
      last[j] = now[j]
      now[j] += speed
      before += speed * speed
    }
    for (let round = 0; round < LIMP.iterations; round++) {
      this.hold(now)
      sticks.forEach(([a, b, stiffness, mode], s) => {
        const d = between(now, a, b), long = Math.hypot(...d) || 1e-6
        const want = mode === 1 ? lengths[s] * world.shortest : lengths[s]
        if (mode === 1 && long >= want) return
        const f = (long - want) / long * 0.5 * stiffness
        for (let k = 0; k < 3; k++) {
          now[a * 3 + k] += d[k] * f
          now[b * 3 + k] -= d[k] * f
        }
      })
      RADII.forEach((radius, i) => {
        const j = i * 3, low = floor[i] + radius
        if (now[j + 1] >= low) return
        now[j + 1] = low
        last[j + 1] = Math.min(last[j + 1], low + (last[j + 1] - low) * 0.2)
        last[j] += (now[j] - last[j]) * LIMP.friction
        last[j + 2] += (now[j + 2] - last[j + 2]) * LIMP.friction
      })
    }
    // Bones, joints and floor can only take speed out of a body. What the
    // corrections above seem to add would have it hopping about.
    for (let j = 0; j < now.length; j++) after += (now[j] - last[j]) ** 2
    const slow = after > before ? Math.sqrt(before / after) : 1
    // Then nothing is left to move it. Ease out, or it would never quite lie still.
    this.age += h
    if ([PELVIS, CHEST].every(i => now[i * 3 + 1] < floor[i] + LIMP.low)) this.lain += h
    const life = Math.min(left(this.lain, LIMP.settle), left(this.age, LIMP.latest))
    let moved = 0
    for (let j = 0; j < now.length; j++) {
      const change = (now[j] - last[j]) * life
      now[j] = last[j] + change
      last[j] = now[j] - change * slow
      moved = Math.max(moved, Math.abs(change))
    }
    return moved
  }
}
