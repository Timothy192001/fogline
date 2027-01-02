// Culling for the bullet-scar fit probes on phones. Pure data, no three
// import, so node can test it against a full scan.
//
// When a round strikes the hall, modules/impacts.ts sizes the scar by casting
// four short rays at the wall, one per corner of the mark: 3 cm out from the
// face, straight back in, 6 cm long. A corner is flush if its ray meets the
// surface 3 cm away (give or take 6 mm). Up to three sizes are tried, so one
// shot can cast twelve of these, and three would test every triangle of the
// merged hall mesh for each: thousands of triangles for a 6 cm segment.
//
// Every triangle such a probe can hit lies on the probe, so inside the box of
// its range in phoneSight.ts's static index ranges. Only the ranges whose box
// meets the probe are handed to three's own test, through the draw range, in
// ascending index order. The hits, their faces and their order are unchanged.
import { clipRun, createRuns, selectRuns, type Runs, type SightRanges, type Vec3 } from './phoneSight.ts'

/** The fit probe in modules/impacts.ts, metres. */
export const SCAR_PROBE = {
  /** The ray starts this far out along the face normal... */
  standoff: 0.03,
  /** ...and is this long, so it ends 3 cm behind the face. */
  reach: 0.06,
  /** A corner is flush if its hit is this close to `standoff`. */
  tolerance: 0.006,
  /** Fractions of the full scar tried, largest first. */
  steps: [1, 0.6, 0.33],
  /** Corner offset from the centre, as a fraction of the scar's width/height. */
  spread: 0.4,
} as const

/** Rays longer than this are not fit probes: the shot itself, the tracker's
 * sight lines and the flashlight all reach metres. Float slack only. */
const REACH_SLACK = 1e-6

/** Join windows closer than this many triangles: a second call into three
 * (bounding sphere, matrix inverse) costs more than a few extra triangles. */
export const PROBE_JOIN_GAP = 4

/** True for a ray the scar fit casts: a finite window starting at or past the
 * origin, no longer than the probe. Anything else keeps the stock test. */
export function isScarProbe(near: number, far: number): boolean {
  return Number.isFinite(near) && Number.isFinite(far) && near >= 0 && far >= near &&
    far - near <= SCAR_PROBE.reach + REACH_SLACK
}

/** The triangle windows one probe needs, in mesh space, clipped to the mesh's
 * draw range (whose count may be Infinity). Ascending and disjoint, so three
 * visits the surviving triangles in the same order as a full scan. A
 * non-finite end point selects the whole draw range, which is always safe.
 * `runs.triangles` is the candidate count after clipping. */
export function probeWindows(ranges: SightRanges, from: Vec3, to: Vec3, drawStart: number, drawCount: number,
  runs: Runs = createRuns(), gap = PROBE_JOIN_GAP): Runs {
  selectRuns(ranges, from, to, runs, gap)
  let kept = 0
  runs.triangles = 0
  for (let r = 0; r < runs.length; r++) {
    const part = clipRun(runs.start[r], runs.count[r], drawStart, drawCount)
    if (!part) continue
    // Clipping keeps windows inside their originals, so writing back over
    // earlier slots never disturbs one not read yet.
    runs.start[kept] = part.start
    runs.count[kept] = part.count
    runs.triangles += part.count / 3
    kept++
  }
  runs.length = kept
  return runs
}

/** Triangles three tests for one probe without help: the draw range, clipped
 * to the index. The stock path only skips them all when the ray misses the
 * mesh's bounding sphere, which a probe on the hall's own face never does. */
export function fullScanTriangles(indexCount: number, drawStart: number, drawCount: number): number {
  const from = Math.max(0, drawStart)
  const to = Math.min(indexCount, drawStart + drawCount)
  return to > from ? Math.floor((to - from) / 3) : 0
}

/** Groups three walks one after another for an array material. The windows
 * keep that order only if the groups are ascending and disjoint, so each
 * triangle is visited once, in index order. Otherwise use the stock test. */
export function groupsInIndexOrder(groups: readonly { start: number; count: number }[]): boolean {
  let end = 0
  for (const { start, count } of groups) {
    if (!(start >= end) || !(count >= 0)) return false
    end = start + count
  }
  return true
}

/** Phones only. `?phonescarfit=1` forces it on a desktop for comparison,
 * `?phonescarfit=0` (or `&skip=phoneScarFit`) turns it off. */
export function phoneScarFitEnabled(search: string, coarse: boolean): boolean {
  const flag = new URLSearchParams(search).get('phonescarfit')
  if (flag === '0' || flag === 'off') return false
  if (flag === '1' || flag === 'on') return true
  return coarse
}
