import { buildSightRanges, clipRun, createRuns, selectRuns, type SightRanges, type Vec3 } from './phoneSight.ts'

interface Attribute {
  array: ArrayLike<number>
  version: number
}

interface Batch {
  index: Attribute
  attributes: { position: Attribute }
  drawRange: { start: number; count: number }
}

interface Plan {
  position: Attribute
  index: Attribute
  vertices: Attribute['array']
  indices: Attribute['array']
  positionVersion: number
  indexVersion: number
  ranges: SightRanges | null
}

function current(batch: Batch, plan: Plan) {
  const { index, attributes: { position } } = batch
  return position === plan.position && index === plan.index &&
    position.array === plan.vertices && index.array === plan.indices &&
    position.version === plan.positionVersion && index.version === plan.indexVersion
}

function aligned(n: number) {
  return Number.isSafeInteger(n) && n >= 0 && n % 3 === 0
}

/** One cache per trial, shared by meshes that use the same geometry. The
 * hall can stream in or disappear without holding onto its vertex buffers. */
export function createConvergenceProbe() {
  const plans = new WeakMap<Batch, Plan>()
  const runs = createRuns()
  let canBuild = true

  function prepare(batch: Batch) {
    const cached = plans.get(batch)
    if (cached) {
      if (current(batch, cached)) return !!cached.ranges
      // Let the original handle this change. Reconsider on a later frame.
      plans.delete(batch)
      return false
    }
    if (!canBuild) return false
    canBuild = false
    const { index, attributes: { position } } = batch
    const ranges = buildSightRanges(position.array, index.array)
    plans.set(batch, {
      index, position, vertices: position.array, indices: index.array,
      indexVersion: index.version, positionVersion: position.version, ranges,
    })
    return !!ranges
  }

  /** The exact callback sees the original index buffer, so face numbers and
   * equal-distance ties retain their original order. Only adjacent runs merge. */
  function cast(batch: Batch, from: Vec3, to: Vec3, exact: () => void) {
    const plan = plans.get(batch)
    const draw = batch.drawRange
    const { start, count } = draw
    if (!plan?.ranges || !current(batch, plan) || !aligned(start) ||
        !(count === Infinity || aligned(count))) return exact()

    selectRuns(plan.ranges, from, to, runs)
    try {
      for (let i = 0; i < runs.length; i++) {
        const part = clipRun(runs.start[i], runs.count[i], start, count)
        if (!part) continue
        draw.start = part.start
        draw.count = part.count
        exact()
      }
    } finally {
      draw.start = start
      draw.count = count
    }
  }

  return { beginFrame() { canBuild = true }, prepare, cast }
}
