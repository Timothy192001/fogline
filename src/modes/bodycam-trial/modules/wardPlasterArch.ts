import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { buildWardPlasterArch } from '../wardPlasterArch.ts'
import { followWard } from '../wardWarningLamp.ts'

function mount(hall: THREE.Object3D) {
  // Borrow the actual plaster, including its evolving scan maps, peeling
  // paint and flashlight response. The hall owns the material and textures.
  const wall = hall.getObjectByName('Asylum wall')
  if (!(wall instanceof THREE.Mesh && wall.material instanceof THREE.MeshStandardMaterial)) return () => {}

  const data = buildWardPlasterArch()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2))
  geometry.setIndex(data.index)
  geometry.computeVertexNormals()
  const arch = new THREE.Mesh(geometry, wall.material)
  arch.name = 'Ward plaster arch'
  arch.castShadow = arch.receiveShadow = true
  hall.add(arch)
  return () => {
    arch.removeFromParent()
    geometry.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followWard(mount)
  register({
    onBeforeRender() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
