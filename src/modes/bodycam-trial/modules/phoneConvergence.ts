import { BufferAttribute, Matrix4, Mesh, StaticDrawUsage, Vector3,
  type BufferGeometry, type Object3D } from 'three'
import { CONVERGENCE_RANGE } from '../closeBeam.ts'
import { createConvergenceProbe } from '../phoneConvergence.ts'
import type { BodycamAPI } from '../registry.ts'

const CLOSE_BEAM_ORDER = 41
const original = Mesh.prototype.raycast

type Batch = BufferGeometry & { index: BufferAttribute; attributes: { position: BufferAttribute } }

// The hall builder uses plain Float32 xyz and unsigned triangle indices.
// Multiple materials visit groups in declaration order, not necessarily
// index order. Leave those and all custom/deformed meshes alone.
function supported(mesh: Mesh, geometry: BufferGeometry): geometry is Batch {
  if (!geometry?.isBufferGeometry || !mesh.material || Array.isArray(mesh.material) ||
      mesh.getVertexPosition !== Mesh.prototype.getVertexPosition ||
      mesh.morphTargetInfluences?.length || Object.keys(geometry.morphAttributes).length) return false
  const { index, attributes: { position } } = geometry
  return index instanceof BufferAttribute && position instanceof BufferAttribute &&
    index.usage === StaticDrawUsage && position.usage === StaticDrawUsage &&
    !index.normalized && !position.normalized && index.itemSize === 1 && position.itemSize === 3 &&
    index.getX === BufferAttribute.prototype.getX && position.getX === BufferAttribute.prototype.getX &&
    position.getY === BufferAttribute.prototype.getY && position.getZ === BufferAttribute.prototype.getZ &&
    (index.array instanceof Uint16Array || index.array instanceof Uint32Array) &&
    position.array instanceof Float32Array && index.count === index.array.length &&
    position.count * 3 === position.array.length
}

function visibleHall(object: Object3D) {
  return object.visible && (object.name === 'Asylum corridor' || object.name === 'Trial corridor')
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return

  const probe = createConvergenceProbe()
  const swapped = new Map<Mesh, Batch>()
  const inverse = new Matrix4(), from = new Vector3(), to = new Vector3()
  let disposed = false

  function restore() {
    for (const mesh of swapped.keys()) {
      if (mesh.raycast === cast) delete (mesh as Partial<Mesh>).raycast
    }
    swapped.clear()
  }

  const cast: Mesh['raycast'] = function (this: Mesh, caster, hits) {
    const geometry = swapped.get(this)
    const { ray, near, far } = caster
    const exact = () => original.call(this, caster, hits)
    try {
      if (!geometry || this.geometry !== geometry || !supported(this, geometry) ||
          near !== 0 || far !== CONVERGENCE_RANGE) return exact()

      // closeBeam updates the hall's world matrices immediately before the
      // cast. Transform both endpoints now, including any nonuniform scale.
      const determinant = this.matrixWorld.determinant()
      const length = ray.direction.length()
      if (!Number.isFinite(determinant) || !determinant || !Number.isFinite(length) || !length) return exact()
      inverse.copy(this.matrixWorld).invert()
      from.copy(ray.origin).applyMatrix4(inverse)
      to.copy(ray.direction).multiplyScalar(far / length).add(ray.origin).applyMatrix4(inverse)
      probe.cast(geometry, from, to, exact)
    } catch (error) {
      restore()
      throw error
    }
  }

  function install() {
    restore()
    if (disposed) return
    const hall = scene.children.find(visibleHall)
    if (!hall) return
    probe.beginFrame()
    try {
      for (const mesh of hall.children) {
        if (!mesh.visible || Object.getPrototypeOf(mesh) !== Mesh.prototype ||
            !(mesh instanceof Mesh) || mesh.raycast !== original || Object.hasOwn(mesh, 'raycast') ||
            !Object.isExtensible(mesh)) continue
        const geometry = mesh.geometry
        if (!supported(mesh, geometry) || !probe.prepare(geometry)) continue
        swapped.set(mesh, geometry)
        mesh.raycast = cast
      }
    } catch (error) {
      restore()
      throw error
    }
  }

  function dispose() {
    disposed = true
    restore()
  }

  // Registry ties follow filename order: closeBeam, phoneConvergence,
  // phoneHaze. Restore even when closeBeam skipped its 20 Hz sample or the
  // registry disabled it after a failure.
  register({ order: CLOSE_BEAM_ORDER - 0.001, onBeforeRender: install, dispose })
  register({ order: CLOSE_BEAM_ORDER, onBeforeRender: restore, dispose })
}
