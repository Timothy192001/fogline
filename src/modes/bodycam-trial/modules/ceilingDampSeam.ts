import * as THREE from 'three'
import { HALL } from '../asylum.ts'
import { SEAM, dampPlaster } from '../ceilingDampSeam.ts'
import type { BodycamAPI } from '../registry.ts'

function buckle(ceiling: THREE.Mesh) {
  const sheet = dampPlaster()
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['uv', 2], ['color', 3]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  geometry.setIndex(sheet.index)
  geometry.computeVertexNormals()
  // Borrow the overhead shader, including its peeling paint, beam metering
  // and streamed scan upgrades. The hall retains ownership of the material.
  const patch = new THREE.Mesh(geometry, ceiling.material)
  patch.name = 'Ceiling damp seam'
  patch.receiveShadow = true
  patch.userData.bodycamNoCollide = true
  patch.raycast = () => {}

  // The exposed slab inside the opening would otherwise look like a white
  // bead even in a dry hall. Tint it at slab height, before transparent
  // water, without moving the depth surface or capping the lifted banks.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.032), new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.97, depthWrite: false,
    polygonOffset: true, polygonOffsetUnits: -2,
  }))
  shadow.name = 'Stained substrate'
  shadow.position.set(SEAM.x, HALL.height, SEAM.z)
  shadow.rotation.x = Math.PI / 2
  shadow.renderOrder = -1
  shadow.userData.bodycamNoCollide = true
  shadow.raycast = patch.raycast
  patch.add(shadow)
  ceiling.add(patch)
  return {
    ceiling,
    dispose() {
      patch.removeFromParent()
      geometry.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
    },
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let patch: ReturnType<typeof buckle> | undefined

  function dispose() {
    patch?.dispose()
    patch = undefined
  }

  register({
    order: -149,
    onUpdate() {
      if (patch?.ceiling.parent?.parent === scene) return
      if (patch) dispose()
      const hall = scene.children.find(o => o.name === 'Asylum corridor')
      const ceiling = hall?.children.find(o => o.name === 'Asylum ceiling')
      if (ceiling instanceof THREE.Mesh) patch = buckle(ceiling)
    },
    dispose,
  })
}
