import { Box3, BufferAttribute, BufferGeometry, Vector3, type Camera, type Mesh, type Object3D, type Scene,
  type TypedArray } from 'three'
import { CarvingController, createCarvingJob, distanceToBox, gatherVertices, phoneCarvingEnabled,
  type CarvingBuild, type CarvingHost, type CarvingStats } from '../phoneDistantCarving.ts'

// Phones only. The Weathered stone figure is one ~12k triangle mesh, and on
// a coarse-pointer device most of those triangles are sub-pixel from the
// far end of the corridor. Once the camera is more than 5 m from its bounds
// the mesh draws a lighter indexed copy (45% fewer triangles) built from a
// subset of its own vertices, with the same normals, colours and UVs; back
// inside 4 m it gets its own geometry again. Same mesh, same material, same
// single draw and one shadow caster throughout. Desktops never load any of
// this; `?phonecarving=1` forces it on for comparison, `=0` turns it off.

// Structural subset of the trial registry, so this file builds without it.
interface PhoneCarvingHost {
  scene: Scene
  camera: Camera
  register(hooks: { order: number; onBeforeRender(state?: { camera?: Camera }): void; dispose(): void }): void
}

/** Matches modules/stoneFigure.ts. */
const FIGURE_NAME = 'Weathered stone figure'
/** After the camera modules have placed this frame's view. */
const ORDER = 40
/** Collapses priced per frame while the light copy is built: about 2 ms on a
 * desktop core, so a few ms on a phone, done in roughly a second. */
const BUDGET = 400
const MARK = 'bodycamPhoneDistantCarving'

function triangles(geometry: BufferGeometry) {
  return Math.floor((geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count ?? 0) / 3)
}

/** Plain indexed triangles in one group with ordinary attributes. Anything
 * else (morphs, groups, interleaved data, a partial draw range) keeps its
 * own geometry: the copy would not draw the same thing. */
function thinnable(geometry: BufferGeometry) {
  const index = geometry.index
  const position = geometry.getAttribute('position')
  if (!index || !position || position.itemSize !== 3) return false
  if (geometry.groups.length > 1 || Object.keys(geometry.morphAttributes).length) return false
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return false
  if (index.array.length !== index.count) return false
  for (const name of Object.keys(geometry.attributes)) {
    const a = geometry.getAttribute(name)
    if (!(a instanceof BufferAttribute) || a.array.length !== a.count * a.itemSize || a.count !== position.count) return false
  }
  return true
}

function prepare(original: BufferGeometry): CarvingBuild<BufferGeometry> | null {
  if (!thinnable(original)) return null
  const position = original.getAttribute('position') as BufferAttribute
  const color = original.getAttribute('color') as BufferAttribute | undefined
  const job = createCarvingJob({
    position: position.array,
    index: original.index!.array,
    color: color?.itemSize === 3 ? color.array : undefined,
  })
  if (!job) return null
  let built: BufferGeometry | null = null
  return {
    step: budget => job.step(budget),
    result() {
      if (built) return built
      const { vertices, index } = job.result()
      const light = new BufferGeometry()
      light.name = `${original.name || FIGURE_NAME} (distant)`
      light.userData[MARK] = true
      for (const [name, value] of Object.entries(original.attributes)) {
        const a = value as BufferAttribute
        const Type = a.array.constructor as new (length: number) => TypedArray
        const data = gatherVertices(a.array as Float32Array, a.itemSize, vertices, n => new Type(n) as Float32Array)
        const copy = new BufferAttribute(data, a.itemSize, a.normalized)
        copy.name = a.name
        light.setAttribute(name, copy)
      }
      const indices = vertices.length <= 65536 ? Uint16Array.from(index) : index
      light.setIndex(new BufferAttribute(indices, 1))
      // Cull and sort exactly as the original does: the same bounds.
      if (!original.boundingBox) original.computeBoundingBox()
      if (!original.boundingSphere) original.computeBoundingSphere()
      light.boundingBox = original.boundingBox!.clone()
      light.boundingSphere = original.boundingSphere!.clone()
      built = light
      return light
    },
  }
}

export function registerBodycamModule(host: PhoneCarvingHost): void {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const search = typeof location === 'undefined' ? '' : location.search
  if (!phoneCarvingEnabled(search, coarse)) return
  const { scene } = host
  let camera = host.camera
  const eye = new Vector3(), box = new Box3(), bounds = [0, 0, 0, 0, 0, 0]

  const adapter: CarvingHost<Mesh, BufferGeometry> = {
    find() {
      let found: Mesh | null = null
      scene.traverse(o => {
        if (!found && o.name === FIGURE_NAME && (o as Mesh).isMesh) found = o as Mesh
      })
      return found
    },
    present(mesh) {
      let o: Object3D = mesh
      while (o.parent) o = o.parent
      return o === scene
    },
    geometry: mesh => mesh.geometry,
    setGeometry(mesh, geometry) { mesh.geometry = geometry },
    distance(mesh) {
      const geometry = mesh.geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return NaN
      mesh.updateWorldMatrix(true, false)
      camera.updateWorldMatrix(true, false)
      box.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld)
      box.min.toArray(bounds, 0)
      box.max.toArray(bounds, 3)
      eye.setFromMatrixPosition(camera.matrixWorld)
      return distanceToBox(eye.x, eye.y, eye.z, bounds)
    },
    triangles,
    prepare,
    release(derived) {
      // Never the stone figure's own geometry: only copies made above.
      if (derived.userData[MARK]) derived.dispose()
    },
  }
  const controller = new CarvingController(adapter, { budget: BUDGET })

  // Diagnostics for a remote debugger: window.bodycamPhoneCarving.
  const stats = controller.stats
  const w = window as { bodycamPhoneCarving?: CarvingStats }
  w.bodycamPhoneCarving = stats
  let disposed = false

  host.register({
    order: ORDER,
    onBeforeRender(state) {
      if (disposed) return
      if (state?.camera) camera = state.camera
      controller.update()
    },
    dispose() {
      if (disposed) return
      disposed = true
      controller.dispose()
      if (w.bodycamPhoneCarving === stats) delete w.bodycamPhoneCarving
    },
  })
}
