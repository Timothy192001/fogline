import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { chandelierGeometry, followCentreLamp } from '../wardChandelier.ts'

function mount(lamp: THREE.Object3D) {
  if (!(lamp instanceof THREE.Mesh)) return () => {}
  const { position, color, index } = chandelierGeometry()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()

  // Borrow the hall's iron and let the existing pendulum drive everything.
  const crown = new THREE.Mesh(geometry, lamp.material)
  crown.name = 'Ward chandelier'
  crown.castShadow = crown.receiveShadow = true
  crown.userData.bodycamNoCollide = true
  lamp.add(crown)
  return () => {
    crown.removeFromParent()
    geometry.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followCentreLamp(mount)
  register({
    order: -140, // just after ceilingLamps
    onUpdate() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
