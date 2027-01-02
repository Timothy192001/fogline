// When a phone may skip the Body flashlight's shadow pass. Pure numbers and
// references, no three import, so node can test every decision.
//
// The chest lamp is a spotlight with a projected reflector pattern. Three
// redraws its whole depth map every frame, a full pass over the hall and
// everyone in it, even while the wearer stands in a doorway and nothing in
// the cone moves. On phones we keep the last map instead, and ask for a new
// one the moment it could differ from a fresh pass:
//
//   - the first frame, a shot, a hall swap, or the lamp coming back into use;
//   - a change to the lamp's lens: cone, focus, range, near plane, map size;
//   - the lamp moving or turning far enough to misplace the old map by more
//     than a fraction of a shadow texel (see `registrationError`);
//   - any caster inside the cone moving, bending, appearing or going away.
//
// Why a tolerance at all: the wearer breathes, so the lamp is never exactly
// still. Three re-aims the lamp's projection every frame (a spotlight with a
// pattern map updates its shadow matrix in the light setup, whether or not
// its depth pass runs), so a kept map is read through a slightly newer
// matrix. The mismatch is a rigid shift of the shadow pattern by the lamp's
// rotation, plus its travel seen at the occluder's depth. One texel of the
// 512 map spans 0.0017 rad, under a pixel of a phone's drawing buffer and
// inside the soft PCF kernel. A resting breath moves the lamp that far
// every eight frames or so, which is what lets the map be kept at all.

export interface Vec3 { x: number; y: number; z: number }

/** The shadow camera three will build, as plain numbers. Angles radians. */
export interface BeamSample {
  /** World position of the lamp, and of its target. */
  position: Vec3
  target: Vec3
  /** Full vertical field of view, 2 * angle * focus. */
  fov: number
  aspect: number
  near: number
  far: number
  /** Shadow map size in texels. */
  width: number
  height: number
}

/** Everything one render tells the planner. Built by modules/phoneBeamShadows.ts
 * from the scene, or by hand in a test. */
export interface BeamFrame {
  /** Null when there is no usable Body flashlight this frame. */
  beam: BeamSample | null
  /** The light's shadow render target as it stands, or null before the first pass. */
  map: unknown
  /** The visible hall root, by identity. A streamed-in asylum replaces the scaffold. */
  hall: unknown
  /** A shot was fired since the previous decision. */
  shot: boolean
  /** Somebody else asked this light for a pass. Honour it. */
  external: boolean
  /** Renderer-wide shadow state is what it was at the kept pass. */
  setupSame: boolean
  /** Every caster in the cone is exactly where and what it was at the kept pass. */
  castersSame: boolean
}

export type RefreshReason =
  | 'first' | 'returned' | 'retry' | 'external' | 'shot' | 'hall' | 'lens' | 'map'
  | 'setup' | 'beam' | 'casters' | 'age'
export type KeepReason = 'still' | 'missing'
export type Reason = RefreshReason | KeepReason

export interface Decision {
  refresh: boolean
  reason: Reason
  /** Worst misplacement of the kept map, texels. Zero on a refresh by any other cause. */
  shift: number
  /** Lamp travel since the kept pass, metres. */
  travel: number
}

export interface PlannerOptions {
  /** Largest registration error a kept map may have, texels. */
  tolerance?: number
  /** Largest lamp travel a kept map may have, metres. Kept well inside the
   * light's normal bias, so a lamp backing off a wall cannot shadow it. */
  maxTravel?: number
  /** Occluder depths along the beam the error is measured at, metres. The
   * nearest one matters most: travel is magnified at short range. */
  depths?: readonly number[]
  /** Frames a map may be kept, then a fresh one regardless. A backstop for
   * changes no sample can see, such as a shader that animates a caster. */
  maxAge?: number
}

export const PLANNER_DEFAULTS = {
  tolerance: 1,
  maxTravel: 0.004,
  // A door frame at arm's length, the far side of the room, the end of the hall.
  depths: [0.75, 2, 8] as readonly number[],
  maxAge: 45,
} as const

/** Directions sampled through the cone, as fractions of the frustum's half
 * width: the axis and a ring near the rim, where a roll moves things most. */
const RING = 8
const RIM = 0.9

interface Basis {
  ex: number; ey: number; ez: number
  xx: number; xy: number; xz: number
  yx: number; yy: number; yz: number
  zx: number; zy: number; zz: number
}

const basis = (): Basis => ({ ex: 0, ey: 0, ez: 0, xx: 0, xy: 0, xz: 0, yx: 0, yy: 0, yz: 0, zx: 0, zy: 0, zz: 0 })

/** Matrix4.lookAt as Object3D.lookAt uses it for a camera, up = +Y: local
 * -Z looks at the target. Includes three's nudge when looking straight up or
 * down, so the roll matches the shadow camera exactly. */
function lookAt(sample: BeamSample, out: Basis): Basis {
  const { position: p, target: t } = sample
  out.ex = p.x; out.ey = p.y; out.ez = p.z
  let zx = p.x - t.x, zy = p.y - t.y, zz = p.z - t.z
  let n = zx * zx + zy * zy + zz * zz
  if (n === 0) { zz = 1; n = 1 }
  n = Math.sqrt(n)
  zx /= n; zy /= n; zz /= n
  // up (0, 1, 0) cross z.
  let xx = zz, xz = -zx
  if (xx * xx + xz * xz === 0) {
    zz += 0.0001
    n = Math.hypot(zx, zy, zz)
    zx /= n; zy /= n; zz /= n
    xx = zz; xz = -zx
  }
  n = Math.hypot(xx, xz)
  xx /= n; xz /= n
  out.xx = xx; out.xy = 0; out.xz = xz
  out.zx = zx; out.zy = zy; out.zz = zz
  // y = z cross x.
  out.yx = zy * xz
  out.yy = zz * xx - zx * xz
  out.yz = -zy * xx
  return out
}

/** World points spread through the frustum of `sample` at the given depths,
 * xyz then the u, v (NDC) they land on, five numbers each. */
export function registrationSamples(sample: BeamSample, depths: readonly number[] = PLANNER_DEFAULTS.depths,
  out?: Float64Array): Float64Array {
  const count = depths.length * (RING + 1)
  const points = out && out.length >= count * 5 ? out : new Float64Array(count * 5)
  const b = lookAt(sample, basis())
  const ty = Math.tan(sample.fov / 2), tx = ty * sample.aspect
  let k = 0
  for (const d of depths) {
    for (let i = 0; i <= RING; i++) {
      const a = (2 * Math.PI * i) / RING
      const u = i ? RIM * Math.cos(a) : 0, v = i ? RIM * Math.sin(a) : 0
      const right = d * u * tx, up = d * v * ty
      points[k++] = b.ex - d * b.zx + right * b.xx + up * b.yx
      points[k++] = b.ey - d * b.zy + right * b.xy + up * b.yy
      points[k++] = b.ez - d * b.zz + right * b.xz + up * b.yz
      points[k++] = u
      points[k++] = v
    }
  }
  return points
}

const scratch = basis()

/** How far, in shadow texels, a map drawn for the pose the samples came from
 * is misplaced when read through `current`'s projection. Infinity if any
 * sample has gone behind the lamp. */
export function registrationError(points: Float64Array, current: BeamSample, count = points.length / 5): number {
  const b = lookAt(current, scratch)
  const ty = Math.tan(current.fov / 2), tx = ty * current.aspect
  const hw = current.width / 2, hh = current.height / 2
  let worst = 0
  for (let i = 0; i < count; i++) {
    const o = 5 * i
    const dx = points[o] - b.ex, dy = points[o + 1] - b.ey, dz = points[o + 2] - b.ez
    const depth = -(dx * b.zx + dy * b.zy + dz * b.zz)
    if (!(depth > 0)) return Infinity
    const u = (dx * b.xx + dy * b.xy + dz * b.xz) / (depth * tx)
    const v = (dx * b.yx + dy * b.yy + dz * b.yz) / (depth * ty)
    const e = Math.hypot((u - points[o + 3]) * hw, (v - points[o + 4]) * hh)
    if (!(e <= worst)) worst = e
  }
  return worst
}

const sameLens = (a: BeamSample, b: BeamSample) =>
  a.fov === b.fov && a.aspect === b.aspect && a.near === b.near && a.far === b.far &&
  a.width === b.width && a.height === b.height

const finite = (s: BeamSample) =>
  [s.position.x, s.position.y, s.position.z, s.target.x, s.target.y, s.target.z,
    s.fov, s.aspect, s.near, s.far, s.width, s.height].every(Number.isFinite)

function copySample(from: BeamSample, to?: BeamSample): BeamSample {
  if (!to) return { ...from, position: { ...from.position }, target: { ...from.target } }
  to.position.x = from.position.x; to.position.y = from.position.y; to.position.z = from.position.z
  to.target.x = from.target.x; to.target.y = from.target.y; to.target.z = from.target.z
  to.fov = from.fov; to.aspect = from.aspect; to.near = from.near; to.far = from.far
  to.width = from.width; to.height = from.height
  return to
}

interface Kept {
  sample: BeamSample
  points: Float64Array
  hall: unknown
  map: unknown
}

/**
 * Decides, one render at a time, whether the kept shadow map will do.
 *
 *   const d = planner.decide(frame)        // before the shadow pass
 *   if (d.refresh) shadow.needsUpdate = true
 *   ...render...
 *   planner.confirm(passRan, shadow.map)   // before the next decide
 *
 * A requested pass that did not happen (the light was culled, the renderer
 * skipped shadows) is never taken as kept: the next frame asks again.
 */
export class BeamShadowPlanner {
  readonly tolerance: number
  readonly maxTravel: number
  readonly maxAge: number
  readonly depths: readonly number[]
  private kept: Kept | null = null
  private next: Kept | null = null
  private spare: Kept | null = null
  private pending = false
  private forced: RefreshReason = 'first'
  private age = 0

  constructor(options: PlannerOptions = {}) {
    this.tolerance = Math.max(0, options.tolerance ?? PLANNER_DEFAULTS.tolerance)
    this.maxTravel = Math.max(0, options.maxTravel ?? PLANNER_DEFAULTS.maxTravel)
    this.maxAge = Math.max(1, Math.floor(options.maxAge ?? PLANNER_DEFAULTS.maxAge))
    const depths = (options.depths ?? PLANNER_DEFAULTS.depths).filter(d => d > 0 && Number.isFinite(d))
    this.depths = depths.length ? depths : PLANNER_DEFAULTS.depths
  }

  /** Forget the kept map. The next usable frame refreshes, with this reason. */
  reset(reason: 'first' | 'returned' | 'retry' = 'first'): void {
    this.kept = null
    this.pending = false
    this.forced = reason
    this.age = 0
  }

  /** True while a requested pass awaits `confirm`. */
  get awaiting(): boolean { return this.pending }

  decide(frame: BeamFrame): Decision {
    const beam = frame.beam
    if (!beam || !finite(beam) || !(beam.width > 0 && beam.height > 0)) {
      // Nothing to plan for. When it returns, its map may be from anywhere.
      if (this.kept || this.pending) this.reset('returned')
      return { refresh: false, reason: 'missing', shift: 0, travel: 0 }
    }
    if (this.pending) {
      // Two decisions without a confirm: the pass was never seen to run.
      this.reset('retry')
    }
    const kept = this.kept
    let reason: Reason = 'still'
    let shift = 0, travel = 0
    if (!kept) reason = this.forced
    else {
      this.age++
      const p = kept.sample.position
      travel = Math.hypot(beam.position.x - p.x, beam.position.y - p.y, beam.position.z - p.z)
      if (frame.external) reason = 'external'
      else if (frame.shot) reason = 'shot'
      else if (frame.hall !== kept.hall) reason = 'hall'
      else if (!sameLens(beam, kept.sample)) reason = 'lens'
      else if (frame.map === null || frame.map === undefined || frame.map !== kept.map) reason = 'map'
      else if (!frame.setupSame) reason = 'setup'
      else {
        shift = travel > this.maxTravel ? Infinity : registrationError(kept.points, beam)
        if (!(shift <= this.tolerance)) reason = 'beam'
        else if (!frame.castersSame) reason = 'casters'
        else if (this.age >= this.maxAge) reason = 'age'
      }
    }
    const refresh = reason !== 'still'
    if (refresh) {
      const slot = this.spare ?? { sample: copySample(beam), points: new Float64Array(0), hall: null, map: null }
      this.spare = null
      copySample(beam, slot.sample)
      slot.points = registrationSamples(beam, this.depths, slot.points)
      slot.hall = frame.hall
      slot.map = null
      this.next = slot
      this.pending = true
    }
    return { refresh, reason, shift, travel }
  }

  /** Report whether the pass asked for by the last `decide` actually ran,
   * and the map it drew into. Without one asked for, does nothing. */
  confirm(ran: boolean, map: unknown): void {
    if (!this.pending) return
    this.pending = false
    const next = this.next
    this.next = null
    if (!ran || !next || map === null || map === undefined) {
      this.spare = next ?? this.spare
      this.reset('retry')
      return
    }
    next.map = map
    this.spare = this.kept
    this.kept = next
    this.age = 0
  }
}

/**
 * An exact record of a stream of numbers and object references, compared as
 * it is written. Write the casters in the same order every frame; `matches`
 * says whether this frame's stream equals the one last `keep`-ed.
 */
export class Ledger {
  private kept = new Float64Array(256)
  private live = new Float64Array(256)
  private keptRefs: unknown[] = []
  private liveRefs: unknown[] = []
  private keptCount = -1
  private keptRefCount = -1
  private count = 0
  private refCount = 0
  private same = true

  begin(): void {
    this.count = this.refCount = 0
    this.same = this.keptCount >= 0
  }

  num(x: number): void {
    const n = this.count
    if (n === this.live.length) {
      const grown = new Float64Array(n * 2)
      grown.set(this.live)
      this.live = grown
    }
    this.live[n] = x
    if (this.same && (n >= this.keptCount || !Object.is(this.kept[n], x))) this.same = false
    this.count = n + 1
  }

  nums(values: ArrayLike<number>, start = 0, end = values.length): void {
    for (let i = start; i < end; i++) this.num(values[i])
  }

  ref(value: unknown): void {
    const n = this.refCount
    this.liveRefs[n] = value
    if (this.same && (n >= this.keptRefCount || this.keptRefs[n] !== value)) this.same = false
    this.refCount = n + 1
  }

  /** Something in the stream cannot be compared: never matches this frame. */
  taint(): void { this.same = false }

  /** Since `begin`, the stream has already differed from the kept one. */
  get diverged(): boolean { return !this.same }

  /** Since `begin`, the stream equals the kept one. */
  matches(): boolean {
    return this.same && this.count === this.keptCount && this.refCount === this.keptRefCount
  }

  /** Values written since `begin`. */
  get length(): number { return this.count + this.refCount }

  /** The stream since `begin` becomes the record. */
  keep(): void {
    const values = this.kept
    this.kept = this.live
    this.live = values
    const refs = this.keptRefs
    this.keptRefs = this.liveRefs
    this.liveRefs = refs
    this.keptCount = this.count
    this.keptRefCount = this.refCount
    // Drop references past the end, so nothing removed is held on to.
    this.keptRefs.length = this.refCount
    this.liveRefs.length = 0
  }

  /** Nothing matches until the next `keep`. */
  clear(): void {
    this.keptCount = this.keptRefCount = -1
    this.keptRefs.length = this.liveRefs.length = 0
  }
}

export interface BeamPolicy {
  enabled: boolean
  why: 'phone' | 'forced' | 'desktop' | 'quality' | 'disabled'
}

/** Coarse-pointer devices on the automatic or low preset. Medium and high
 * ask for the full effect, desktops have the headroom. `?phonebeam=1` forces
 * it on anywhere for comparison, `?phonebeam=0` (or `&skip=phoneBeamShadows`)
 * turns it off. */
export function beamShadowPolicy(quality: string, coarsePointer: boolean, search = ''): BeamPolicy {
  const flag = new URLSearchParams(search).get('phonebeam')
  if (flag === '0' || flag === 'off') return { enabled: false, why: 'disabled' }
  if (flag === '1' || flag === 'on') return { enabled: true, why: 'forced' }
  if (quality !== 'auto' && quality !== 'low') return { enabled: false, why: 'quality' }
  return coarsePointer ? { enabled: true, why: 'phone' } : { enabled: false, why: 'desktop' }
}
