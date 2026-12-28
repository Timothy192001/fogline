// Bodycam Trial zombies: articulated Verlet ragdoll for the death crumple. Pure (no three, no DOM).
//
// Eighteen weighted points (zombieRig.ts POINTS) joined by bone-length sticks, rigid braces through the hips
// and ribcage, and one-way braces that stop elbows, knees and the neck folding through themselves. Knees
// may only bend forward. The body starts limp on the frame of the killing shot with the momentum it had
// plus a buckle (knees forward, weight dropping) and the bullet's push, so it crumples rather than toppling
// like a plank. The world is a floor-height query plus vertical wall planes: stairs come through the floor
// query, and a riser too tall to be stepped is treated as a wall so a limb rests against it.
import { P, POINTS, POINT_COUNT } from './zombieRig.ts'

export const RAGDOLL = {
  gravity: 9.81,
  /** Velocity kept per 1/60 s step (air drag and joint friction). */
  damp: 0.988,
  /** Ground friction (0 = ice, 1 = glue) and the share of a downward bounce kept. */
  friction: 0.62,
  bounce: 0.12,
  iterations: 8,
  step: 1 / 60,
  /** Extra downward pull on the core for the first instant: the legs give out under its weight. */
  slump: 14,
  slumpTime: 0.22,
  /** A floor more than this above a point it was not already over is a riser/wall, not a surface. */
  riser: 0.11,
  /** Asleep once nothing moved more than `still` m per step for `sleepAfter` s; never longer than `life`.
   *  (A point resting on the floor buzzes by about g*h^2 = 2.7 mm per step under Verlet; that is not motion.) */
  still: 0.0035,
  /** After this long, extra damping bleeds the last energy away (cloth and flesh soaking up the fall). */
  settleAfter: 1.1,
  sleepAfter: 0.45,
  life: 5,
  /** Hit push (m/s at strength 1) and how far from the hit point it spreads (m). */
  kick: 2.4,
  spread: 0.35,
}

/** A vertical wall: free space where nx*x + nz*z >= d. Only near (cx, cz), within `reach` along it. */
export interface Wall { nx: number; nz: number; d: number; cx: number; cz: number; reach: number }
export interface RagdollWorld {
  /** Height of the highest surface under (x, z) that is not far above y (a step or the floor). */
  floor(x: number, y: number, z: number): number
  walls: readonly Wall[]
}

export interface RagdollStart {
  /** POINT_COUNT * 3 world positions (posedPoints()). */
  points: ArrayLike<number>
  /** Body momentum (m/s). */
  vx: number
  vy?: number
  vz: number
  /** Facing (unit, horizontal) for the knee buckle. */
  fx: number
  fz: number
  /** 0..1 how much the knees fold forward and the body drops straight down. */
  buckle?: number
  hit?: { x: number; y: number; z: number; dx: number; dy: number; dz: number; strength: number }
}

// [a, b, stiffness, min] min 0 = keep length; otherwise it may lengthen but not shorten below min * start length
type Stick = [number, number, number, number]
const S = (a: keyof typeof P, b: keyof typeof P, k = 1, min = 0): Stick => [P[a], P[b], k, min]
const M = 0.42
export const STICKS: readonly Stick[] = [
  // bones
  S('pelvis', 'chest'), S('chest', 'neck'), S('neck', 'headTop'),
  S('shoulderL', 'elbowL'), S('elbowL', 'handL'), S('shoulderR', 'elbowR'), S('elbowR', 'handR'),
  S('hipL', 'kneeL'), S('kneeL', 'ankleL'), S('ankleL', 'toeL'), S('kneeL', 'toeL'),
  S('hipR', 'kneeR'), S('kneeR', 'ankleR'), S('ankleR', 'toeR'), S('kneeR', 'toeR'),
  // ribcage and shoulder girdle as one block
  S('chest', 'shoulderL'), S('chest', 'shoulderR'), S('shoulderL', 'shoulderR'),
  S('neck', 'shoulderL'), S('neck', 'shoulderR'),
  // pelvis as one block
  S('pelvis', 'hipL'), S('pelvis', 'hipR'), S('hipL', 'hipR'),
  // the back bends and twists a little but does not fold flat or twist right round
  S('chest', 'hipL', 0.4), S('chest', 'hipR', 0.4),
  S('shoulderL', 'hipR', 0.25, M), S('shoulderR', 'hipL', 0.25, M), S('pelvis', 'neck', 0.5, M),
  S('shoulderL', 'hipL', 0.2, M), S('shoulderR', 'hipR', 0.2, M),
  // the head nods and lolls but neither sinks into the chest nor folds back over the shoulders
  S('chest', 'headTop', 0.6, 0.78), S('pelvis', 'headTop', 0.5, 0.8),
  S('shoulderL', 'headTop', 0.3, 0.62), S('shoulderR', 'headTop', 0.3, 0.62),
  // elbows and knees fold but not through the limb
  S('shoulderL', 'handL', 0.5, M), S('shoulderR', 'handR', 0.5, M),
  S('hipL', 'ankleL', 0.5, M), S('hipR', 'ankleR', 0.5, M),
]

const RADIUS = POINTS.map(p => p[3] as number)
/** Point masses (inverse weights): the trunk is heavy, hands and toes light. */
const INV = POINTS.map(([n]) => n === 'pelvis' || n === 'chest' ? 0.6 : n.startsWith('hand') || n.startsWith('toe') ? 1.6 : 1)
const CORE = new Set<number>([P.pelvis, P.chest, P.neck, P.hipL, P.hipR, P.shoulderL, P.shoulderR])
const KNEES = [[P.hipL, P.kneeL, P.ankleL], [P.hipR, P.kneeR, P.ankleR]] as const
const UPPER = new Set<number>([P.chest, P.neck, P.headTop, P.shoulderL, P.shoulderR, P.elbowL, P.elbowR, P.handL, P.handR])

export class ZombieRagdoll {
  readonly p = new Float64Array(POINT_COUNT * 3)
  readonly o = new Float64Array(POINT_COUNT * 3)
  private readonly len = new Float64Array(STICKS.length)
  private acc = 0
  private stillFor = 0
  t = 0
  awake = true
  private world: RagdollWorld

  constructor(start: RagdollStart, world: RagdollWorld) {
    this.world = world
    const p = this.p, o = this.o, h = RAGDOLL.step
    p.set(Array.from(start.points).slice(0, POINT_COUNT * 3))
    for (let i = 0; i < STICKS.length; i++) {
      const [a, b] = STICKS[i]
      this.len[i] = Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2])
    }
    const buckle = start.buckle ?? 0.7
    const v = [0, 0, 0]
    for (let i = 0; i < POINT_COUNT; i++) {
      v[0] = start.vx
      v[1] = start.vy ?? 0
      v[2] = start.vz
      // Knees shoot forward and the trunk drops: the body folds where it stands.
      if (i === P.kneeL || i === P.kneeR) {
        v[0] += start.fx * 1.1 * buckle
        v[2] += start.fz * 1.1 * buckle
        v[1] -= 0.6 * buckle
      } else if (CORE.has(i) || i === P.headTop) v[1] -= 1.1 * buckle
      const hit = start.hit
      if (hit) {
        const d = Math.hypot(p[i * 3] - hit.x, p[i * 3 + 1] - hit.y, p[i * 3 + 2] - hit.z)
        const w = Math.exp(-(d * d) / (RAGDOLL.spread * RAGDOLL.spread)) * RAGDOLL.kick * hit.strength * INV[i]
        const upper = UPPER.has(i) ? 1 : 0.4
        v[0] += hit.dx * w * upper
        v[1] += hit.dy * w * upper * 0.5
        v[2] += hit.dz * w * upper
      }
      for (let k = 0; k < 3; k++) o[i * 3 + k] = p[i * 3 + k] - v[k] * h
    }
  }

  /** Advance with fixed steps. Returns whether it is still awake. */
  update(dt: number): boolean {
    if (!this.awake) return false
    this.acc = Math.min(this.acc + dt, RAGDOLL.step * 4)
    let moved = 0, steps = 0
    while (this.acc >= RAGDOLL.step) {
      moved = Math.max(moved, this.step(RAGDOLL.step))
      this.acc -= RAGDOLL.step
      this.t += RAGDOLL.step
      steps++
    }
    if (steps) this.stillFor = moved < RAGDOLL.still ? this.stillFor + steps * RAGDOLL.step : 0
    if (this.t > RAGDOLL.life || (this.t > 0.6 && this.stillFor > RAGDOLL.sleepAfter)) this.awake = false
    return this.awake
  }

  /** Run it to rest at once (bodies already lying there when the level starts). */
  settle(seconds = RAGDOLL.life): void {
    for (let t = 0; t < seconds && this.awake; t += RAGDOLL.step) this.update(RAGDOLL.step)
    this.awake = false
  }

  /** A shot into the body: push the nearest point (and wake it). */
  nudge(x: number, y: number, z: number, dx: number, dy: number, dz: number, strength = 1): number {
    let best = 0, bd = Infinity
    for (let i = 0; i < POINT_COUNT; i++) {
      const d = (this.p[i * 3] - x) ** 2 + (this.p[i * 3 + 1] - y) ** 2 + (this.p[i * 3 + 2] - z) ** 2
      if (d < bd) { bd = d; best = i }
    }
    const k = RAGDOLL.kick * 0.8 * strength * INV[best] * RAGDOLL.step
    this.o[best * 3] -= dx * k
    this.o[best * 3 + 1] -= dy * k * 0.4 + k * 0.35 // the body jumps a little under the impact
    this.o[best * 3 + 2] -= dz * k
    this.awake = true
    this.stillFor = 0
    this.t = Math.min(this.t, RAGDOLL.slumpTime + 0.3) // fresh dynamics, no second slump
    return best
  }

  /** Longest stick stretch/compression relative to its rest length (for tests). */
  strain(): number {
    let worst = 0
    for (let i = 0; i < STICKS.length; i++) {
      const [a, b, , min] = STICKS[i]
      if (min) continue
      const d = Math.hypot(this.p[b * 3] - this.p[a * 3], this.p[b * 3 + 1] - this.p[a * 3 + 1], this.p[b * 3 + 2] - this.p[a * 3 + 2])
      worst = Math.max(worst, Math.abs(d - this.len[i]) / this.len[i])
    }
    return worst
  }

  private step(h: number): number {
    const p = this.p, o = this.o, R = RAGDOLL
    const slump = this.t < R.slumpTime ? R.slump * (1 - this.t / R.slumpTime) : 0
    const damp = R.damp * (this.t > R.settleAfter ? Math.max(0.82, 1 - (this.t - R.settleAfter) * 0.12) : 1)
    for (let i = 0; i < POINT_COUNT; i++) {
      const j = i * 3
      const g = R.gravity + (CORE.has(i) ? slump : 0)
      for (let k = 0; k < 3; k++) {
        const x = p[j + k]
        const v = (x - o[j + k]) * damp
        o[j + k] = x
        p[j + k] = x + v - (k === 1 ? g * h * h : 0)
      }
    }
    for (let it = 0; it < R.iterations; it++) {
      this.sticks()
      this.knees()
      this.collide()
    }
    let moved = 0
    for (let j = 0; j < p.length; j++) moved = Math.max(moved, Math.abs(p[j] - o[j]))
    return moved
  }

  private sticks() {
    const p = this.p
    for (let s = 0; s < STICKS.length; s++) {
      const [a, b, k, min] = STICKS[s]
      const ax = a * 3, bx = b * 3
      const dx = p[bx] - p[ax], dy = p[bx + 1] - p[ax + 1], dz = p[bx + 2] - p[ax + 2]
      const d = Math.hypot(dx, dy, dz) || 1e-6
      const L = this.len[s]
      if (min && d >= L * min) continue
      const want = min ? L * min : L
      const wa = INV[a], wb = INV[b], sum = wa + wb
      const f = ((d - want) / d) * k
      p[ax] += dx * f * wa / sum; p[ax + 1] += dy * f * wa / sum; p[ax + 2] += dz * f * wa / sum
      p[bx] -= dx * f * wb / sum; p[bx + 1] -= dy * f * wb / sum; p[bx + 2] -= dz * f * wb / sum
    }
  }

  /** Knees bend forward only: the knee stays on the front side of its hip-ankle line, where "front" is
   *  (hip -> ankle) x (hip side axis), the hinge's own frame (independent of how the trunk is folded). */
  private knees() {
    const p = this.p
    const sx = p[P.hipL * 3] - p[P.hipR * 3], sy = p[P.hipL * 3 + 1] - p[P.hipR * 3 + 1], sz = p[P.hipL * 3 + 2] - p[P.hipR * 3 + 2]
    for (const [hip, knee, ankle] of KNEES) {
      const ax = p[ankle * 3] - p[hip * 3], ay = p[ankle * 3 + 1] - p[hip * 3 + 1], az = p[ankle * 3 + 2] - p[hip * 3 + 2]
      let fx = ay * sz - az * sy, fy = az * sx - ax * sz, fz = ax * sy - ay * sx
      const fl = Math.hypot(fx, fy, fz)
      // Leg splayed along the hip axis: the hinge direction is ill-defined, leave it to the sticks.
      if (fl < 0.35 * Math.hypot(ax, ay, az) * Math.hypot(sx, sy, sz)) continue
      fx /= fl; fy /= fl; fz /= fl
      const mx = p[hip * 3] + ax / 2, my = p[hip * 3 + 1] + ay / 2, mz = p[hip * 3 + 2] + az / 2
      const ahead = (p[knee * 3] - mx) * fx + (p[knee * 3 + 1] - my) * fy + (p[knee * 3 + 2] - mz) * fz
      if (ahead >= -0.005) continue
      // Gentle and capped per iteration: a hard snap here pumps energy into the legs.
      const c = Math.min(0.015, -ahead * 0.5)
      p[knee * 3] += fx * c * 0.66; p[knee * 3 + 1] += fy * c * 0.66; p[knee * 3 + 2] += fz * c * 0.66
      for (const e of [hip, ankle]) {
        p[e * 3] -= fx * c * 0.17; p[e * 3 + 1] -= fy * c * 0.17; p[e * 3 + 2] -= fz * c * 0.17
      }
    }
  }

  private collide() {
    const p = this.p, o = this.o, R = RAGDOLL, w = this.world
    // Friction is a per-step loss; spread it over the solver iterations.
    const fr = 1 - Math.pow(1 - R.friction, 1 / R.iterations)
    for (let i = 0; i < POINT_COUNT; i++) {
      const j = i * 3, r = RADIUS[i]
      // Walls first, so a limb thrown against one slides down it instead of through.
      for (const wall of w.walls) {
        const along = (p[j] - wall.cx) * -wall.nz + (p[j + 2] - wall.cz) * wall.nx
        if (Math.abs(along) > wall.reach) continue
        const gap = wall.nx * p[j] + wall.nz * p[j + 2] - wall.d - r
        if (gap >= 0) continue
        p[j] -= wall.nx * gap
        p[j + 2] -= wall.nz * gap
        // Friction along the wall face, and none of the velocity into it survives.
        const vx = p[j] - o[j], vz = p[j + 2] - o[j + 2]
        const vn = vx * wall.nx + vz * wall.nz
        const tx = vx - vn * wall.nx, tz = vz - vn * wall.nz
        o[j] = p[j] - tx * (1 - fr * 0.5) - Math.max(0, vn) * wall.nx
        o[j + 2] = p[j + 2] - tz * (1 - fr * 0.5) - Math.max(0, vn) * wall.nz
        o[j + 1] += (p[j + 1] - o[j + 1]) * fr * 0.3
      }
      const g = w.floor(p[j], p[j + 1], p[j + 2]) + r
      if (p[j + 1] >= g) continue
      // Came in sideways from lower ground into something tall: a stair riser or skirting. Stop the
      // horizontal move instead of popping the point up on top of it.
      if (g - p[j + 1] > R.riser && w.floor(o[j], o[j + 1], o[j + 2]) + r < g - R.riser * 0.5) {
        p[j] = o[j]
        p[j + 2] = o[j + 2]
        continue
      }
      p[j + 1] = g
      if (o[j + 1] > g) o[j + 1] = g + (o[j + 1] - g) * R.bounce
      o[j] += (p[j] - o[j]) * fr
      o[j + 2] += (p[j + 2] - o[j + 2]) * fr
    }
  }
}

/** Unit-length bone frames from ragdoll points, as 3x3 column matrices [x | y | z] (9 numbers per bone),
 *  for bones whose bind axes match the model axes (zombieRig.ts). Downward bones (arms, legs) point their
 *  -Y down the limb, the feet point +Z to the toe. Order: see RAG_FRAMES. */
export const RAG_FRAMES = [
  'hips', 'spine', 'chest', 'neck', 'upperArmL', 'foreArmL', 'upperArmR', 'foreArmR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const

function basis(out: Float64Array, o: number, yx: number, yy: number, yz: number, xx: number, xy: number, xz: number,
  fbx = 0, fby = 0, fbz = 1): void {
  let l = Math.hypot(yx, yy, yz) || 1
  yx /= l; yy /= l; yz /= l
  // z = x cross y
  let zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx
  l = Math.hypot(zx, zy, zz)
  if (l < 0.25) { // side reference nearly along the bone: fall back to a forward hint
    zx = fbx - yx * (fbx * yx + fby * yy + fbz * yz)
    zy = fby - yy * (fbx * yx + fby * yy + fbz * yz)
    zz = fbz - yz * (fbx * yx + fby * yy + fbz * yz)
    l = Math.hypot(zx, zy, zz) || 1
  }
  zx /= l; zy /= l; zz /= l
  // x = y cross z
  const ox = yy * zz - yz * zy, oy = yz * zx - yx * zz, oz = yx * zy - yy * zx
  out.set([ox, oy, oz, yx, yy, yz, zx, zy, zz], o)
}

export function ragdollFrames(p: ArrayLike<number>, out: Float64Array = new Float64Array(RAG_FRAMES.length * 9)): Float64Array {
  const v = (a: number, b: number): [number, number, number] => [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]]
  const hipSide = v(P.hipR, P.hipL), shoulderSide = v(P.shoulderR, P.shoulderL)
  const up = v(P.pelvis, P.chest), chestUp = v(P.chest, P.neck)
  const side = [hipSide[0] + shoulderSide[0], hipSide[1] + shoulderSide[1], hipSide[2] + shoulderSide[2]]
  const midUp = [up[0] + chestUp[0], up[1] + chestUp[1], up[2] + chestUp[2]]
  // forward hints for degenerate limbs: torso forward = side x up
  const fwd = (s: number[], u: number[]) => [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]]
  const hf = fwd(hipSide, up), cf = fwd(shoulderSide, chestUp)
  let i = 0
  const put = (y: number[], x: number[], f: number[]) => basis(out, 9 * i++, y[0], y[1], y[2], x[0], x[1], x[2], f[0], f[1], f[2])
  put(up, hipSide, hf) // hips
  put(midUp, side, hf) // spine
  put(chestUp, shoulderSide, cf) // chest
  put(v(P.neck, P.headTop), shoulderSide, cf) // neck
  put(v(P.elbowL, P.shoulderL), shoulderSide, cf)
  put(v(P.handL, P.elbowL), shoulderSide, cf)
  put(v(P.elbowR, P.shoulderR), shoulderSide, cf)
  put(v(P.handR, P.elbowR), shoulderSide, cf)
  for (const [hip, knee, ankle, toe] of [[P.hipL, P.kneeL, P.ankleL, P.toeL], [P.hipR, P.kneeR, P.ankleR, P.toeR]]) {
    put(v(knee, hip), hipSide, hf)
    put(v(ankle, knee), hipSide, hf)
    // foot: z to the toe, y roughly up the shin, x = y cross z
    const z = v(ankle, toe), shin = v(ankle, knee)
    const zl = Math.hypot(z[0], z[1], z[2]) || 1
    const zx = z[0] / zl, zy = z[1] / zl, zz = z[2] / zl
    const d = shin[0] * zx + shin[1] * zy + shin[2] * zz
    const y = [shin[0] - zx * d, shin[1] - zy * d, shin[2] - zz * d]
    const x = [y[1] * zz - y[2] * zy, y[2] * zx - y[0] * zz, y[0] * zy - y[1] * zx]
    put(y, x, z)
  }
  return out
}
