import * as THREE from 'three'
import { carveCartouche, lockRail } from '../closedDoorCartouche.ts'
import type { BodycamAPI } from '../registry.ts'

function mount(wood: THREE.Mesh) {
  const { geometry, material } = wood
  const position = geometry.getAttribute('position')
  if (!geometry.index || !(position instanceof THREE.BufferAttribute) || position.itemSize !== 3 ||
      !(material instanceof THREE.MeshStandardMaterial) || !material.vertexColors ||
      material.emissive.getHex() !== 0 || material.emissiveMap) return
  const seat = lockRail(position.array, geometry.index.array)
  if (!seat) return

  const data = carveCartouche(seat)
  const panel = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'uv', 'color'] as const) {
    panel.setAttribute(key, new THREE.Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3))
  }
  panel.setIndex(data.index)
  // Borrow the live finish, including scan upgrades and flashlight metering.
  // The corridor owns this material and its textures.
  const mesh = new THREE.Mesh(panel, material)
  mesh.name = 'Closed door cartouche'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  wood.add(mesh)
  return () => {
    mesh.removeFromParent()
    panel.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let current: THREE.Mesh | undefined
  let detach: (() => void) | undefined
  register({
    onBeforeRender() {
      const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
      const timber = hall?.children.find(o => o.visible && o.name === 'Asylum wood')
      const wood = timber instanceof THREE.Mesh ? timber : undefined
      if (wood === current) return
      detach?.()
      current = wood
      detach = wood && mount(wood)
    },
    dispose() {
      detach?.()
      detach = current = undefined
    },
  })
}
