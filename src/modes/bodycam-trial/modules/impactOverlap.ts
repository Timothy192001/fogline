import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import {
  ImpactLedger, fallbackOpacity, isWallMark, markSince, sheetOpacity, coverage,
  type MarkPose, type Opacity, type SpatterSnapshot,
} from '../impactOverlap.ts'

// Reconcile the immediate wall stain planes with the spatter that lands after
// them. Both siblings are found by name, so either can be missing: with no
// spatter, or no stains, nothing here changes anything. Only a stain plane's
// own `visible` flag is ever touched, and only while fresh spatter from the
// same shot lies opaque over its centre on the same face.

const STAIN = 'Wall stain'
const SPATTER = 'Blood spatter'
/** Seconds between full sweeps of the scene for marks that came or went
 * between shots. Placements themselves only change on a shot. */
const SWEEP = 0.5

type Mark = THREE.Mesh

const local = new THREE.Matrix4(), inverse = new THREE.Matrix4()
const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), o = new THREE.Vector3()

/** Bumped by three on every `needsUpdate`, so any rewrite of the data shows. */
function version(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined) {
  return attribute instanceof THREE.BufferAttribute ? attribute.version : attribute ? attribute.data.version : 0
}

function inScene(object: THREE.Object3D, scene: THREE.Scene) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (at === scene) return true
  return false
}

function shown(object: THREE.Object3D) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (!at.visible) return false
  return true
}

/** Anything that would move, reshape or reparent the plane: the stain pool
 * rewrites the corners and matrix and re-adds it to the struck receiver. */
function signature(mark: Mark) {
  return `${mark.parent?.id ?? 0}:${mark.geometry.id}:${version(mark.geometry.getAttribute('position'))}:${mark.matrix.elements.join(',')}`
}

/** The plane in the spatter's own space. Its origin is the impact and the
 * corners are clipped spans around it in metres. */
function pose(mark: Mark, into: THREE.Matrix4): MarkPose | undefined {
  mark.updateWorldMatrix(true, false)
  local.multiplyMatrices(into, mark.matrixWorld).extractBasis(x, y, z)
  o.setFromMatrixPosition(local)
  const position = mark.geometry.getAttribute('position')
  if (!position) return
  let radius = 0
  for (let i = 0; i < position.count; i++) {
    radius = Math.max(radius, Math.abs(position.getX(i)) * x.length(), Math.abs(position.getY(i)) * y.length())
  }
  return { centre: o.toArray(), normal: z.toArray(), right: x.toArray(), up: y.toArray(), radius }
}

function snapshot(mesh: THREE.Mesh): SpatterSnapshot | undefined {
  const { geometry } = mesh
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), born = geometry.getAttribute('born')
  // Loose triangles stamped with their landing time, or this is not the
  // spatter this module knows how to read.
  if (geometry.index || !(position instanceof THREE.BufferAttribute) || !(uv instanceof THREE.BufferAttribute)
    || !(born instanceof THREE.BufferAttribute) || position.itemSize !== 3 || uv.itemSize !== 2 || born.itemSize !== 1) return
  const start = Math.max(0, geometry.drawRange.start)
  const count = Math.min(geometry.drawRange.count, position.count - start)
  return { positions: position.array, uvs: uv.array, born: born.array, start, count }
}

function opacityOf(material: THREE.Material | THREE.Material[]): { key: string; sample: Opacity } {
  const map = Array.isArray(material) ? undefined : (material as THREE.MeshStandardMaterial).map
  const image = map?.image as { data?: ArrayLike<number>; width?: number; height?: number } | undefined
  const sample = image?.data && image.width && image.height
    ? sheetOpacity({ data: image.data, width: image.width, height: image.height })
    : undefined
  return sample ? { key: `${map!.uuid}:${map!.version}`, sample } : { key: 'fallback', sample: fallbackOpacity() }
}

export function registerBodycamModule({ scene, settings, register }: BodycamAPI): void {
  const ledger = new ImpactLedger<Mark>()
  const marks = new Set<Mark>()
  let spatter: THREE.Mesh | undefined
  let opacity: { key: string; sample: Opacity } | undefined
  let lastShot = -Infinity, sweptAt = -Infinity
  let inputs = ''

  /** Find both siblings. Cheap enough twice a second and on every shot. */
  function sweep(now: number) {
    sweptAt = now
    marks.clear()
    spatter = undefined
    scene.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.name === STAIN) marks.add(mesh)
      else if (mesh.name === SPATTER && !spatter) spatter = mesh
    })
  }

  function watch(now: number, since: number) {
    if (now - sweptAt >= SWEEP || now < sweptAt) sweep(now)
    for (const mark of marks) if (!inScene(mark, scene)) marks.delete(mark)
    // Anything that left the scene, or a pool that was disposed, gets its flag back.
    ledger.retain(marks)
    for (const mark of marks) ledger.observe(mark, signature(mark), since)
  }

  function evaluate() {
    const view = spatter && inScene(spatter, scene) && shown(spatter)
      && !(Array.isArray(spatter.material) || !spatter.material.visible) ? snapshot(spatter) : undefined
    // Lowered gore hides the stain planes through their own material, and a
    // missing or hidden spatter has nothing to stand in for them.
    const eligible = settings.gore === 'full' && !!view && view.count > 0
    if (eligible) {
      spatter!.updateWorldMatrix(true, false)
      const next = opacityOf(spatter!.material)
      const { attributes: a } = spatter!.geometry
      const key = [spatter!.id, spatter!.geometry.id, version(a.position), version(a.uv), version(a.born),
        view.start, view.count, next.key, spatter!.matrixWorld.elements.join(',')].join('|')
      if (key !== inputs) {
        inputs = key
        opacity = next
        ledger.invalidate()
      }
      inverse.copy(spatter!.matrixWorld).invert()
      for (const mark of ledger.stale()) {
        const at = pose(mark, inverse)
        const since = ledger.since(mark)
        ledger.measure(mark, at && since !== undefined && isWallMark(at)
          ? coverage(at, since, view, opacity!.sample) : undefined)
      }
    }
    ledger.settle(eligible)
  }

  register({
    // After the stain pool (21) answers a shot, and after the spatter (5) and
    // every other module has landed and moved things for the frame.
    order: 40,
    onInit({ state }) {
      sweep(state.time)
    },
    onShot(state) {
      lastShot = state.time
      // A shot is the only time a stain plane is placed or recycled. Look now,
      // so a reused plane gets its flag back before the next draw.
      sweep(state.time)
      watch(state.time, state.time)
      evaluate()
    },
    onBeforeRender(state) {
      watch(state.time, markSince(state.time, lastShot))
      evaluate()
    },
    dispose() {
      ledger.release()
      marks.clear()
      spatter = opacity = undefined
      inputs = ''
    },
  })
}
