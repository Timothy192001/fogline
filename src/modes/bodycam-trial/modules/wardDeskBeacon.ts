import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { deskBeacon, deskJoinery } from '../wardDeskBeacon.ts'
import { followWard } from '../wardWarningLamp.ts'

function mount(hall: THREE.Object3D) {
  const group = new THREE.Group()
  group.name = 'Ward desk beacon'

  // Borrow the actual finish so late texture upgrades also reach the desk.
  const wood = hall.getObjectByName('Asylum wood')
  const joinery = deskJoinery()
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(joinery[name], size))
  }
  geometry.setIndex(joinery.index)
  const finish = wood instanceof THREE.Mesh ? wood.material
    : new THREE.MeshStandardMaterial({ color: 0x412a19, vertexColors: true })
  const desk = new THREE.Mesh(geometry, finish)
  desk.receiveShadow = true

  // Opaque, like the joinery. Both the stripe and the shade disappear into
  // the same depth buffer behind a leaf, without a separate halo or light.
  const { position, color, index } = deskBeacon()
  const baked = new THREE.BufferGeometry()
  baked.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  baked.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  baked.setIndex(index)
  const lamp = new THREE.Mesh(baked, new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: true }))
  group.add(desk, lamp)
  hall.add(group)
  return () => {
    group.removeFromParent()
    geometry.dispose()
    if (!(wood instanceof THREE.Mesh)) finish.dispose()
    baked.dispose()
    lamp.material.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = followWard(mount)
  const sync = () => attach(scene.children)
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
