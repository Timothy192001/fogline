// Flashlight haze and phone budget. Pure numbers and strings, no three, so node can test it.
//
// The flashlight haze in ../modules/lighting.ts is a stack of additive planes
// facing the lamp, one per logarithmic depth slab, each scaled to the cone
// and given the same slice weight. Every plane covers most of the beam disk on
// screen, so on a phone the stack is the single biggest fill cost of the mode.
// On phones we keep every other plane, spread back over the whole
// logarithmic range (not just the near half), rescaled to the cone at their new
// depth and given twice the weight, so the open beam keeps its brightness.
//
// Even at full quality, a floor, wall or body cutting across a plane
// can change the beam by 1/12 in one frame. At both budgets replace each
// hard step with a ramp across its slab, measured against the lamp's own
// shadow depth, so the haze in front of any surface rises continuously with
// the surface's distance, exactly as a continuous medium would.

export type HazeQuality = 'auto' | 'low' | 'medium' | 'high' | string

export interface HazePolicy {
  /** True when the reduced plane stack should be installed. */
  reduce: boolean
  /** Short reason for logs and tests. */
  why: 'phone' | 'forced' | 'desktop' | 'quality' | 'disabled'
}

/** Only phones and tablets on the automatic or low preset get the reduced
 * stack. Medium and high are explicit requests for the full effect.
 * `?phonehaze=1` forces it on (desktop testing), `?phonehaze=0` off. */
export function hazePolicy(quality: HazeQuality, coarsePointer: boolean, search = ''): HazePolicy {
  const flag = new URLSearchParams(search).get('phonehaze')
  if (flag === '0' || flag === 'off') return { reduce: false, why: 'disabled' }
  if (quality !== 'auto' && quality !== 'low') {
    return flag === '1' || flag === 'on' ? { reduce: true, why: 'forced' } : { reduce: false, why: 'quality' }
  }
  if (flag === '1' || flag === 'on') return { reduce: true, why: 'forced' }
  return coarsePointer ? { reduce: true, why: 'phone' } : { reduce: false, why: 'desktop' }
}

/** Twelve to six on auto, eight to four on low. Never fewer than two planes:
 * one plane cannot describe a depth range. */
export function retainedCount(count: number): number {
  return Math.max(2, Math.ceil(count / 2))
}

export interface Slices {
  /** Plane distances along the beam axis, metres, ascending. */
  depths: number[]
  /** tan(cone half angle) the planes were sized with, diameter / (2 depth). */
  spread: number
}

const EPS = 1e-4

/** Read the plane stack back out of column-major instance matrices. Accepts
 * only what lighting.ts writes: a uniform XY scale (the cone diameter) and a
 * translation down -Z. Anything else returns null and the module stands down
 * rather than guess at someone else's geometry. */
export function readSlices(matrices: ArrayLike<number>, count: number): Slices | null {
  if (count < 2 || matrices.length < count * 16) return null
  const depths: number[] = []
  let spread = 0
  for (let i = 0; i < count; i++) {
    const m = (k: number) => matrices[i * 16 + k]
    const offAxis = [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13]
    if (offAxis.some(k => Math.abs(m(k)) > EPS) || Math.abs(m(15) - 1) > EPS) return null
    const diameter = m(0), depth = -m(14)
    if (!(diameter > 0) || !(depth > 0) || Math.abs(m(5) - diameter) > EPS * Math.max(1, diameter)) return null
    if (depths.length && depth <= depths[depths.length - 1]) return null
    const tan = diameter / (2 * depth)
    if (i && Math.abs(tan - spread) > 1e-3 * spread) return null
    spread = i ? spread : tan
    depths.push(depth)
  }
  return { depths, spread }
}

/** Slab boundaries around plane centres. Interior boundaries are geometric
 * means of neighbours. The two ends mirror the first and last half-slab in
 * log space, which recovers exactly [0.48, 10.56] for lighting.ts's spacing. */
export function slabBounds(depths: readonly number[]): number[] {
  const n = depths.length
  if (n < 2) throw new RangeError('Need at least two planes to infer slabs')
  const bounds = [depths[0] * Math.sqrt(depths[0] / depths[1])]
  for (let i = 0; i + 1 < n; i++) bounds.push(Math.sqrt(depths[i] * depths[i + 1]))
  bounds.push(depths[n - 1] * Math.sqrt(depths[n - 1] / depths[n - 2]))
  return bounds
}

/** Depth at which the given fraction of the original haze has been passed.
 * Each original slab holds an equal share, spread evenly in log depth. */
export function hazeQuantile(bounds: readonly number[], fraction: number): number {
  const slabs = bounds.length - 1
  const at = Math.min(slabs, Math.max(0, fraction * slabs))
  const i = Math.min(slabs - 1, Math.floor(at))
  return bounds[i] * (bounds[i + 1] / bounds[i]) ** (at - i)
}

export interface HazePlan {
  /** Plane distances along the axis, metres. */
  depths: number[]
  /** Square side per plane, matching the cone at that distance. */
  diameters: number[]
  /** New per-plane weight, original weight * original count / new count. */
  weight: number
  /** Log-depth width of every new slab. The shader ramps each plane in
   * across this width in front of the nearest occluder. */
  span: number
  /** Where the original stack began and ended, metres. */
  near: number
  far: number
  /** Whether depths are slab starts (soft ramp) or slab centres (hard step). */
  soft: boolean
}

/** Resample the original stack into `count` planes over the same full range.
 *
 * With the soft ramp, plane j sits at the START of its slab and fades in
 * across it, so the haze in front of a surface at depth d is exactly the
 * original total times (ln d - ln near) / ln(far / near). Without it, planes
 * sit at slab centres like lighting.ts's own, which is the best a hard step
 * can do (error of half a slab either side). */
export function planHaze(slices: Slices, weight: number, count: number, soft: boolean): HazePlan {
  const n = slices.depths.length
  if (count < 2 || count > n) throw new RangeError(`Cannot resample ${n} planes into ${count}`)
  const bounds = slabBounds(slices.depths)
  const near = bounds[0], far = bounds[n]
  const depths: number[] = []
  for (let j = 0; j < count; j++) depths.push(hazeQuantile(bounds, (j + (soft ? 0 : 0.5)) / count))
  return {
    depths,
    diameters: depths.map(z => 2 * z * slices.spread),
    weight: weight * n / count,
    span: Math.log(far / near) / count,
    near, far, soft,
  }
}

/** Keep every slice on desktop and higher presets, but fade each across
 * its depth interval just as on phones. Without shadow depth or a matching
 * shader only the phone budget needs to change the original geometry. */
export function planBeam(slices: Slices, weight: number, policy: HazePolicy, soft: boolean): HazePlan | null {
  if (policy.why === 'disabled') return null
  const n = slices.depths.length
  const count = policy.reduce ? retainedCount(n) : n
  if (!soft && count === n) return null
  return planHaze(slices, weight, count, soft)
}

/** Write the planned planes into the first plan.depths.length matrix slots.
 * Same layout readSlices accepts. Later slots are left untouched (undrawn). */
export function writeSlices(matrices: { [index: number]: number; length: number }, plan: HazePlan) {
  plan.depths.forEach((z, i) => {
    const d = plan.diameters[i], o = i * 16
    for (let k = 0; k < 16; k++) matrices[o + k] = 0
    matrices[o] = matrices[o + 5] = d
    matrices[o + 10] = matrices[o + 15] = 1
    matrices[o + 14] = -z
  })
}

/** How much a plane at `depth` contributes in front of an occluder at
 * `occluder` (both along the beam axis). Mirrors the patched shader:
 * the hard depth test, then, when soft, a log-depth ramp of width `span`. */
export function planeCover(depth: number, occluder: number, span: number | null): number {
  if (occluder <= depth) return 0
  if (span === null) return 1
  return Math.min(1, Math.log(occluder / depth) / span)
}

/** Total haze seen in front of a surface at `occluder` metres. */
export function hazeBefore(depths: readonly number[], weight: number, occluder: number, span: number | null): number {
  let sum = 0
  for (const z of depths) sum += weight * planeCover(z, occluder, span)
  return sum
}

// The exact visibility line lighting.ts compiles into the haze fragment
// shader. If it ever changes, the patch stands down and planes fall back to
// slab centres with a hard step, which is still correct, just steppier.
const VISIBILITY = 'return step(p.z, depth) * (1.0 - smoothstep(0.10, 1.0, r));'
const PACKING = '#include <packing>'

export const RAMP_UNIFORMS = ['phoneHazeNear', 'phoneHazeFar', 'phoneHazeSpan'] as const

/** Fade each plane in over its own slab in front of the lamp's nearest
 * occluder. The fragment's distance along the lamp axis is the clip-space w
 * of its light coordinate. The shadow map holds perspective depth, which
 * perspectiveDepthToViewZ (from <packing>) turns back into metres. */
export function patchHazeShader(source: string): string | null {
  const packing = source.indexOf(PACKING)
  if (packing < 0 || source.indexOf(VISIBILITY) < 0 || source.indexOf(VISIBILITY) < packing) return null
  if (source.includes('phoneHazeRamp')) return null
  const at = packing + PACKING.length
  const ramp = /* glsl */ `
  uniform float phoneHazeNear, phoneHazeFar, phoneHazeSpan;
  float phoneHazeRamp(float occluderDepth, float fragmentDistance) {
    float occluder = -perspectiveDepthToViewZ(occluderDepth, phoneHazeNear, phoneHazeFar);
    return clamp(log(max(occluder, 1e-4) / max(fragmentDistance, 1e-4)) / phoneHazeSpan, 0.0, 1.0);
  }`
  return source.slice(0, at) + ramp + source.slice(at).replace(VISIBILITY,
    'return step(p.z, depth) * phoneHazeRamp(depth, lightCoord.w) * (1.0 - smoothstep(0.10, 1.0, r));')
}
