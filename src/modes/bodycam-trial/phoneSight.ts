// Segment culling for the tracker's line-of-sight probes on phones. Pure data,
// no three import, so node can test it against brute force.
//
// A static indexed mesh is cut, in index order, into short runs of contiguous
// triangles ("ranges"), each with a local-space box. Consecutive ranges are
// gathered into blocks with their own box. A probe is a finite segment from
// the camera to a point on a figure; any triangle it can hit lies on the
// segment, so it lies inside its range's box. Ranges whose padded box misses
// the segment are skipped, the rest go to the renderer's own triangle test.
// Index order keeps a builder's parts together, so the boxes stay tight.

export interface Vec3 { x: number; y: number; z: number }

export interface RangeOptions {
  /** Triangles per range at most. */
  maxTriangles?: number
  /** Box diagonal, metres in mesh space, past which a range stops growing.
   * A single larger triangle (a wall panel, the floor) still gets its own. */
  maxExtent?: number
  /** Ranges per block. */
  blockSize?: number
}

export const RANGE_DEFAULTS = { maxTriangles: 24, maxExtent: 0.9, blockSize: 16 } as const

/** Squared: a big face may take a twin that grows its diagonal 2 percent. */
const GROWTH = 1.02 ** 2

export interface SightRanges {
  /** Index count covered, a multiple of 3. Ranges tile [0, indexCount). */
  readonly indexCount: number
  /** Range i covers indices [start[i], start[i + 1]). One extra entry. */
  readonly start: Uint32Array
  /** Six floats per range, min xyz then max xyz, already padded. */
  readonly bounds: Float32Array
  /** Block b covers ranges [blockStart[b], blockStart[b + 1]). */
  readonly blockStart: Uint32Array
  readonly blockBounds: Float32Array
  /** Padding applied to every box, mesh units. */
  readonly pad: number
}

/** Half-open index windows [start, start + count), in index units, ascending. */
export interface Runs {
  start: number[]
  count: number[]
  length: number
  /** Triangles handed to the exact test. */
  triangles: number
}

export function createRuns(): Runs {
  return { start: [], count: [], length: 0, triangles: 0 }
}

/** Positions are xyz triples, indices point into them. Returns null for data
 * the exact test would read differently: a partial triangle, a bad index or a
 * non-finite corner. Callers then keep the unaccelerated path. */
export function buildSightRanges(position: ArrayLike<number>, index: ArrayLike<number>,
  options: RangeOptions = {}): SightRanges | null {
  const maxTriangles = Math.max(1, Math.floor(options.maxTriangles ?? RANGE_DEFAULTS.maxTriangles))
  const maxExtent = Math.max(0, options.maxExtent ?? RANGE_DEFAULTS.maxExtent)
  const blockSize = Math.max(1, Math.floor(options.blockSize ?? RANGE_DEFAULTS.blockSize))
  const limit = maxExtent * maxExtent
  const vertices = Math.floor(position.length / 3)
  const indexCount = index.length
  if (indexCount % 3 !== 0 || position.length % 3 !== 0) return null

  // Overall extent first: it scales the padding.
  let span = 0
  for (let i = 0; i < position.length; i++) {
    const v = position[i]
    if (!Number.isFinite(v)) return null
    span = Math.max(span, Math.abs(v))
  }
  // Float32 boxes round each coordinate by up to half an ulp. The exact test
  // runs in doubles on the same float corners, and the segment end points come
  // through a matrix inverse. A tenth of a millimetre at hall scale is ample
  // and still far below any gap between parts.
  const pad = Math.max(1e-5, span * 4e-6)

  const starts: number[] = [0]
  const boxes: number[] = []
  let count = 0
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  const close = () => {
    boxes.push(x0 - pad, y0 - pad, z0 - pad, x1 + pad, y1 + pad, z1 + pad)
  }
  for (let t = 0; t < indexCount; t += 3) {
    let a0 = Infinity, b0 = Infinity, c0 = Infinity, a1 = -Infinity, b1 = -Infinity, c1 = -Infinity
    for (let k = 0; k < 3; k++) {
      const v = index[t + k]
      if (!(Number.isInteger(v) && v >= 0 && v < vertices)) return null
      const px = position[3 * v], py = position[3 * v + 1], pz = position[3 * v + 2]
      a0 = Math.min(a0, px); b0 = Math.min(b0, py); c0 = Math.min(c0, pz)
      a1 = Math.max(a1, px); b1 = Math.max(b1, py); c1 = Math.max(c1, pz)
    }
    if (count) {
      // Squared diagonals, before and after taking this triangle.
      const ex = Math.max(x1, a1) - Math.min(x0, a0), ey = Math.max(y1, b1) - Math.min(y0, b0)
      const ez = Math.max(z1, c1) - Math.min(z0, c0)
      const after = ex * ex + ey * ey + ez * ez
      const before = (x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2
      // Let a range that is already one big face take its twin, which barely
      // grows it. Otherwise stop at the size limit.
      if (count >= maxTriangles || (after > limit && after > before * GROWTH)) {
        close()
        starts.push(t)
        count = 0
        x0 = y0 = z0 = Infinity
        x1 = y1 = z1 = -Infinity
      }
    }
    x0 = Math.min(x0, a0); y0 = Math.min(y0, b0); z0 = Math.min(z0, c0)
    x1 = Math.max(x1, a1); y1 = Math.max(y1, b1); z1 = Math.max(z1, c1)
    count++
  }
  if (count) close()
  if (indexCount) starts.push(indexCount)

  const ranges = boxes.length / 6
  const blockStart: number[] = []
  const blockBoxes: number[] = []
  for (let r = 0; r < ranges; r += blockSize) {
    blockStart.push(r)
    const end = Math.min(ranges, r + blockSize)
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    for (let i = r; i < end; i++) {
      for (let k = 0; k < 3; k++) {
        box[k] = Math.min(box[k], boxes[6 * i + k])
        box[k + 3] = Math.max(box[k + 3], boxes[6 * i + k + 3])
      }
    }
    blockBoxes.push(...box)
  }
  blockStart.push(ranges)
  return {
    indexCount,
    start: Uint32Array.from(starts),
    bounds: Float32Array.from(boxes),
    blockStart: Uint32Array.from(blockStart),
    blockBounds: Float32Array.from(blockBoxes),
    pad,
  }
}

/** Float32 rounding of the boxes can only shrink them by an ulp, which the
 * padding (applied before rounding) already covers. The slab test runs in
 * doubles and treats the segment as closed at both ends. */
function overlaps(boxes: Float32Array, i: number, from: Vec3, to: Vec3): boolean {
  let enter = 0, leave = 1
  const o = 6 * i
  for (let axis = 0; axis < 3; axis++) {
    const a = axis === 0 ? from.x : axis === 1 ? from.y : from.z
    const d = (axis === 0 ? to.x : axis === 1 ? to.y : to.z) - a
    const min = boxes[o + axis], max = boxes[o + axis + 3]
    if (d === 0) {
      if (a < min || a > max) return false
      continue
    }
    let t0 = (min - a) / d, t1 = (max - a) / d
    if (t0 > t1) { const s = t0; t0 = t1; t1 = s }
    if (t0 > enter) enter = t0
    if (t1 < leave) leave = t1
    if (enter > leave) return false
  }
  return true
}

/** Collects the ranges whose box meets the closed segment from-to, in mesh
 * space. Neighbouring windows closer than `gap` triangles are joined: one
 * exact pass over a few extra triangles costs less than another call. A
 * non-finite end point selects everything, which is always safe. */
export function selectRuns(ranges: SightRanges, from: Vec3, to: Vec3, runs: Runs = createRuns(), gap = 0): Runs {
  runs.length = 0
  runs.triangles = 0
  const { start, bounds, blockStart, blockBounds, indexCount } = ranges
  const push = (s: number, e: number) => {
    const n = runs.length
    if (n && s - (runs.start[n - 1] + runs.count[n - 1]) <= 3 * gap) {
      runs.count[n - 1] = e - runs.start[n - 1]
      return
    }
    runs.start[n] = s
    runs.count[n] = e - s
    runs.length = n + 1
  }
  if (![from.x, from.y, from.z, to.x, to.y, to.z].every(Number.isFinite)) {
    if (indexCount) push(0, indexCount)
  } else {
    for (let b = 0; b + 1 < blockStart.length; b++) {
      if (!overlaps(blockBounds, b, from, to)) continue
      for (let r = blockStart[b]; r < blockStart[b + 1]; r++) {
        if (overlaps(bounds, r, from, to)) push(start[r], start[r + 1])
      }
    }
  }
  for (let i = 0; i < runs.length; i++) runs.triangles += runs.count[i] / 3
  return runs
}

/** Window [start, start + count) clipped to a draw range, which may run to
 * Infinity. Returns null if nothing is left. */
export function clipRun(start: number, count: number, drawStart: number, drawCount: number) {
  const from = Math.max(start, drawStart)
  const to = Math.min(start + count, drawStart + drawCount)
  return to > from ? { start: from, count: to - from } : null
}

/** Phones only. `?phonesight=1` forces it on a desktop for comparison,
 * `?phonesight=0` (or `&skip=phoneSight`) turns it off. */
export function phoneSightEnabled(search: string, coarse: boolean): boolean {
  const flag = new URLSearchParams(search).get('phonesight')
  if (flag === '0' || flag === 'off') return false
  if (flag === '1' || flag === 'on') return true
  return coarse
}
