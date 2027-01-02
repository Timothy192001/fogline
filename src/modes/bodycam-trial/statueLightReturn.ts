import { received, type Vec } from './bounce.ts'
import { FLASHLIGHT, reflector } from './lighting.ts'
import { carvingDepth, type Bay } from './stoneFigurePlacement.ts'

// Light the chest beam hands back to the carved robe when the robe, not the
// wall behind it, is the first thing the beam lights. The flashlight bounce
// (bounce.ts) models the hall as boxes and actors as cylinders, so a beam on
// the statue parks its lamp on the plaster behind the plinth. That lamp then
// lights the wall in both corners of the bay and none of the carving.
//
// Here the beam is cast against a few tapered elliptic volumes fitted to the
// plinth and the robe. The stone share of the beam pulls the bounce lamp out
// in front of the carving, aimed down into the lower folds, with a narrow
// cone that leaves the head and the bay corners outside it and reaches the
// plinth only with its soft edge. Metres, radians, candela, linear RGB.
// No three import, so node can test it.

export const STATUE_RETURN = {
  /** After the bounce (60) and lamp halos (60); before the puddles (95). */
  order: 70,
  /** Seconds for the return to follow the beam onto or off the stone. */
  settle: 0.09,
  /** Stone share of the beam where the blend starts, and where it is whole. */
  start: 0.04,
  full: 0.5,
  /** Weathered limestone with its baked cavity tone (stoneFigure.ts):
   * 0x979797 linear, the 0.64 tile and the slightly warm vertex colour. */
  albedo: [0.163, 0.151, 0.139] as Vec,
  /** Over the single physical bounce, like BOUNCE.gain: facing pleats hand
   * the light back and forth, and one lamp stands in for all of it. */
  gain: 1.5,
  /** Kept well under the hall bounce: a return, never a second flashlight. */
  limit: 1.6,
  /** Where the return lands: the deep folds below the knee. */
  folds: 0.62,
  /** How far the stone centroid is pulled down to the folds. */
  bias: 0.6,
  low: 0.42,
  high: 0.95,
  /** Sideways, the return keeps to the middle of the robe, clear of the corners. */
  side: 0.12,
  lean: 0.6,
  /** The lamp stands this far out from the folds, and this far above them. */
  stand: 0.55,
  rise: 0.4,
  /** Horizontal swing towards the viewer either side of square on. */
  swing: 0.45,
  /** Narrow and soft: the head is above it, the bay corners outside it. */
  angle: 0.5,
  penumbra: 0.7,
  reach: 2.3,
  /** Nearest distance the lens can light. Inside that, the stone is the lens. */
  near: 0.05,
  /** Seconds between checks that the hall itself does not hide the stone. */
  probe: 0.125,
} as const

export type Part = 'plinth' | 'lower' | 'upper'
export type Layout = 'corridor' | 'gallery'

/** An elliptic frustum in carving space: x along the wall, y up, z out of
 * the wall. Both axes taper by the same ratio, so the side is a quadric. */
export interface Volume {
  part: Part
  y0: number; y1: number
  /** Centre at the bottom and at the top. */
  x0: number; z0: number
  x1: number; z1: number
  /** Half width and half depth at the bottom. */
  a: number; b: number
  /** Top over bottom. */
  taper: number
}

// Fitted to the courses and lofted sections in stoneFigureModel.ts: the
// pleat crests at 0.95 of the section width and 0.9 of its depth. The plinth
// ellipses miss the broken corners on purpose. The sleeves, cross, shawl and
// head are left out, so a beam there falls through to the hall bounce.
export const VOLUMES: readonly Volume[] = [
  { part: 'plinth', y0: 0, y1: 0.118, x0: 0, z0: 0, x1: 0, z1: 0, a: 0.47, b: 0.208, taper: 0.95 },
  { part: 'plinth', y0: 0.118, y1: 0.3, x0: 0, z0: 0, x1: 0, z1: 0, a: 0.395, b: 0.168, taper: 1.07 },
  { part: 'lower', y0: 0.3, y1: 0.93, x0: -0.02, z0: 0, x1: 0.026, z1: 0, a: 0.34, b: 0.172, taper: 0.78 },
  { part: 'upper', y0: 0.93, y1: 1.51, x0: 0.018, z0: 0.006, x1: -0.023, z1: 0, a: 0.37, b: 0.19, taper: 0.78 },
  { part: 'upper', y0: 1.51, y1: 2.1, x0: -0.023, z0: 0, x1: -0.04, z1: 0, a: 0.27, b: 0.168, taper: 1.12 },
]

// The gallery carving is pressed into the wall above its dado. Only the name
// selects the profile in carvingDepth.
const GALLERY = { name: 'Asylum' } as Pick<Bay, 'name'> as Bay

/** Volumes for the bay the statue stands in, in the mesh's own space. */
export function fitted(layout: Layout): readonly Volume[] {
  if (layout === 'corridor') return VOLUMES
  return VOLUMES.map(v => {
    const middle = (v.y0 + v.y1) / 2
    const press = carvingDepth(GALLERY, middle, 1) - carvingDepth(GALLERY, middle, 0)
    return {
      ...v, b: v.b * press,
      z0: carvingDepth(GALLERY, v.y0, v.z0), z1: carvingDepth(GALLERY, v.y1, v.z1),
    }
  })
}
const LAYOUTS: Record<Layout, readonly Volume[]> = { corridor: fitted('corridor'), gallery: fitted('gallery') }

export interface Entry { t: number; normal: Vec }

/** Where a ray first enters the volume beyond `near`, or null. A ray that
 * starts inside it sees no lit surface at all. `way` need not be unit. */
export function enter(v: Volume, from: Vec, way: Vec, near = 0): Entry | null {
  const h = v.y1 - v.y0
  let lo = near, hi = Infinity
  if (Math.abs(way[1]) < 1e-12) {
    if (from[1] < v.y0 || from[1] > v.y1) return null
  } else {
    const ta = (v.y0 - from[1]) / way[1], tb = (v.y1 - from[1]) / way[1]
    lo = Math.max(lo, Math.min(ta, tb))
    hi = Math.min(hi, Math.max(ta, tb))
  }
  if (!(lo <= hi)) return null

  const du = way[1] / h, u0 = (from[1] - v.y0) / h
  const dx = v.x1 - v.x0, dz = v.z1 - v.z0, grow = v.taper - 1
  const xc = from[0] - v.x0 - dx * u0, xd = way[0] - dx * du
  const zc = from[2] - v.z0 - dz * u0, zd = way[2] - dz * du
  const sc = 1 + grow * u0, sd = grow * du
  const ia = 1 / (v.a * v.a), ib = 1 / (v.b * v.b)
  const A = xd * xd * ia + zd * zd * ib - sd * sd
  const B = 2 * (xc * xd * ia + zc * zd * ib - sc * sd)
  const C = xc * xc * ia + zc * zc * ib - sc * sc
  const side = (t: number) => (A * t + B) * t + C

  if (side(lo) <= 0) {
    // Already inside the side wall where the slab begins: through a cap,
    // unless the slab begins at the lens itself.
    if (lo === near && from[1] >= v.y0 && from[1] <= v.y1) return null
    return { t: lo, normal: [0, way[1] > 0 ? -1 : 1, 0] }
  }
  let t = Infinity
  if (Math.abs(A) < 1e-12) {
    if (B < 0) t = -C / B
  } else {
    const disc = B * B - 4 * A * C
    if (disc < 0) return null
    const root = Math.sqrt(disc)
    for (const r of [(-B - root) / (2 * A), (-B + root) / (2 * A)]) {
      if (r > lo && r < t) t = r
    }
  }
  if (!Number.isFinite(t) || t > hi) return null

  // Gradient of the side's implicit form, back in carving space.
  const x = xc + t * xd, z = zc + t * zd, s = sc + t * sd
  const gx = x * ia, gz = z * ib
  const gy = -(gx * dx + gz * dz) / h - s * grow / h
  const length = Math.hypot(gx, gy, gz) || 1
  return { t, normal: [gx / length, gy / length, gz / length] }
}

/** First volume the ray enters, if any. */
export function castStone(volumes: readonly Volume[], from: Vec, way: Vec, near = 0) {
  let best: (Entry & { part: Part }) | null = null
  for (const v of volumes) {
    const hit = enter(v, from, way, near)
    if (hit && (!best || hit.t < best.t)) best = { ...hit, part: v.part }
  }
  return best
}

// ---------------------------------------------------------------------------
// Statue space. `matrix` is the mesh's column-major matrixWorld.

export interface StatueFrame { matrix: ArrayLike<number>; layout: Layout }

interface Space {
  matrix: ArrayLike<number>
  /** Rows of the inverse of the linear part. */
  inverse: [Vec, Vec, Vec]
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpVec = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
function normalize(v: Vec): Vec {
  const length = Math.hypot(...v)
  return length > 1e-12 ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0]
}

function space(matrix: ArrayLike<number>): Space | null {
  if (matrix.length < 16) return null
  const c0: Vec = [matrix[0], matrix[1], matrix[2]]
  const c1: Vec = [matrix[4], matrix[5], matrix[6]]
  const c2: Vec = [matrix[8], matrix[9], matrix[10]]
  const r0 = cross(c1, c2), det = dot(c0, r0)
  if (!(Math.abs(det) > 1e-9) || !Number.isFinite(det)) return null
  const scale = (v: Vec): Vec => [v[0] / det, v[1] / det, v[2] / det]
  return { matrix, inverse: [scale(r0), scale(cross(c2, c0)), scale(cross(c0, c1))] }
}
const toLocalVector = ({ inverse }: Space, v: Vec): Vec => [dot(inverse[0], v), dot(inverse[1], v), dot(inverse[2], v)]
const toLocalPoint = (s: Space, p: Vec) => toLocalVector(s, sub(p, [s.matrix[12], s.matrix[13], s.matrix[14]]))
function toWorldPoint({ matrix: m }: Space, p: Vec): Vec {
  return [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]) as unknown as Vec
}

// ---------------------------------------------------------------------------
// The beam.

export interface Beam { origin: Vec; way: Vec }
/** Somebody standing between the lens and the stone, feet at `y`. */
export interface Actor { x: number; y: number; z: number }
export const ACTOR = { radius: 0.24, height: 1.7 } as const // as bounce.ts

/** Distance along a unit ray to an upright actor, or Infinity. */
export function actorDistance(from: Vec, way: Vec, { x, y, z }: Actor, near = 0): number {
  const dx = from[0] - x, dz = from[2] - z
  const a = way[0] ** 2 + way[2] ** 2, b = dx * way[0] + dz * way[2]
  const c = dx * dx + dz * dz - ACTOR.radius ** 2
  let t = Infinity
  if (a > 1e-12) {
    const disc = b * b - a * c
    if (disc >= 0) {
      const root = Math.sqrt(disc)
      for (const r of [(-b - root) / a, (-b + root) / a]) {
        const h = from[1] + r * way[1] - y
        if (r > near && r < t && h >= 0 && h <= ACTOR.height) t = r
      }
    }
  }
  // The top and bottom of the cylinder, for a beam steep enough to need them.
  if (Math.abs(way[1]) > 1e-12) {
    for (const level of [y, y + ACTOR.height]) {
      const r = (level - from[1]) / way[1]
      if (r > near && r < t && (dx + r * way[0]) ** 2 + (dz + r * way[2]) ** 2 <= ACTOR.radius ** 2) t = r
    }
  }
  return t
}

// Rays across the beam in fractions of the projected cone radius. Five rings
// so the stone share climbs in small steps as the cone edge crosses a fold.
// `share` is the solid angle each stands for, times the reflector there.
export const RAYS = [[0, 0.1, 1], [0.1, 0.3, 6], [0.3, 0.5, 10], [0.5, 0.7, 14], [0.7, 0.92, 18]]
  .flatMap(([inner, outer, count]) => {
    const r = count === 1 ? 0 : (inner + outer) / 2, spread = Math.tan(FLASHLIGHT.angle)
    return Array.from({ length: count }, (_, i) => {
      const turn = 2 * Math.PI * (i + 0.5 * (count % 2)) / count + r
      const x = r * Math.cos(turn), y = r * Math.sin(turn)
      return { x: x * spread, y: y * spread, share: Math.PI * (outer ** 2 - inner ** 2) * spread ** 2 * reflector(x, y) / count }
    })
  })
const TOTAL = RAYS.reduce((sum, ray) => sum + ray.share, 0)

/** A spotlight as the bounce lamp holds it. */
export interface LampPose {
  position: Vec
  target: Vec
  color: Vec
  intensity: number
  angle: number
  penumbra: number
  distance: number
}

export interface StoneReturn {
  /** Fraction of the beam, by its reflector pattern, that lights stone first. */
  weight: number
  /** The same, split by part of the carving. */
  parts: Record<Part, number>
  /** Flux-weighted mean stone hit, in world space, and its distance. */
  centroid: Vec | null
  distance: number
  /** Where the return lamp stands, or null if no stone is lit. */
  pose: LampPose | null
}

const NONE: StoneReturn = Object.freeze({
  weight: 0, parts: Object.freeze({ plinth: 0, lower: 0, upper: 0 }), centroid: null, distance: Infinity, pose: null,
})

// Coarse bound for the carving in its own space: centre and radius.
const BOUND = { centre: [0, 1.05, 0] as Vec, radius: 1.25 }

/** Cast the beam against the statue and work out the return lamp. Missing
 * beam or statue, a degenerate transform or a lens behind the wall all give
 * no return. The direct beam is only read. */
export function traceStatue(beam: Beam | null | undefined, statue: StatueFrame | null | undefined,
  actors: readonly Actor[] = []): StoneReturn {
  if (!beam || !statue) return NONE
  const frame = space(statue.matrix)
  const way = normalize(beam.way)
  if (!frame || !way.some(Boolean) || !beam.origin.every(Number.isFinite)) return NONE
  const from = beam.origin
  const local = toLocalPoint(frame, from)
  // The camera is never inside the wall the statue is set against.
  if (local[2] < -0.15) return NONE

  // Skip the rays while the cone is nowhere near the carving.
  const centre = toWorldPoint(frame, BOUND.centre)
  const toCentre = sub(centre, from), far = Math.hypot(...toCentre)
  const scale = Math.cbrt(Math.abs(dot(cross([statue.matrix[0], statue.matrix[1], statue.matrix[2]],
    [statue.matrix[4], statue.matrix[5], statue.matrix[6]]), [statue.matrix[8], statue.matrix[9], statue.matrix[10]])))
  const radius = BOUND.radius * scale
  if (far - radius > FLASHLIGHT.range) return NONE
  if (far > radius) {
    const off = Math.acos(clamp(dot(toCentre, way) / far, -1, 1))
    if (off > Math.atan(0.92 * Math.tan(FLASHLIGHT.angle)) + Math.asin(radius / far)) return NONE
  }

  const volumes = LAYOUTS[statue.layout]
  const flat = Math.hypot(way[0], way[2])
  const right: Vec = flat > 1e-4 ? [-way[2] / flat, 0, way[0] / flat] : [1, 0, 0]
  const up = cross(right, way)
  const parts = { plinth: 0, lower: 0, upper: 0 }
  let lit = 0, flux = 0, distance = 0
  const sum = [0, 0, 0]
  for (const { x, y, share } of RAYS) {
    const ray = normalize([way[0] + x * right[0] + y * up[0], way[1] + x * right[1] + y * up[1], way[2] + x * right[2] + y * up[2]])
    const along = toLocalVector(frame, ray)
    const hit = castStone(volumes, local, along, STATUE_RETURN.near)
    if (!hit) continue
    // Whoever is nearer takes the light, as they do in the bounce.
    if (actors.some(actor => actorDistance(from, ray, actor, STATUE_RETURN.near) < hit.t)) continue
    const power = share * received(hit.t) * hit.t ** 2
    lit += share
    parts[hit.part] += share
    flux += power
    distance += power * hit.t
    for (let i = 0; i < 3; i++) sum[i] += power * (local[i] + hit.t * along[i])
  }
  if (!(lit > 0) || !(flux > 0)) return { ...NONE, weight: lit / TOTAL, parts: scaled(parts) }

  const hit: Vec = [sum[0] / flux, sum[1] / flux, sum[2] / flux]
  // The return gathers in the lower folds whatever part the beam is on:
  // light off the base climbs to the hem, light off the chest drops to it.
  const aimX = clamp(hit[0] * STATUE_RETURN.lean, -STATUE_RETURN.side, STATUE_RETURN.side)
  const aimY = clamp(lerp(hit[1], STATUE_RETURN.folds, STATUE_RETURN.bias), STATUE_RETURN.low, STATUE_RETURN.high)
  const face = castStone(volumes, [aimX, aimY, 3], [0, 0, -1])
  const aim: Vec = [aimX, aimY, face ? 3 - face.t : 0.15]
  const turn = clamp(Math.atan2(local[0] - aim[0], local[2] - aim[2]), -STATUE_RETURN.swing, STATUE_RETURN.swing)
  const stand: Vec = [aim[0] + STATUE_RETURN.stand * Math.sin(turn), aim[1] + STATUE_RETURN.rise,
    aim[2] + STATUE_RETURN.stand * Math.cos(turn)]

  const [r, g, b] = STATUE_RETURN.albedo
  const peak = Math.max(r, g, b)
  return {
    weight: lit / TOTAL,
    parts: scaled(parts),
    centroid: toWorldPoint(frame, hit),
    distance: distance / flux,
    pose: {
      position: toWorldPoint(frame, stand),
      target: toWorldPoint(frame, aim),
      color: [r / peak, g / peak, b / peak],
      intensity: Math.min(STATUE_RETURN.limit, STATUE_RETURN.gain * flux * peak / Math.PI),
      angle: STATUE_RETURN.angle,
      penumbra: STATUE_RETURN.penumbra,
      distance: STATUE_RETURN.reach,
    },
  }
}
function scaled(parts: Record<Part, number>): Record<Part, number> {
  return { plinth: parts.plinth / TOTAL, lower: parts.lower / TOTAL, upper: parts.upper / TOTAL }
}

// ---------------------------------------------------------------------------
// Blending and timing.

const smooth = (t: number) => t * t * (3 - 2 * t)

/** How far towards the stone pose, from the stone share of the beam. */
export function blendWeight(weight: number): number {
  return smooth(clamp((weight - STATUE_RETURN.start) / (STATUE_RETURN.full - STATUE_RETURN.start), 0, 1))
}

/** Fraction of the way to a goal after `dt`, the same at any frame rate. */
export function ease(dt: number, settle: number = STATUE_RETURN.settle): number {
  return 1 - Math.exp(-Math.max(0, dt) / settle)
}

/** Rotate unit `a` towards unit `b`. Opposite aims turn through `via`. */
export function turnToward(a: Vec, b: Vec, t: number, via: Vec = [0, -1, 0]): Vec {
  const c = dot(a, b)
  if (c > 0.9999) return normalize(lerpVec(a, b, t))
  let axis = cross(a, b)
  if (Math.hypot(...axis) < 1e-6) {
    axis = cross(a, via)
    if (Math.hypot(...axis) < 1e-6) axis = cross(a, [1, 0, 0])
  }
  const k = normalize(axis), angle = Math.acos(clamp(c, -1, 1)) * t
  // Rodrigues, with `a` perpendicular to the axis.
  const across = cross(k, a), cos = Math.cos(angle), sin = Math.sin(angle)
  return normalize([a[0] * cos + across[0] * sin, a[1] * cos + across[1] * sin, a[2] * cos + across[2] * sin])
}

/** The bounce lamp moved `t` of the way to the stone return. */
export function blendLamp(base: LampPose, stone: LampPose, t: number): LampPose {
  const k = clamp(t, 0, 1)
  if (k <= 0) return base
  const position = lerpVec(base.position, stone.position, k)
  const from = normalize(sub(base.target, base.position)), to = normalize(sub(stone.target, stone.position))
  const way = from.some(Boolean) ? turnToward(from, to, k) : to
  return {
    position,
    target: [position[0] + way[0], position[1] + way[1], position[2] + way[2]],
    color: lerpVec(base.color, stone.color, k),
    intensity: lerp(base.intensity, stone.intensity, k),
    angle: lerp(base.angle, stone.angle, k),
    penumbra: lerp(base.penumbra, stone.penumbra, k),
    distance: lerp(base.distance, stone.distance, k),
  }
}

/** Light a spotlight in this pose puts on a surface, as three's physically
 * based spotlight does: cone smoothstep, inverse power fall-off and the
 * range window. `normal` is a unit vector. */
export function irradiance(pose: LampPose, point: Vec, normal: Vec, decay = 2): number {
  const toLamp = sub(pose.position, point), d = Math.hypot(...toLamp)
  if (d < 1e-6) return 0
  const l: Vec = [toLamp[0] / d, toLamp[1] / d, toLamp[2] / d]
  const axis = normalize(sub(pose.position, pose.target))
  const cone = Math.cos(pose.angle), inner = Math.cos(pose.angle * (1 - pose.penumbra))
  const spot = smooth(clamp((dot(l, axis) - cone) / Math.max(1e-6, inner - cone), 0, 1))
  let fall = 1 / Math.max(d ** decay, 0.01)
  if (pose.distance > 0) fall *= clamp(1 - (d / pose.distance) ** 4, 0, 1) ** 2
  return pose.intensity * spot * fall * Math.max(0, dot(normal, l))
}

/** Holds the eased stone share and the last stone pose, so the return fades
 * out where it was rather than snapping off with the last ray. */
export class ReturnFilter {
  blend = 0
  pose: LampPose | null = null

  step(dt: number, goal: StoneReturn): number {
    const k = ease(dt)
    if (goal.pose) this.pose = this.pose && this.blend > 1e-3 ? blendLamp(this.pose, goal.pose, k) : goal.pose
    const target = goal.pose ? blendWeight(goal.weight) : 0
    this.blend += (target - this.blend) * k
    if (target === 0 && this.blend < 1e-3) this.reset()
    return this.blend
  }

  reset() {
    this.blend = 0
    this.pose = null
  }
}

// ---------------------------------------------------------------------------
// Borrowing the bounce lamp for one draw.

interface Xyz { x: number; y: number; z: number }
export interface LampLike {
  position: Xyz
  target: { position: Xyz }
  color: { r: number; g: number; b: number }
  intensity: number
  angle: number
  penumbra: number
  distance: number
}

export function readLamp(lamp: LampLike): LampPose {
  const { position: p, target: { position: t }, color: c } = lamp
  return {
    position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], color: [c.r, c.g, c.b],
    intensity: lamp.intensity, angle: lamp.angle, penumbra: lamp.penumbra, distance: lamp.distance,
  }
}

export function writeLamp(lamp: LampLike, pose: LampPose) {
  const { position: p, target: { position: t }, color: c } = lamp
  ;[p.x, p.y, p.z] = pose.position
  ;[t.x, t.y, t.z] = pose.target
  ;[c.r, c.g, c.b] = pose.color
  lamp.intensity = pose.intensity
  lamp.angle = pose.angle
  lamp.penumbra = pose.penumbra
  lamp.distance = pose.distance
}

/** Change the lamp for the coming draw, then put back exactly what the
 * bounce left in it, so its own easing never sees the correction. */
export class LampLoan {
  private lamp: LampLike | null = null
  private saved: LampPose | null = null

  get active() { return this.lamp !== null }

  lend(lamp: LampLike, pose: LampPose) {
    this.restore()
    this.lamp = lamp
    this.saved = readLamp(lamp)
    writeLamp(lamp, pose)
  }

  /** Safe to call any number of times, and after the lamp has gone. */
  restore() {
    if (this.lamp && this.saved) writeLamp(this.lamp, this.saved)
    this.lamp = null
    this.saved = null
  }

  /** The draw never happened, and the bounce has already written over us. */
  forget() {
    this.lamp = null
    this.saved = null
  }
}
