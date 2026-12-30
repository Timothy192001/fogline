import { Matrix4, Mesh, Vector3, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute,
  type Intersection, type Object3D, type Raycaster, type Scene } from 'three'
import { canTrack, type TrackingState } from '../hud.ts'
import { buildSightRanges, clipRun, createRuns, phoneSightEnabled, selectRuns, type SightRanges } from '../phoneSight.ts'

// Phones only. The tracker's after-render line-of-sight probes run against
// the merged asylum meshes, roughly 27k triangles, and three tests every one
// of them per probe. Just for the duration of those probes, each static
// indexed hall mesh gets a raycast that skips the runs of triangles whose
// bounds the camera-to-target segment never meets, and hands the rest to
// three's own method through the draw range. Same hits, same faces, same
// order; nothing else in the frame sees the swap.

// Structural subset of the trial registry, so this file builds without it.
interface PhoneSightHost {
  scene: Scene
  state: TrackingState
  register(hooks: { order: number; onAfterRender(): void; dispose(): void }): void
}

/** The tracker's after-render hook. Ours bracket it as tightly as the
 * registry's ordering allows. */
const HUD_ORDER = 100
const BRACKET = 1e-3
/** Matches modules/asylum.ts. No hall, nothing to do. */
const HALL_NAME = 'Asylum corridor'
/** Join windows closer than this many triangles into one call. */
const JOIN_GAP = 4

type Position = BufferAttribute | InterleavedBufferAttribute
type Cast = Mesh['raycast']

interface Plan {
  ranges: SightRanges | null
  index: BufferAttribute
  position: Position
  indexVersion: number
  positionVersion: number
}

interface Swap { own: boolean; previous: Cast; plan: Plan }

const original: Cast = Mesh.prototype.raycast
const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key)

function version(attribute: Position) {
  return 'isInterleavedBufferAttribute' in attribute && attribute.isInterleavedBufferAttribute
    ? attribute.data.version : (attribute as BufferAttribute).version
}

/** Plain meshes with static indexed triangles only. Anything that bends,
 * repeats or already has its own raycast keeps the stock path. */
function supported(object: Object3D): object is Mesh {
  const mesh = object as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return false
  if (own(mesh, 'raycast') || mesh.raycast !== original || mesh.material === undefined) return false
  if (mesh.morphTargetInfluences?.length) return false
  const geometry = mesh.geometry as BufferGeometry | undefined
  if (!geometry?.isBufferGeometry || !geometry.index) return false
  const position = geometry.getAttribute('position')
  if (!position || position.itemSize !== 3) return false
  return Object.keys(geometry.morphAttributes).length === 0
}

function current(plan: Plan, geometry: BufferGeometry) {
  return plan.index === geometry.index && plan.position === geometry.getAttribute('position') &&
    plan.indexVersion === plan.index.version && plan.positionVersion === version(plan.position)
}

function plan(geometry: BufferGeometry): Plan {
  const index = geometry.index!
  const position = geometry.getAttribute('position')
  const plain = !('isInterleavedBufferAttribute' in position && position.isInterleavedBufferAttribute) &&
    !position.normalized && position.array.length === 3 * position.count
  let corners: ArrayLike<number> = position.array
  if (!plain) {
    // Read through the accessor, exactly as the triangle test will.
    const copy = new Float32Array(3 * position.count)
    for (let i = 0; i < position.count; i++) {
      copy[3 * i] = position.getX(i)
      copy[3 * i + 1] = position.getY(i)
      copy[3 * i + 2] = position.getZ(i)
    }
    corners = copy
  }
  const indices = index.array.length === index.count ? index.array : Array.from({ length: index.count }, (_, i) => index.getX(i))
  return {
    ranges: buildSightRanges(corners, indices),
    index, position, indexVersion: index.version, positionVersion: version(position),
  }
}

export function registerBodycamModule(host: PhoneSightHost): void {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (!phoneSightEnabled(location.search, coarse)) return
  const { scene } = host

  const plans = new WeakMap<BufferGeometry, Plan>()
  const swapped = new Map<Mesh, Swap>()
  const meshes: Mesh[] = []
  const runs = createRuns()
  const inverse = new Matrix4(), from = new Vector3(), to = new Vector3()
  // Diagnostics for a remote debugger: window.bodycamPhoneSight.
  const stats = { meshes: 0, ranges: 0, probes: 0, triangles: 0, tested: 0 }
  let disposed = false

  function sightRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
    const swap = swapped.get(this)
    const geometry = this.geometry
    const ranges = swap?.plan.ranges
    const { near, far, ray } = raycaster
    const length = ray.direction.length()
    // Anything the segment test cannot bound exactly goes the stock way.
    if (!swap || !ranges || !current(swap.plan, geometry) || !(far >= near && near >= 0) || !Number.isFinite(far) ||
      !(length > 0) || this.matrixWorld.determinant() === 0) {
      return swap ? swap.previous.call(this, raycaster, intersects) : original.call(this, raycaster, intersects)
    }
    // Three keeps a hit if its world distance from the origin is in
    // [near, far]. Such a point lies on this segment, and so inside its
    // triangle's box. The mesh space segment is the affine image of it.
    inverse.copy(this.matrixWorld).invert()
    from.copy(ray.direction).multiplyScalar(near / length).add(ray.origin).applyMatrix4(inverse)
    to.copy(ray.direction).multiplyScalar(far / length).add(ray.origin).applyMatrix4(inverse)
    selectRuns(ranges, from, to, runs, JOIN_GAP)
    stats.probes++
    stats.triangles += ranges.indexCount / 3
    if (!runs.length) return
    const draw = geometry.drawRange
    const start = draw.start, count = draw.count
    try {
      for (let r = 0; r < runs.length; r++) {
        const part = clipRun(runs.start[r], runs.count[r], start, count)
        if (!part) continue
        stats.tested += part.count / 3
        draw.start = part.start
        draw.count = part.count
        swap.previous.call(this, raycaster, intersects)
      }
    } finally {
      draw.start = start
      draw.count = count
    }
  }

  function hall() {
    for (const child of scene.children) if (child.name === HALL_NAME) return child
    return null
  }

  function install() {
    restore()
    const root = hall()
    if (!root) return
    meshes.length = 0
    root.traverse(o => { if (supported(o)) meshes.push(o) })
    // Spread the one-off cut over frames: at most one new geometry each.
    // A mesh without a plan yet keeps the stock test.
    let budget = 1
    let ranges = 0
    for (const mesh of meshes) {
      let p = plans.get(mesh.geometry)
      if (!p || !current(p, mesh.geometry)) {
        if (!budget) continue
        budget--
        plans.set(mesh.geometry, p = plan(mesh.geometry))
      }
      if (!p.ranges) continue
      ranges += p.ranges.start.length - 1
      swapped.set(mesh, { own: own(mesh, 'raycast'), previous: mesh.raycast, plan: p })
      mesh.raycast = sightRaycast
    }
    stats.meshes = swapped.size
    stats.ranges = ranges
  }

  function restore() {
    for (const [mesh, { own: had, previous }] of swapped) {
      if (had) mesh.raycast = previous
      else delete (mesh as Partial<Pick<Mesh, 'raycast'>>).raycast
    }
    swapped.clear()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    restore()
    meshes.length = 0
    const w = window as { bodycamPhoneSight?: typeof stats }
    if (w.bodycamPhoneSight === stats) delete w.bodycamPhoneSight
  }

  ;(window as { bodycamPhoneSight?: typeof stats }).bodycamPhoneSight = stats
  host.register({
    order: HUD_ORDER - BRACKET,
    onAfterRender() { if (!disposed && canTrack(host.state)) install() },
    dispose,
  })
  host.register({
    order: HUD_ORDER + BRACKET,
    onAfterRender: restore,
    dispose,
  })
}
