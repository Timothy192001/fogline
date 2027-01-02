import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { bracesFit, buildKneeBraces, findBraceBay } from '../timberKneeBraces.ts'
import { followWard } from '../wardWarningLamp.ts'

/**
 * A pair of curved knee braces where the crossbeam at z = -2.35 meets its
 * two wall posts. They go up only when the asylum's own wood batch shows
 * that bay (posts, capitals and soffit where expected, mirrored), and they
 * wear the hall's wood material, so the scanned timber, varnish wear and
 * beam metering all match the rib they hang from. One draw call for both.
 */
function mount(hall: THREE.Object3D) {
  const wood = hall.children.find(o => o.name === 'Asylum wood')
  if (!(wood instanceof THREE.Mesh) || !(wood.material instanceof THREE.Material)) return () => {}
  wood.updateMatrix()
  if (!wood.matrix.equals(new THREE.Matrix4())) return () => {}
  const source: THREE.BufferGeometry = wood.geometry
  const position = source.getAttribute('position')
  if (!position) return () => {}
  const bay = findBraceBay([{ position: position.array, index: source.index?.array }])
  if (!bay) return () => {}
  const sheet = buildKneeBraces(bay)
  if (!bracesFit(sheet, bay)) return () => {}

  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  geometry.setIndex(sheet.index)
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, wood.material)
  mesh.name = 'Timber knee braces'
  // The torch from a low hold throws their curve up onto the ceiling.
  mesh.castShadow = mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  hall.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose() // the material belongs to the asylum
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  // Even a refusal is cached until the hall changes, so the scan runs once.
  const sync = followWard<THREE.Object3D>(mount)
  register({
    onBeforeRender() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
