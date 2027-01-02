import { Matrix4, Mesh, Vector3, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute,
  type Intersection, type Object3D, type Raycaster, type Scene } from 'three'
import { buildSightRanges, createRuns, type SightRanges } from '../phoneSight.ts'
import { fullScanTriangles, groupsInIndexOrder, isScarProbe, phoneScarFitEnabled, probeWindows } from '../phoneScarFit.ts'

// Phones only. When a round hits the hall, the impact module (order 5) fits
// its scar to the surface with up to twelve 6 cm corner probes, and three
// tests each of them against every triangle of the merged asylum mesh that
// was hit: thousands per probe, for a segment shorter than a finger.
//
// For the length of the impact module's shot hook only, each static indexed
// hall mesh gets a raycast that recognises a fit probe by its length, keeps
// just the static triangle ranges (phoneSight.ts) whose box the probe meets,
// and hands those to three's own method through the draw range. Same hits,
// same faces, same order, so the same scar size. The shot's own ray, the
// tracker's sight lines and the flashlight never see the swap: the first is
// metres long and goes straight to the stock test, the others run outside
// the shot. Raycasts and draw ranges are put back after every probe, after
// the impact hook, every frame and on disposal.

// Structural subset of the trial registry, so this file builds without it.
interface ScarFitHost {
  scene: Scene
  register(hooks: { order: number; onShot?(): void; onUpdate?(): void; dispose(): void }): void
}

/** modules/impacts.ts casts its fit probes from its order 5 shot hook. The
 * install hook runs just before it. The restore hook shares its order, and
 * the registry breaks ties by file name, so 'phoneScarFit' runs right after
 * 'impacts' and before 'spatter' and 'wounds'. */
const IMPACT_ORDER = 5
const BEFORE = 1e-3
/** Matches modules/asylum.ts. No hall, nothing to do. */
const HALL_NAME = 'Asylum corridor'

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
 * repeats, walks its groups out of order or already has its own raycast keeps
 * the stock path. */
function supported(object: Object3D): object is Mesh {
  const mesh = object as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return false
  if (own(mesh, 'raycast') || mesh.raycast !== original || mesh.material === undefined) return false
  if (mesh.morphTargetInfluences?.length) return false
  const geometry = mesh.geometry as BufferGeometry | undefined
  if (!geometry?.isBufferGeometry || !geometry.index) return false
  if (Array.isArray(mesh.material) && !groupsInIndexOrder(geometry.groups)) return false
  const position = geometry.getAttribute('position')
  if (!position || position.itemSize !== 3) return false
  return Object.keys(geometry.morphAttributes).length === 0
}

function current(plan: Plan, geometry: BufferGeometry) {
  return plan.index === geometry.index && plan.position === geometry.getAttribute('position') &&
    plan.indexVersion === plan.index.version && plan.positionVersion === version(plan.position)
}

/** One-off cut of a geometry into phoneSight's static triangle ranges. */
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
  const indices = index.array.length === index.count ? index.array
    : Array.from({ length: index.count }, (_, i) => index.getX(i))
  return {
    ranges: buildSightRanges(corners, indices),
    index, position, indexVersion: index.version, positionVersion: version(position),
  }
}

export function registerBodycamModule(host: ScarFitHost): void {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (!phoneScarFitEnabled(location.search, coarse)) return
  const { scene } = host

  const plans = new WeakMap<BufferGeometry, Plan>()
  const swapped = new Map<Mesh, Swap>()
  const runs = createRuns()
  const inverse = new Matrix4(), from = new Vector3(), to = new Vector3()
  // Diagnostics for a remote debugger: window.bodycamPhoneScarFit. `probes`
  // took the fast path, `passed` were longer rays left alone, `fallback` were
  // probes the windows could not bound. `triangles` is what a full scan would
  // have tested for the accelerated probes, `tested` what was.
  const stats = { meshes: 0, ranges: 0, shots: 0, probes: 0, passed: 0, fallback: 0, triangles: 0, tested: 0 }
  let disposed = false

  function scarFitRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
    const swap = swapped.get(this)
    if (!swap) return original.call(this, raycaster, intersects)
    const { near, far, ray } = raycaster
    if (!isScarProbe(near, far)) {
      stats.passed++
      return swap.previous.call(this, raycaster, intersects)
    }
    const geometry = this.geometry
    const ranges = swap.plan.ranges
    const length = ray.direction.length()
    const material = this.material
    // Anything the segment cannot bound exactly goes the stock way.
    if (!ranges || !current(swap.plan, geometry) || !(length > 0) || !Number.isFinite(length) ||
      this.matrixWorld.determinant() === 0 || material === undefined ||
      (Array.isArray(material) && !groupsInIndexOrder(geometry.groups))) {
      stats.fallback++
      return swap.previous.call(this, raycaster, intersects)
    }
    // Three keeps a hit if its world distance from the origin is in
    // [near, far]. Such a point lies on this segment, and so inside its
    // triangle's padded box. The mesh space segment is the affine image of it.
    inverse.copy(this.matrixWorld).invert()
    from.copy(ray.direction).multiplyScalar(near / length).add(ray.origin).applyMatrix4(inverse)
    to.copy(ray.direction).multiplyScalar(far / length).add(ray.origin).applyMatrix4(inverse)
    const draw = geometry.drawRange
    const start = draw.start, count = draw.count
    probeWindows(ranges, from, to, start, count, runs)
    stats.probes++
    stats.triangles += fullScanTriangles(ranges.indexCount, start, count)
    stats.tested += runs.triangles
    if (!runs.length) return
    try {
      // Ascending windows: three pushes hits in the same order as one pass
      // over the whole draw range, so the sort by distance ties the same way.
      for (let r = 0; r < runs.length; r++) {
        draw.start = runs.start[r]
        draw.count = runs.count[r]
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

  /** Cut at most one new or changed hall geometry per frame, ahead of the
   * first shot. A mesh without a plan yet keeps the stock test. */
  function prepare() {
    const root = hall()
    if (!root) return
    let budget = 1
    root.traverse(o => {
      if (!budget || !supported(o)) return
      const p = plans.get(o.geometry)
      if (p && current(p, o.geometry)) return
      budget--
      plans.set(o.geometry, plan(o.geometry))
    })
  }

  function install() {
    restore()
    const root = hall()
    if (!root) return
    let meshes = 0, ranges = 0
    root.traverse(o => {
      if (!supported(o)) return
      const p = plans.get(o.geometry)
      if (!p?.ranges || !current(p, o.geometry)) return
      meshes++
      ranges += p.ranges.start.length - 1
      swapped.set(o, { own: own(o, 'raycast'), previous: o.raycast, plan: p })
      o.raycast = scarFitRaycast
    })
    stats.meshes = meshes
    stats.ranges = ranges
    if (meshes) stats.shots++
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
    const w = window as { bodycamPhoneScarFit?: typeof stats }
    if (w.bodycamPhoneScarFit === stats) delete w.bodycamPhoneScarFit
  }

  ;(window as { bodycamPhoneScarFit?: typeof stats }).bodycamPhoneScarFit = stats
  host.register({
    order: IMPACT_ORDER - BEFORE,
    onShot() { if (!disposed) install() },
    onUpdate() {
      // Nothing should still be swapped here. If the restore hook ever
      // failed, put things back before anything else casts a ray.
      restore()
      if (!disposed) prepare()
    },
    dispose,
  })
  host.register({
    order: IMPACT_ORDER,
    onShot: restore,
    dispose,
  })
}
